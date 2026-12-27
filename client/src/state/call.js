import { mediaError } from "../lib/media";
import { showNotification, startRinging, stopRinging } from "./notify";
import { getState, nameOf, setState, toast } from "./store";

// One-to-one WebRTC calls. `store.call` drives the UI:
// { callId, chatId, peerId, kind, phase, muted, cameraOff, startedAt, local, remote }
// phase: "outgoing" | "incoming" | "connecting" | "active"
let socket = null;
let pc = null;
let candidates = [];

const patch = (changes) => setState((s) => (s.call ? { call: { ...s.call, ...changes } } : null));

const ask = async (event, payload) => {
  const reply = await socket.timeout(8000).emitWithAck(event, payload);
  if (!reply.ok) throw new Error(reply.error);
  return reply;
};

const getMedia = (kind) =>
  navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true },
    video: kind === "video" ? { width: { ideal: 1280 }, height: { ideal: 720 } } : false,
  });

export const dropCall = () => {
  stopRinging();
  getState().call?.local?.getTracks().forEach((t) => t.stop());
  pc?.close();
  pc = null;
  candidates = [];
  if (getState().call) setState({ call: null });
};

const createPeer = (local) => {
  const { callId } = getState().call;
  const signal = (data) => socket.emit("call:signal", { callId, data });
  const remote = new MediaStream();
  pc = new RTCPeerConnection({ iceServers: getState().config.iceServers });
  local.getTracks().forEach((track) => pc.addTrack(track, local));
  pc.onicecandidate = (e) => e.candidate && signal({ candidate: e.candidate });
  pc.ontrack = (e) => {
    remote.addTrack(e.track);
    patch({ remote });
  };
  pc.onconnectionstatechange = async () => {
    const state = pc?.connectionState;
    if (state === "connected") {
      patch({ phase: "active", startedAt: getState().call?.startedAt || Date.now(), weak: false });
    } else if (state === "disconnected") {
      patch({ weak: true });
    } else if (state === "failed") {
      toast("The call could not stay connected", "error");
      endCall();
    }
  };
  return signal;
};

const onSignal = async ({ callId, data }) => {
  if (!pc || getState().call?.callId !== callId) return;
  try {
    if (data.description) {
      await pc.setRemoteDescription(data.description);
      for (const c of candidates.splice(0)) await pc.addIceCandidate(c);
      if (data.description.type === "offer") {
        await pc.setLocalDescription();
        socket.emit("call:signal", { callId, data: { description: pc.localDescription } });
      }
    } else if (data.candidate) {
      if (pc.remoteDescription) await pc.addIceCandidate(data.candidate);
      else candidates.push(data.candidate);
    }
  } catch (err) {
    console.error("Call signalling failed:", err);
  }
};

const ENDED = {
  declined: "Call declined",
  missed: "No answer",
  busy: "They are on another call",
  elsewhere: "Answered on another device",
};

export const attachCalls = (s) => {
  socket = s;
  s.on("call:incoming", ({ callId, chatId, from, kind }) => {
    if (getState().call) return;
    setState({ call: { callId, chatId, peerId: from, kind, phase: "incoming" } });
    startRinging(false);
    if (!document.hasFocus()) {
      showNotification({ title: nameOf(from), body: `Incoming ${kind === "video" ? "video" : "voice"} call`, tag: callId });
    }
  });
  const onAccepted = async ({ callId }) => {
    const { call } = getState();
    if (call?.callId !== callId || !call.local || call.phase !== "outgoing") return;
    stopRinging();
    patch({ phase: "connecting" });
    const signal = createPeer(call.local);
    await pc.setLocalDescription();
    signal({ description: pc.localDescription });
  };
  s.on("call:accepted", onAccepted);
  s.on("call:signal", onSignal);
  s.on("call:ended", ({ callId, outcome }) => {
    const { call } = getState();
    if (call?.callId !== callId) return;
    const mine = call.phase === "outgoing";
    dropCall();
    if (ENDED[outcome] && (mine || outcome === "elsewhere")) toast(ENDED[outcome]);
  });
  // Audio and video do not pass through the server, so a call outlives a short
  // disconnect. Afterwards, find out whether anything happened meanwhile.
  s.on("connect", async () => {
    const callId = getState().call?.callId;
    if (!callId) return;
    let reply;
    try {
      reply = await s.timeout(8000).emitWithAck("call:check", { callId });
    } catch {
      return; // disconnected again; the next connect asks again
    }
    if (getState().call?.callId !== callId) return;
    if (reply.ok) {
      if (!reply.answered) return;
      if (getState().call.phase === "incoming") dropCall(); // answered on another device
      else onAccepted({ callId });
    } else if (reply.error !== "Something went wrong") {
      dropCall();
      toast("The call has ended");
    }
  });
};

export const startCall = async (chat, peerId, kind) => {
  if (getState().call) return;
  if (!socket?.connected) return toast("You're offline", "error");
  setState({ call: { callId: null, chatId: chat._id, peerId, kind, phase: "outgoing" } });
  let local;
  try {
    local = await getMedia(kind);
  } catch (err) {
    dropCall();
    return toast(mediaError(err, kind === "video" ? "camera and microphone" : "microphone"), "error");
  }
  if (!getState().call) return local.getTracks().forEach((t) => t.stop()); // hung up meanwhile
  patch({ local });
  try {
    const { callId } = await ask("call:start", { chatId: chat._id, kind });
    if (!getState().call) return socket.emit("call:end", { callId });
    patch({ callId });
    if (getState().call.phase === "outgoing") startRinging(true);
  } catch (err) {
    dropCall();
    toast(err.message, "error");
  }
};

export const acceptCall = async () => {
  const { callId, kind } = getState().call;
  stopRinging();
  patch({ phase: "connecting" });
  let local;
  try {
    local = await getMedia(kind);
  } catch (err) {
    socket.emit("call:end", { callId });
    dropCall();
    return toast(mediaError(err, kind === "video" ? "camera and microphone" : "microphone"), "error");
  }
  if (getState().call?.callId !== callId) return local.getTracks().forEach((t) => t.stop());
  patch({ local });
  createPeer(local); // ready before the caller is told, so its offer is never early
  try {
    await ask("call:accept", { callId });
  } catch (err) {
    dropCall();
    toast(err.message, "error");
  }
};

export const endCall = () => {
  const { call } = getState();
  if (call?.callId) socket?.emit("call:end", { callId: call.callId });
  dropCall();
};

export const toggleMute = () => {
  const { local, muted } = getState().call;
  local?.getAudioTracks().forEach((t) => (t.enabled = Boolean(muted)));
  patch({ muted: !muted });
};
export const toggleCamera = () => {
  const { local, cameraOff } = getState().call;
  local?.getVideoTracks().forEach((t) => (t.enabled = Boolean(cameraOff)));
  patch({ cameraOff: !cameraOff });
};

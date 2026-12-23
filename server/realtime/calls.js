import crypto from "crypto";
import User from "../models/User.js";
import { createMessage } from "../services/messages.js";
import { requireChat } from "../services/chats.js";
import { HttpError } from "../utils/http.js";
import { emitToUser } from "./hub.js";

// One-to-one WebRTC calls. The server only relays signalling; audio and video
// flow directly between the browsers (or through TURN when one is configured).
const RING_MS = 45_000;
const calls = new Map();

const callOf = (userId) =>
  [...calls.values()].find((c) => c.from === userId || (c.to === userId && c.answeredAt));

const inviteFor = (call) => ({
  callId: call.id,
  chatId: call.chat._id,
  from: call.from,
  kind: call.kind,
});

const finish = async (call, outcome) => {
  if (!calls.delete(call.id)) return;
  clearTimeout(call.timer);
  const payload = { callId: call.id, outcome };
  emitToUser(call.from, "call:ended", payload);
  emitToUser(call.to, "call:ended", payload);
  const duration = call.answeredAt ? Math.round((Date.now() - call.answeredAt) / 1000) : 0;
  try {
    await createMessage(call.chat, call.from, {
      type: "call",
      call: { kind: call.kind, outcome, duration },
    });
  } catch (err) {
    console.error("Could not record call:", err.message);
  }
};

const start = async (socket, { chatId, kind }) => {
  if (!["audio", "video"].includes(kind)) throw new HttpError(400, "Invalid call type");
  const chat = await requireChat(chatId, socket.userId);
  const to = chat.participants.map(String).find((id) => id !== socket.userId);
  if (chat.isGroup || !to) throw new HttpError(400, "Calls are available in one-to-one chats");
  if (await User.exists({ _id: socket.userId, blocked: to })) {
    throw new HttpError(403, "Unblock this contact to call them");
  }
  if (callOf(socket.userId)) throw new HttpError(409, "You are already in a call");

  const call = { id: crypto.randomUUID(), chat, kind, from: socket.userId, to, fromSocket: socket.id };
  calls.set(call.id, call);
  if (callOf(to)) {
    setImmediate(() => finish(call, "busy"));
    return { callId: call.id };
  }
  call.timer = setTimeout(() => finish(call, "missed"), RING_MS);
  call.silent = Boolean(await User.exists({ _id: to, blocked: socket.userId }));
  if (!call.silent) emitToUser(to, "call:incoming", inviteFor(call));
  return { callId: call.id };
};

export const registerCalls = (socket, handle) => {
  const participantCall = (callId) => {
    const call = calls.get(callId);
    if (!call || ![call.from, call.to].includes(socket.userId)) {
      throw new HttpError(404, "This call has ended");
    }
    return call;
  };

  // Someone who opens the app while it is ringing should still see the call
  for (const call of calls.values()) {
    if (call.to === socket.userId && !call.answeredAt && !call.silent) {
      socket.emit("call:incoming", inviteFor(call));
    }
  }

  handle("call:start", (payload) => start(socket, payload));

  handle("call:accept", ({ callId }) => {
    const call = participantCall(callId);
    if (call.to !== socket.userId || call.answeredAt) {
      throw new HttpError(409, "Answered on another device");
    }
    if (callOf(socket.userId)) throw new HttpError(409, "You are already in a call");
    clearTimeout(call.timer);
    call.answeredAt = Date.now();
    call.toSocket = socket.id;
    socket.to(`user:${call.to}`).emit("call:ended", { callId, outcome: "elsewhere" });
    socket.nsp.to(call.fromSocket).emit("call:accepted", { callId });
  });

  handle("call:signal", ({ callId, data }) => {
    const call = participantCall(callId);
    const target = socket.id === call.fromSocket ? call.toSocket : call.fromSocket;
    if (target) socket.nsp.to(target).emit("call:signal", { callId, data });
  });

  handle("call:end", async ({ callId }) => {
    const call = participantCall(callId);
    let outcome = "completed";
    if (!call.answeredAt) outcome = call.to === socket.userId ? "declined" : "missed";
    await finish(call, outcome);
  });

  socket.on("disconnect", () => {
    for (const call of calls.values()) {
      if (call.fromSocket === socket.id || call.toSocket === socket.id) {
        finish(call, call.answeredAt ? "completed" : "missed");
      }
    }
  });
};

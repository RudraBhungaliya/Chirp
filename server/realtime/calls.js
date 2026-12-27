import crypto from "crypto";
import Call from "../models/Call.js";
import Chat from "../models/Chat.js";
import User from "../models/User.js";
import { isDeviceOnline } from "../services/connections.js";
import { createMessage } from "../services/messages.js";
import { requireChat } from "../services/chats.js";
import { background, delay } from "../utils/background.js";
import { HttpError } from "../utils/http.js";
import { deviceRoom, emitToRooms, emitToUser, userRoom } from "./hub.js";

// One-to-one WebRTC calls. The server only relays signalling; audio and video
// flow directly between the browsers (or through TURN when one is configured).
// Calls belong to a device rather than a socket, so they survive a reconnect.
const RING_MS = 45_000;
const RECONNECT_MS = 15_000;

const same = (a, b) => String(a) === String(b);
const ringing = () => ({ answeredAt: null, ringUntil: { $gt: new Date() } });

const isBusy = (userId, exceptCall) =>
  Call.exists({
    _id: { $ne: exceptCall },
    $or: [
      { from: userId, ...ringing() },
      { from: userId, answeredAt: { $ne: null } },
      { to: userId, answeredAt: { $ne: null } },
    ],
  });

const inviteFor = (call) => ({
  callId: call._id,
  chatId: call.chatId,
  from: call.from,
  kind: call.kind,
});

// Removing the document decides who gets to finish the call, so it is logged once
const finish = async (filter, outcome) => {
  const call = await Call.findOneAndDelete(filter).lean();
  if (!call) return;
  const payload = { callId: call._id, outcome };
  emitToUser(call.from, "call:ended", payload);
  emitToUser(call.to, "call:ended", payload);
  const chat = await Chat.findById(call.chatId).lean();
  if (!chat) return;
  await createMessage(chat, String(call.from), {
    type: "call",
    call: {
      kind: call.kind,
      outcome,
      duration: call.answeredAt ? Math.round((Date.now() - call.answeredAt) / 1000) : 0,
    },
  });
};

const hangUp = (call) =>
  call.answeredAt
    ? finish({ _id: call._id }, "completed")
    : finish({ _id: call._id, answeredAt: null }, "missed");

const expireRinging = (callId) => finish({ _id: callId, answeredAt: null }, "missed");

const start = async (socket, { chatId, kind }) => {
  if (!["audio", "video"].includes(kind)) throw new HttpError(400, "Invalid call type");
  const { userId, device } = socket.data;
  const chat = await requireChat(chatId, userId);
  const to = chat.participants.map(String).find((id) => id !== userId);
  if (chat.isGroup || !to) throw new HttpError(400, "Calls are available in one-to-one chats");
  const [blocked, busy, calleeBusy, silent] = await Promise.all([
    User.exists({ _id: userId, blocked: to }),
    isBusy(userId),
    isBusy(to),
    User.exists({ _id: to, blocked: userId }),
  ]);
  if (blocked) throw new HttpError(403, "Unblock this contact to call them");
  if (busy) throw new HttpError(409, "You are already in a call");

  const call = await Call.create({
    _id: crypto.randomUUID(),
    chatId: chat._id,
    kind,
    from: userId,
    to,
    fromDevice: device,
    silent: Boolean(silent),
    ringUntil: new Date(Date.now() + RING_MS),
  });
  if (calleeBusy) {
    setImmediate(() => background(finish({ _id: call._id }, "busy"), "Call"));
    return { callId: call._id };
  }
  setTimeout(() => background(expireRinging(call._id), "Call"), RING_MS).unref();
  if (!call.silent) emitToUser(to, "call:incoming", inviteFor(call));
  return { callId: call._id };
};

export const registerCalls = (socket, handle) => {
  const { userId, device } = socket.data;

  const participantCall = async (callId) => {
    const call = typeof callId === "string" && (await Call.findById(callId).lean());
    if (!call || ![call.from, call.to].some((id) => same(id, userId))) {
      throw new HttpError(404, "This call has ended");
    }
    return call;
  };

  handle("call:start", (payload) => start(socket, payload));

  handle("call:accept", async ({ callId }) => {
    const call = await participantCall(callId);
    if (!same(call.to, userId) || call.answeredAt) {
      throw new HttpError(409, "Answered on another device");
    }
    if (await isBusy(userId, callId)) throw new HttpError(409, "You are already in a call");
    const accepted = await Call.findOneAndUpdate(
      { _id: callId, answeredAt: null },
      { $set: { answeredAt: new Date(), toDevice: device } },
      { returnDocument: "after" }
    ).lean();
    if (!accepted) throw new HttpError(409, "Answered on another device");
    const here = deviceRoom(userId, device);
    emitToRooms([userRoom(userId)], "call:ended", { callId, outcome: "elsewhere" }, here);
    emitToRooms([deviceRoom(call.from, call.fromDevice)], "call:accepted", { callId });
  });

  handle("call:signal", async ({ callId, data }) => {
    const call = await participantCall(callId);
    const caller = same(call.from, userId);
    const target = caller ? call.toDevice : call.fromDevice;
    if (!target) return;
    emitToRooms([deviceRoom(caller ? call.to : call.from, target)], "call:signal", { callId, data });
  });

  // Asked after reconnecting, in case the news was missed
  handle("call:check", async ({ callId }) => {
    const call = await participantCall(callId);
    return { answered: Boolean(call.answeredAt) };
  });

  handle("call:end", async ({ callId }) => {
    const call = await participantCall(callId);
    if (call.answeredAt || !same(call.to, userId)) return hangUp(call);
    await finish({ _id: callId, answeredAt: null }, "declined");
  });
};

// Someone who opens the app while it is ringing should still see the call
export const announceRinging = async (socket) => {
  const calls = await Call.find({ to: socket.data.userId, silent: false, ...ringing() }).lean();
  for (const call of calls) socket.emit("call:incoming", inviteFor(call));
};

// Ends a call whose device did not come back in time
export const deviceLeft = async (userId, device) => {
  const filter = {
    $or: [
      { from: userId, fromDevice: device },
      { to: userId, toDevice: device },
    ],
  };
  if (!(await Call.exists(filter))) return;
  await delay(RECONNECT_MS);
  if (await isDeviceOnline(userId, device)) return;
  for (const call of await Call.find(filter).lean()) await hangUp(call);
};

// Catches what a stopped instance could not: calls nobody answered and calls
// whose devices are gone
export const sweepCalls = async () => {
  for (const call of await Call.find({ answeredAt: null, ringUntil: { $lte: new Date() } }).lean()) {
    await expireRinging(call._id);
  }
  for (const call of await Call.find({ answeredAt: { $ne: null } }).lean()) {
    const [a, b] = await Promise.all([
      isDeviceOnline(call.from, call.fromDevice),
      isDeviceOnline(call.to, call.toDevice),
    ]);
    if (a && b) {
      if (call.orphanedAt) await Call.updateOne({ _id: call._id }, { $set: { orphanedAt: null } });
    } else if (!call.orphanedAt) {
      await Call.updateOne({ _id: call._id }, { $set: { orphanedAt: new Date() } });
    } else if (Date.now() - call.orphanedAt > RECONNECT_MS) {
      await hangUp(call);
    }
  }
};

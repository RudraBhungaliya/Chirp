import Chat from "../models/Chat.js";
import Message from "../models/Message.js";
import User from "../models/User.js";
import { HttpError, oid } from "../utils/http.js";
import { emitToUser } from "../realtime/hub.js";
import { releaseFile, signFile } from "./media.js";

const DUPLICATE_KEY = 11000;
const same = (a, b) => String(a) === String(b);
const has = (list, id) => (list || []).some((x) => same(x, id));

const statusOf = (m) => {
  // Messages stored before per-recipient receipts existed
  if (!m.recipients?.length) return m.status || "read";
  if (m.recipients.every((id) => m.readAt?.[String(id)])) return "read";
  return m.undeliveredTo?.length ? "sent" : "delivered";
};

// Plain-object view of a (lean) message for one member
export const serializeMessage = (m, viewerId) => {
  const mine = same(m.sender, viewerId);
  return {
    _id: m._id,
    chatId: m.chatId,
    sender: m.sender,
    clientId: mine ? m.clientId || null : null,
    type: m.type,
    content: m.deleted ? "" : m.content || "",
    file: m.deleted ? null : signFile(m.file),
    replyTo: !m.deleted && m.replyTo ? { ...m.replyTo, file: signFile(m.replyTo.file) } : null,
    forwarded: Boolean(m.forwarded),
    editedAt: m.editedAt || null,
    expiresAt: m.expiresAt || null,
    reactions: m.deleted ? [] : m.reactions || [],
    starred: has(m.starredBy, viewerId),
    deleted: Boolean(m.deleted),
    system: m.system || null,
    call: m.call || null,
    createdAt: m.createdAt,
    updatedAt: m.updatedAt,
    ...(mine && {
      status: statusOf(m),
      recipients: m.recipients || [],
      deliveredAt: m.deliveredAt || {},
      readAt: m.readAt || {},
    }),
  };
};

const participantsOf = async (chatId) =>
  (await Chat.findById(chatId).select("participants").lean())?.participants || [];

export const pushMessage = (event, message, participants) => {
  for (const userId of participants) {
    if (!has(message.deletedFor, userId)) {
      emitToUser(userId, event, serializeMessage(message, userId));
    }
  }
};

export const pushMessageUpdate = async (message) =>
  pushMessage("message:update", message, await participantsOf(message.chatId));

export const snapshotForReply = (m) => ({
  messageId: m._id,
  sender: m.sender,
  type: m.type,
  content: (m.content || "").slice(0, 300),
  file: m.file || undefined,
});

/**
 * The single path by which every message enters a chat.
 * Retrying with the same clientId returns the message that was already stored.
 */
export const createMessage = async (chat, senderId, data) => {
  const { clientId } = data;
  const findExisting = () =>
    Message.findOne({ chatId: chat._id, clientId, sender: senderId }).lean();
  if (clientId) {
    const existing = await findExisting();
    if (existing) return { message: existing, created: false };
  }

  const others = chat.participants.filter((p) => !same(p, senderId));
  let blockedBy = [];
  if (!chat.isGroup && others.length) {
    const [me, blocker] = await Promise.all([
      User.exists({ _id: senderId, blocked: others[0] }),
      User.exists({ _id: others[0], blocked: senderId }),
    ]);
    if (me) throw new HttpError(403, "Unblock this contact to send a message");
    // Like WhatsApp: the sender only ever sees a single tick
    if (blocker) blockedBy = [others[0]];
  }

  const silent = data.type === "system";
  const recipients = silent ? [] : others;
  const reachable = recipients.filter((id) => !has(blockedBy, id));
  // An answered call is not news to the person who took it
  const answered = data.type === "call" && data.call?.outcome === "completed";

  let message;
  try {
    message = await Message.create({
      ...data,
      chatId: chat._id,
      sender: senderId,
      recipients,
      undeliveredTo: recipients,
      unreadBy: answered ? [] : reachable,
      deletedFor: blockedBy,
      expiresAt:
        chat.disappearing && !silent
          ? new Date(Date.now() + chat.disappearing * 1000)
          : undefined,
    });
  } catch (err) {
    if (err.code === DUPLICATE_KEY && clientId) {
      const existing = await findExisting();
      if (existing) return { message: existing, created: false };
    }
    throw err;
  }
  message = await Message.findById(message._id).lean();

  const visibleTo = chat.participants.filter((p) => !has(blockedBy, p));
  await Promise.all([
    // Concurrent sends may finish out of order; never move the preview backwards
    Chat.updateOne(
      {
        _id: chat._id,
        $or: [{ lastMessageAt: null }, { lastMessageAt: { $lte: message.createdAt } }],
      },
      { $set: { lastMessage: message._id, lastMessageAt: message.createdAt } }
    ),
    Chat.updateOne(
      { _id: chat._id },
      { $set: Object.fromEntries(visibleTo.map((id) => [`state.${id}.hidden`, false])) },
      { timestamps: false }
    ),
  ]);

  pushMessage("message:new", message, chat.participants);
  return { message, created: true };
};

export const postSystem = (chat, actorId, kind, { targets = [], value = "" } = {}) =>
  createMessage(chat, actorId, { type: "system", system: { kind, targets, value } });

const receipt = async (filter, userId, update, kind, at) => {
  const affected = await Message.aggregate([
    { $match: filter },
    { $group: { _id: { chatId: "$chatId", sender: "$sender" } } },
  ]);
  if (!affected.length) return;
  await Message.updateMany(filter, update);
  for (const { _id } of affected) {
    emitToUser(_id.sender, "receipt", { chatId: _id.chatId, userId, kind, at });
  }
};

export const markDelivered = async (userId, chatId) => {
  const now = new Date();
  await receipt(
    {
      undeliveredTo: oid(userId),
      deletedFor: { $ne: oid(userId) },
      createdAt: { $lte: now },
      ...(chatId && { chatId: oid(chatId) }),
    },
    userId,
    { $pull: { undeliveredTo: userId }, $set: { [`deliveredAt.${userId}`]: now } },
    "delivered",
    now
  );
};

export const markRead = async (userId, chat) => {
  const now = new Date();
  await markDelivered(userId, chat._id);
  const user = await User.findById(userId).select("privacy").lean();
  const filter = { chatId: oid(chat._id), unreadBy: oid(userId), createdAt: { $lte: now } };
  if (!chat.isGroup && user?.privacy?.readReceipts === false) {
    await Message.updateMany(filter, { $pull: { unreadBy: userId } });
    return;
  }
  await receipt(
    filter,
    userId,
    { $pull: { unreadBy: userId }, $set: { [`readAt.${userId}`]: now } },
    "read",
    now
  );
};

export const hideMessages = async (filter, userId) => {
  await Message.updateMany(filter, {
    $addToSet: { deletedFor: userId },
    $pull: { unreadBy: userId },
  });
};

export const deleteForEveryone = async (message) => {
  const url = message.file?.url;
  const updated = await Message.findByIdAndUpdate(
    message._id,
    {
      $set: { deleted: true, content: "", file: null, replyTo: null, reactions: [], unreadBy: [] },
    },
    { returnDocument: "after" }
  ).lean();
  await releaseFile(url);
  await pushMessageUpdate(updated);
  return updated;
};

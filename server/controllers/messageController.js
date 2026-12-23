import mongoose from "mongoose";
import Chat from "../models/Chat.js";
import Message from "../models/Message.js";
import { emitToUser } from "../realtime/hub.js";
import {
  isAdmin,
  listChatsFor,
  requireChat,
  visibleFilter,
} from "../services/chats.js";
import { bucket, releaseFile, verifySignature } from "../services/media.js";
import {
  createMessage,
  deleteForEveryone,
  hideMessages,
  markRead,
  pushMessageUpdate,
  serializeMessage,
  snapshotForReply,
} from "../services/messages.js";
import { escapeRegex, HttpError, idList, isId, oid, requireId, text } from "../utils/http.js";

const EDIT_WINDOW_MS = 15 * 60 * 1000;
const MAX_CONTENT = 65536;
const NEWEST_FIRST = { createdAt: -1, _id: -1 };
const MEDIA_TYPES = ["image", "video", "audio", "document"];

const requireSender = (chat, userId) => {
  if (chat.isGroup && chat.onlyAdminsSend && !isAdmin(chat, userId)) {
    throw new HttpError(403, "Only admins can send messages in this group");
  }
};

const findVisible = async (chat, messageId, userId) => {
  requireId(messageId, "message ID");
  const message = await Message.findOne({
    ...visibleFilter(chat, userId),
    _id: messageId,
  }).lean();
  if (!message) throw new HttpError(404, "Message not found");
  return message;
};

const cleanClientId = (value) =>
  typeof value === "string" && value.length <= 64 && value ? value : undefined;

// A stale quote (deleted meanwhile) must not stop the reply itself
const quoted = async (chat, messageId, userId) => {
  if (!isId(messageId)) return null;
  const original = await Message.findOne({
    ...visibleFilter(chat, userId),
    _id: messageId,
    deleted: false,
  }).lean();
  return original ? snapshotForReply(original) : null;
};

/* ---------- reading ---------- */

// Newest page by default; `before` pages back, and `until` pages back far
// enough to include a given message (used to jump to a quote or search hit).
export const getMessages = async (req, res) => {
  const chat = await requireChat(req.params.chatId, req.userId);
  const { before, until } = req.query;
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 100);
  const conditions = [visibleFilter(chat, req.userId)];

  if (before) {
    const cursor = await Message.findOne({ _id: requireId(before), chatId: chat._id }).lean();
    const createdAt = cursor?.createdAt || oid(before).getTimestamp();
    conditions.push({
      $or: [{ createdAt: { $lt: createdAt } }, { createdAt, _id: { $lt: oid(before) } }],
    });
  }
  let max = limit;
  if (until) {
    const target = await findVisible(chat, until, req.userId);
    const wanted = await Message.countDocuments({
      $and: [...conditions, { createdAt: { $gte: target.createdAt } }],
    });
    max = Math.max(limit, wanted + 10);
  }

  const found = await Message.find({ $and: conditions })
    .sort(NEWEST_FIRST)
    .limit(max + 1)
    .lean();
  res.json({
    messages: found.slice(0, max).reverse().map((m) => serializeMessage(m, req.userId)),
    hasMore: found.length > max,
  });
};

// Everything that changed since the client was last connected
export const syncMessages = async (req, res) => {
  const since = new Date(String(req.query.since || ""));
  if (Number.isNaN(+since)) throw new HttpError(400, "Invalid sync time");
  const serverTime = new Date();
  const LIMIT = 2000;

  const mine = await Chat.find({ participants: req.userId })
    .select("participants state")
    .lean();
  const chats = await listChatsFor(req.userId);
  const changed = mine.length
    ? await Message.find({
        updatedAt: { $gte: since },
        chatId: { $in: mine.map((c) => c._id) },
      })
        .sort({ updatedAt: 1 })
        .limit(LIMIT + 1)
        .lean()
    : [];

  const visibleSince = new Map(chats.map((c) => [String(c._id), c.visibleFrom]));
  const messages = [];
  const removed = [];
  for (const m of changed) {
    const from = visibleSince.get(String(m.chatId));
    const gone =
      !from || m.createdAt <= from || m.deletedFor.some((id) => String(id) === req.userId);
    if (gone) removed.push(m._id);
    else messages.push(serializeMessage(m, req.userId));
  }
  // `reset`: too much changed, so the client should drop its cache instead
  res.json({ serverTime, reset: changed.length > LIMIT, chats, messages, removed });
};

export const searchMessages = async (req, res) => {
  const q = text(req.query.q, 200, "Search");
  if (!q) return res.json([]);
  const chats = req.params.chatId
    ? [await requireChat(req.params.chatId, req.userId)]
    : await Chat.find({ participants: req.userId }).lean();
  if (!chats.length) return res.json([]);

  const pattern = { $regex: escapeRegex(q), $options: "i" };
  const found = await Message.find({
    $and: [
      { $or: chats.map((c) => visibleFilter(c, req.userId)) },
      { $or: [{ content: pattern }, { "file.name": pattern }] },
      { deleted: false, type: { $nin: ["system", "call"] } },
    ],
  })
    .sort(NEWEST_FIRST)
    .limit(100)
    .lean();
  res.json(found.map((m) => serializeMessage(m, req.userId)));
};

export const getChatMedia = async (req, res) => {
  const chat = await requireChat(req.params.chatId, req.userId);
  const filters = {
    media: { type: { $in: ["image", "video"] } },
    docs: { type: { $in: ["document", "audio"] }, "file.voice": { $ne: true } },
    links: { type: "text", content: { $regex: "https?://", $options: "i" } },
  };
  const filter = filters[req.query.kind];
  if (!filter) throw new HttpError(400, "Invalid media kind");
  const found = await Message.find({ ...visibleFilter(chat, req.userId), ...filter, deleted: false })
    .sort(NEWEST_FIRST)
    .limit(200)
    .lean();
  res.json(found.map((m) => serializeMessage(m, req.userId)));
};

export const getStarred = async (req, res) => {
  const chats = await Chat.find({ participants: req.userId }).lean();
  if (!chats.length) return res.json([]);
  const found = await Message.find({
    starredBy: req.userId,
    deleted: false,
    $or: chats.map((c) => visibleFilter(c, req.userId)),
  })
    .sort(NEWEST_FIRST)
    .limit(200)
    .lean();
  res.json(found.map((m) => serializeMessage(m, req.userId)));
};

/* ---------- sending ---------- */

export const sendMessage = async (req, res) => {
  const chat = await requireChat(req.params.chatId, req.userId);
  requireSender(chat, req.userId);
  const content = text(req.body?.content, MAX_CONTENT, "Message");
  if (!content) throw new HttpError(400, "Message cannot be empty");

  const { message, created } = await createMessage(chat, req.userId, {
    type: "text",
    content,
    clientId: cleanClientId(req.body.clientId),
    replyTo: await quoted(chat, req.body.replyTo, req.userId),
  });
  res.status(created ? 201 : 200).json(serializeMessage(message, req.userId));
};

// Runs before the upload, so nobody can store files for a chat they are not in
export const canUpload = async (req, res, next) => {
  req.chat = await requireChat(req.params.chatId, req.userId);
  requireSender(req.chat, req.userId);
  next();
};

const number = (value, max) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 && n <= max ? n : undefined;
};

const parseWaveform = (value) => {
  try {
    const bars = JSON.parse(value);
    if (!Array.isArray(bars)) return undefined;
    return bars.slice(0, 64).map((b) => Math.min(1, Math.max(0, Number(b) || 0)));
  } catch {
    return undefined;
  }
};

export const sendFileMessage = async (req, res) => {
  const { file, body = {} } = req;
  if (!file) throw new HttpError(400, "No file provided");
  let stored = false;
  try {
    if (!MEDIA_TYPES.includes(body.type)) throw new HttpError(400, "Invalid file type");
    const { message, created } = await createMessage(req.chat, req.userId, {
      type: body.type,
      content: text(body.content, MAX_CONTENT, "Caption"),
      clientId: cleanClientId(body.clientId),
      replyTo: await quoted(req.chat, body.replyTo, req.userId),
      file: {
        // Sent as a field because multipart filenames lose non-ASCII characters
        name: text(body.name, 255, "File name") || file.originalname,
        mime: file.mimetype,
        url: file.url,
        size: file.size,
        width: number(body.width, 100000),
        height: number(body.height, 100000),
        duration: number(body.duration, 1e6),
        voice: body.voice === "true" || undefined,
        waveform: body.waveform ? parseWaveform(body.waveform) : undefined,
      },
    });
    stored = created;
    res.status(created ? 201 : 200).json(serializeMessage(message, req.userId));
  } finally {
    if (!stored) await releaseFile(file.url);
  }
};

export const forwardMessages = async (req, res) => {
  const messageIds = idList(req.body?.messageIds, "Messages");
  const chatIds = idList(req.body?.chatIds, "Chats");
  if (messageIds.length > 100 || chatIds.length > 50) {
    throw new HttpError(400, "Too many messages or chats selected");
  }

  const sources = await Message.find({ _id: { $in: messageIds }, deleted: false })
    .sort({ createdAt: 1, _id: 1 })
    .lean();
  const originals = [];
  for (const source of sources) {
    const chat = await requireChat(String(source.chatId), req.userId);
    originals.push(await findVisible(chat, String(source._id), req.userId));
  }
  const forwardable = originals.filter((m) => !["system", "call"].includes(m.type));
  if (!forwardable.length) throw new HttpError(400, "These messages cannot be forwarded");

  const targets = [];
  for (const id of chatIds) {
    const chat = await requireChat(id, req.userId);
    requireSender(chat, req.userId);
    targets.push(chat);
  }
  for (const chat of targets) {
    for (const m of forwardable) {
      await createMessage(chat, req.userId, {
        type: m.type,
        content: m.content,
        file: m.file,
        forwarded: true,
      });
    }
  }
  res.status(201).json({ success: true });
};

/* ---------- acting on messages ---------- */

export const markChatAsRead = async (req, res) => {
  const chat = await requireChat(req.params.chatId, req.userId);
  await markRead(req.userId, chat);
  emitToUser(req.userId, "chat:read", { chatId: chat._id, unreadCount: 0 });
  res.json({ success: true });
};

export const editMessage = async (req, res) => {
  const chat = await requireChat(req.params.chatId, req.userId);
  const message = await findVisible(chat, req.params.messageId, req.userId);
  if (String(message.sender) !== req.userId || message.deleted) {
    throw new HttpError(403, "You can only edit your own messages");
  }
  if (["system", "call"].includes(message.type)) {
    throw new HttpError(400, "This message cannot be edited");
  }
  if (Date.now() - message.createdAt > EDIT_WINDOW_MS) {
    throw new HttpError(400, "Messages can only be edited for 15 minutes");
  }
  const content = text(req.body?.content, MAX_CONTENT, "Message");
  if (!content && message.type === "text") throw new HttpError(400, "Message cannot be empty");

  const updated = await Message.findByIdAndUpdate(
    message._id,
    { $set: { content, editedAt: new Date() } },
    { returnDocument: "after" }
  ).lean();
  await pushMessageUpdate(updated);
  res.json(serializeMessage(updated, req.userId));
};

export const deleteMessage = async (req, res) => {
  const chat = await requireChat(req.params.chatId, req.userId);
  const message = await findVisible(chat, req.params.messageId, req.userId);

  if (req.query.scope === "me") {
    await hideMessages({ _id: message._id }, req.userId);
    emitToUser(req.userId, "message:removed", { chatId: chat._id, ids: [message._id] });
    return res.json({ success: true });
  }
  const mine = String(message.sender) === req.userId;
  if (!mine && !(chat.isGroup && isAdmin(chat, req.userId))) {
    throw new HttpError(403, "You can only delete your own messages for everyone");
  }
  if (["system", "call"].includes(message.type)) {
    throw new HttpError(400, "This can only be deleted for you");
  }
  res.json(serializeMessage(await deleteForEveryone(message), req.userId));
};

export const reactToMessage = async (req, res) => {
  const chat = await requireChat(req.params.chatId, req.userId);
  const message = await findVisible(chat, req.params.messageId, req.userId);
  if (message.deleted || message.type === "system") {
    throw new HttpError(400, "You cannot react to this message");
  }
  const emoji = text(req.body?.emoji, 32, "Reaction");
  if (emoji && !/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u.test(emoji)) {
    throw new HttpError(400, "Invalid reaction");
  }
  await Message.updateOne({ _id: message._id }, { $pull: { reactions: { user: req.userId } } });
  if (emoji) {
    await Message.updateOne(
      { _id: message._id, "reactions.user": { $ne: req.userId } },
      { $push: { reactions: { user: req.userId, emoji } } }
    );
  }
  const updated = await Message.findById(message._id).lean();
  await pushMessageUpdate(updated);
  res.json(serializeMessage(updated, req.userId));
};

export const starMessage = async (req, res) => {
  const chat = await requireChat(req.params.chatId, req.userId);
  const message = await findVisible(chat, req.params.messageId, req.userId);
  const updated = await Message.findByIdAndUpdate(
    message._id,
    req.body?.starred
      ? { $addToSet: { starredBy: req.userId } }
      : { $pull: { starredBy: req.userId } },
    { returnDocument: "after" }
  ).lean();
  const view = serializeMessage(updated, req.userId);
  emitToUser(req.userId, "message:update", view);
  res.json(view);
};

/* ---------- files ---------- */

// Anything else is downloaded rather than rendered: an uploaded HTML or SVG
// file must never execute on our own origin.
const INLINE = /^(image\/(jpeg|png|gif|webp|avif|bmp)|video\/[\w.+-]+|audio\/[\w.+-]+|application\/pdf)$/;

const parseRange = (header, size) => {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header || "");
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(size - Number(match[2]), 0);
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return { start, end, valid: start <= end && start < size };
};

export const getFile = async (req, res) => {
  const id = requireId(req.params.id, "file ID");
  if (!verifySignature(id, req.query.sig)) throw new HttpError(403, "Link is not valid");

  const files = bucket();
  const _id = new mongoose.Types.ObjectId(id);
  const [doc] = await files.find({ _id }).limit(1).toArray();
  if (!doc) throw new HttpError(404, "File not found");

  const type = String(doc.metadata?.mime || doc.contentType || "").split(";")[0].toLowerCase();
  const inline = INLINE.test(type) && req.query.download !== "1";
  const name = typeof req.query.name === "string" ? req.query.name.slice(0, 255) : doc.filename;
  res.set({
    "Content-Type": INLINE.test(type) ? type : "application/octet-stream",
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(name.toWellFormed()).replace(/['()*]/g, escape)}`,
    "Accept-Ranges": "bytes",
    // no-transform keeps the compression middleware away from byte ranges
    "Cache-Control": "private, max-age=31536000, immutable, no-transform",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
  });

  const range = parseRange(req.headers.range, doc.length);
  if (range && !range.valid) {
    return res.status(416).set("Content-Range", `bytes */${doc.length}`).end();
  }
  const { start, end } = range || { start: 0, end: doc.length - 1 };
  if (range) res.status(206).set("Content-Range", `bytes ${start}-${end}/${doc.length}`);
  res.set("Content-Length", String(Math.max(end - start + 1, 0)));
  if (req.method === "HEAD" || !doc.length) return res.end();

  const stream = files.openDownloadStream(_id, { start, end: end + 1 });
  stream.on("error", (err) => {
    console.error("File stream:", err.message);
    res.destroy();
  });
  // The viewer scrolled away or seeked: stop reading from the database
  res.on("close", () => stream.destroy());
  stream.pipe(res);
};

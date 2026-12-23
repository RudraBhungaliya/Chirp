import Chat from "../models/Chat.js";
import Status from "../models/Status.js";
import User from "../models/User.js";
import { emitToUser, emitToUsers } from "../realtime/hub.js";
import { releaseFile, signFile } from "../services/media.js";
import { createMessage } from "../services/messages.js";
import { HttpError, requireId, text } from "../utils/http.js";

const BACKGROUNDS = /^#[0-9a-f]{6}$/i;
const same = (a, b) => String(a) === String(b);

const serialize = (status, viewerId) => ({
  _id: status._id,
  user: status.user,
  type: status.type,
  content: status.content,
  background: status.background,
  file: signFile(status.file),
  createdAt: status.createdAt,
  expiresAt: status.expiresAt,
  viewed: same(status.user, viewerId) || status.viewers.some((v) => same(v.user, viewerId)),
  ...(same(status.user, viewerId) && { viewers: status.viewers }),
});

// Chirp has no address book: your contacts are the people you share a
// one-to-one conversation with, minus anyone blocked in either direction.
const contactsOf = async (userId) => {
  const [chats, me] = await Promise.all([
    Chat.find({ participants: userId, isGroup: { $ne: true }, lastMessage: { $ne: null } })
      .select("participants")
      .lean(),
    User.findById(userId).select("blocked").lean(),
  ]);
  const ids = chats.flatMap((c) => c.participants).filter((id) => !same(id, userId));
  const blockers = await User.find({ _id: { $in: ids }, blocked: userId }).select("_id").lean();
  const excluded = new Set([...(me?.blocked || []), ...blockers.map((b) => b._id)].map(String));
  return [...new Set(ids.map(String))].filter((id) => !excluded.has(id));
};

const findActive = async (id, viewerId) => {
  const status = await Status.findOne({
    _id: requireId(id, "status ID"),
    expiresAt: { $gt: new Date() },
  }).lean();
  if (!status) throw new HttpError(404, "This status is no longer available");
  if (!same(status.user, viewerId) && !(await contactsOf(viewerId)).includes(String(status.user))) {
    throw new HttpError(404, "This status is no longer available");
  }
  return status;
};

export const getStatuses = async (req, res) => {
  const users = [req.userId, ...(await contactsOf(req.userId))];
  const found = await Status.find({ user: { $in: users }, expiresAt: { $gt: new Date() } })
    .sort({ createdAt: 1 })
    .lean();
  res.json(found.map((s) => serialize(s, req.userId)));
};

export const createStatus = async (req, res) => {
  const { file, body = {} } = req;
  let status;
  try {
    const content = text(body.content, 700, "Status");
    if (file && !/^(image|video)\//.test(file.mimetype)) {
      throw new HttpError(400, "Choose a photo or video");
    }
    if (!file && !content) throw new HttpError(400, "Write something first");
    status = await Status.create({
      user: req.userId,
      type: file ? file.mimetype.split("/")[0] : "text",
      content,
      background: BACKGROUNDS.test(body.background) ? body.background : undefined,
      file: file && {
        name: file.originalname,
        mime: file.mimetype,
        url: file.url,
        size: file.size,
        duration: Number(body.duration) || undefined,
      },
    });
  } finally {
    if (!status && file) await releaseFile(file.url);
  }
  const plain = status.toObject();
  for (const id of await contactsOf(req.userId)) {
    emitToUser(id, "status:new", serialize(plain, id));
  }
  emitToUser(req.userId, "status:new", serialize(plain, req.userId));
  res.status(201).json(serialize(plain, req.userId));
};

export const viewStatus = async (req, res) => {
  const status = await findActive(req.params.id, req.userId);
  if (!same(status.user, req.userId)) {
    const view = { user: req.userId, at: new Date() };
    const { modifiedCount } = await Status.updateOne(
      { _id: status._id, "viewers.user": { $ne: req.userId } },
      { $push: { viewers: view } }
    );
    if (modifiedCount) {
      emitToUser(status.user, "status:viewed", { statusId: status._id, viewer: view });
      emitToUser(req.userId, "status:seen", { statusId: status._id });
    }
  }
  res.json({ success: true });
};

export const replyToStatus = async (req, res) => {
  const status = await findActive(req.params.id, req.userId);
  if (same(status.user, req.userId)) throw new HttpError(400, "This is your own status");
  const content = text(req.body?.content, 65536, "Reply");
  if (!content) throw new HttpError(400, "Reply cannot be empty");
  const chat = await Chat.findOne({
    isGroup: { $ne: true },
    participants: { $all: [req.userId, status.user], $size: 2 },
  }).lean();
  if (!chat) throw new HttpError(404, "Chat not found");
  await createMessage(chat, req.userId, {
    type: "text",
    content,
    replyTo: {
      statusId: status._id,
      sender: status.user,
      type: status.type,
      content: status.content.slice(0, 300),
      // The picture disappears with the status, so the quote does not link to it
    },
  });
  res.status(201).json({ success: true });
};

export const deleteStatus = async (req, res) => {
  const status = await Status.findOneAndDelete({
    _id: requireId(req.params.id, "status ID"),
    user: req.userId,
  }).lean();
  if (!status) throw new HttpError(404, "Status not found");
  await releaseFile(status.file?.url);
  emitToUsers([req.userId, ...(await contactsOf(req.userId))], "status:deleted", {
    statusId: status._id,
  });
  res.json({ success: true });
};

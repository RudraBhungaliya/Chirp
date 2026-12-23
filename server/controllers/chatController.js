import Chat from "../models/Chat.js";
import Message from "../models/Message.js";
import User from "../models/User.js";
import { emitToUser } from "../realtime/hub.js";
import {
  countUnread,
  getChatFor,
  isAdmin,
  isMember,
  listChatsFor,
  pushChat,
  requireChat,
  requireGroup,
  updateMemberState,
} from "../services/chats.js";
import { releaseFile } from "../services/media.js";
import { postSystem } from "../services/messages.js";
import { HttpError, idList, requireId, text } from "../utils/http.js";

const MAX_GROUP_SIZE = 1024;
const DAY = 24 * 60 * 60;
const DISAPPEARING_OPTIONS = [0, DAY, 7 * DAY, 90 * DAY];
const DUPLICATE_KEY = 11000;

const requireUsers = async (ids) => {
  const found = await User.countDocuments({ _id: { $in: ids } });
  if (found !== ids.length) throw new HttpError(404, "User not found");
};

export const getChats = async (req, res) => {
  res.json(await listChatsFor(req.userId));
};

export const getChat = async (req, res) => {
  await requireChat(req.params.chatId, req.userId);
  res.json(await getChatFor(req.params.chatId, req.userId));
};

// Open (or create) the one-to-one chat with a user; your own id opens "message yourself"
export const createChat = async (req, res) => {
  const me = req.userId;
  const other = requireId(req.body?.userId, "user ID");
  const participants = [...new Set([me, other])];
  await requireUsers(participants);
  const directKey = [...participants].sort().join(":");

  const find = () =>
    Chat.findOne({
      isGroup: { $ne: true },
      participants: { $all: participants, $size: participants.length },
    }).lean();

  let chat = await find();
  if (!chat) {
    try {
      chat = await Chat.create({
        participants,
        directKey,
        // Stays out of the other person's list until there is a message
        state: other === me ? {} : { [other]: { hidden: true } },
      });
    } catch (err) {
      if (err.code !== DUPLICATE_KEY) throw err;
      chat = await find();
    }
  }
  if (chat.state?.[me]?.hidden) await updateMemberState(chat._id, me, { hidden: false });
  res.json(await getChatFor(chat._id, me));
};

export const createGroup = async (req, res) => {
  const name = text(req.body?.name, 100, "Group name");
  if (!name) throw new HttpError(400, "Group name is required");
  const members = idList(req.body?.members, "Members").filter((id) => id !== req.userId);
  if (!members.length) throw new HttpError(400, "Add at least one member");
  if (members.length + 1 > MAX_GROUP_SIZE) {
    throw new HttpError(400, `Groups can have at most ${MAX_GROUP_SIZE} members`);
  }
  await requireUsers(members);

  const chat = await Chat.create({
    isGroup: true,
    name,
    description: text(req.body.description, 2048, "Description"),
    participants: [req.userId, ...members],
    admins: [req.userId],
    createdBy: req.userId,
  });
  await postSystem(chat, req.userId, "created", { value: name });
  await pushChat(chat._id, chat.participants);
  res.status(201).json(await getChatFor(chat._id, req.userId));
};

export const updateChat = async (req, res) => {
  const chat = await requireChat(req.params.chatId, req.userId);
  const body = req.body || {};
  const changes = {};
  const notices = [];
  const admin = isAdmin(chat, req.userId);

  if (chat.isGroup && chat.onlyAdminsEdit && !admin) {
    throw new HttpError(403, "Only group admins can edit this group");
  }
  if (body.disappearing !== undefined && body.disappearing !== (chat.disappearing || 0)) {
    if (!DISAPPEARING_OPTIONS.includes(body.disappearing)) {
      throw new HttpError(400, "Invalid disappearing messages duration");
    }
    changes.disappearing = body.disappearing;
    notices.push(["disappearing", String(body.disappearing)]);
  }

  if (chat.isGroup) {
    if (body.name !== undefined) {
      const name = text(body.name, 100, "Group name");
      if (!name) throw new HttpError(400, "Group name is required");
      if (name !== chat.name) {
        changes.name = name;
        notices.push(["renamed", name]);
      }
    }
    if (body.description !== undefined) {
      const description = text(body.description, 2048, "Description");
      if (description !== chat.description) {
        changes.description = description;
        notices.push(["description", ""]);
      }
    }
    for (const key of ["onlyAdminsSend", "onlyAdminsEdit"]) {
      if (typeof body[key] !== "boolean" || body[key] === Boolean(chat[key])) continue;
      if (!admin) throw new HttpError(403, "Only group admins can do that");
      changes[key] = body[key];
      notices.push([key, String(body[key])]);
    }
  }

  if (Object.keys(changes).length) {
    await Chat.updateOne({ _id: chat._id }, { $set: changes });
    for (const [kind, value] of notices) await postSystem(chat, req.userId, kind, { value });
    await pushChat(chat._id, chat.participants);
  }
  res.json(await getChatFor(chat._id, req.userId));
};

export const updateGroupAvatar = async (req, res) => {
  const chat = await requireGroup(req.params.chatId, req.userId);
  if (chat.onlyAdminsEdit && !isAdmin(chat, req.userId)) {
    await releaseFile(req.file?.url);
    throw new HttpError(403, "Only group admins can edit this group");
  }
  if (!req.file) throw new HttpError(400, "Choose a PNG, JPEG, WebP or GIF image");
  await Chat.updateOne({ _id: chat._id }, { $set: { avatar: req.file.url } });
  await releaseFile(chat.avatar);
  await postSystem(chat, req.userId, "avatar");
  await pushChat(chat._id, chat.participants);
  res.json(await getChatFor(chat._id, req.userId));
};

export const addMembers = async (req, res) => {
  const chat = await requireGroup(req.params.chatId, req.userId, { admin: true });
  const added = idList(req.body?.userIds, "Members").filter((id) => !isMember(chat, id));
  if (added.length) {
    if (chat.participants.length + added.length > MAX_GROUP_SIZE) {
      throw new HttpError(400, `Groups can have at most ${MAX_GROUP_SIZE} members`);
    }
    await requireUsers(added);
    // One ms earlier, so the "added you" notice itself is visible to them
    const joinedAt = new Date(Date.now() - 1);
    const updated = await Chat.findByIdAndUpdate(
      chat._id,
      {
        $addToSet: { participants: { $each: added } },
        $set: Object.fromEntries(added.map((id) => [`state.${id}`, { joinedAt }])),
      },
      { returnDocument: "after" }
    ).lean();
    await postSystem(updated, req.userId, "added", { targets: added });
    await pushChat(chat._id, updated.participants);
  }
  res.json(await getChatFor(chat._id, req.userId));
};

// Removes someone else (admins) or yourself (leave)
export const removeMember = async (req, res) => {
  const target = requireId(req.params.userId, "user ID");
  const leaving = target === req.userId;
  const chat = await requireGroup(req.params.chatId, req.userId, { admin: !leaving });
  if (!isMember(chat, target)) throw new HttpError(404, "That person is not in the group");

  // Posted first so that the person leaving is still told about it
  await postSystem(chat, req.userId, leaving ? "left" : "removed", { targets: [target] });
  const updated = await Chat.findByIdAndUpdate(
    chat._id,
    { $pull: { participants: target, admins: target } },
    { returnDocument: "after" }
  ).lean();
  await Message.updateMany(
    { chatId: chat._id, $or: [{ unreadBy: target }, { undeliveredTo: target }] },
    { $pull: { unreadBy: target, undeliveredTo: target } }
  );

  // A group must never be left without an admin
  if (updated.participants.length && !updated.admins.length) {
    const heir = updated.participants[0];
    await Chat.updateOne({ _id: chat._id }, { $addToSet: { admins: heir } });
  }
  emitToUser(target, "chat:removed", { chatId: chat._id });
  await pushChat(chat._id, updated.participants);
  res.json({ success: true });
};

export const setAdmin = async (req, res) => {
  const chat = await requireGroup(req.params.chatId, req.userId, { admin: true });
  const target = requireId(req.params.userId, "user ID");
  if (!isMember(chat, target)) throw new HttpError(404, "That person is not in the group");
  const promote = req.body?.admin === true;
  if (!promote && chat.admins.length === 1 && isAdmin(chat, target)) {
    throw new HttpError(400, "A group needs at least one admin");
  }
  if (promote !== isAdmin(chat, target)) {
    await Chat.updateOne(
      { _id: chat._id },
      promote ? { $addToSet: { admins: target } } : { $pull: { admins: target } }
    );
    await postSystem(chat, req.userId, promote ? "promoted" : "demoted", { targets: [target] });
    await pushChat(chat._id, chat.participants);
  }
  res.json(await getChatFor(chat._id, req.userId));
};

// Personal settings: pin, archive, mute, mark unread
export const updateState = async (req, res) => {
  const chat = await requireChat(req.params.chatId, req.userId);
  const { archived, pinned, mutedUntil, markedUnread } = req.body || {};
  const changes = {};
  if (typeof archived === "boolean") {
    changes.archived = archived;
    if (archived) changes.pinnedAt = null;
  }
  if (typeof pinned === "boolean") changes.pinnedAt = pinned ? new Date() : null;
  if (typeof markedUnread === "boolean") changes.markedUnread = markedUnread;
  if (mutedUntil !== undefined) {
    const until = mutedUntil === null ? null : new Date(mutedUntil);
    if (until && Number.isNaN(+until)) throw new HttpError(400, "Invalid mute time");
    changes.mutedUntil = until;
  }
  if (Object.keys(changes).length) await updateMemberState(chat._id, req.userId, changes);
  await pushChat(chat._id, [req.userId]);
  res.json(await getChatFor(chat._id, req.userId));
};

const clearFor = async (chatId, userId, extra = {}) => {
  await updateMemberState(chatId, userId, { clearedAt: new Date(), ...extra });
  await Message.updateMany(
    { chatId, $or: [{ unreadBy: userId }, { starredBy: userId }] },
    { $pull: { unreadBy: userId, starredBy: userId } }
  );
};

export const clearChat = async (req, res) => {
  const chat = await requireChat(req.params.chatId, req.userId);
  await clearFor(chat._id, req.userId);
  await pushChat(chat._id, [req.userId]);
  res.json({ success: true, unreadCount: await countUnread(chat._id, req.userId) });
};

// Removes the chat from my list only. It returns when someone writes again.
export const deleteChat = async (req, res) => {
  const chat = await requireChat(req.params.chatId, req.userId);
  if (chat.isGroup) throw new HttpError(400, "Leave the group to remove it");
  await clearFor(chat._id, req.userId, { hidden: true, pinnedAt: null, archived: false });
  emitToUser(req.userId, "chat:removed", { chatId: chat._id });
  res.json({ success: true });
};

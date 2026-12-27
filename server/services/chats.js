import Chat from "../models/Chat.js";
import Message from "../models/Message.js";
import { HttpError, oid, requireId } from "../utils/http.js";
import { emitToUser } from "../realtime/hub.js";
import { serializeMessage } from "./messages.js";
import { signUrl } from "./media.js";

const EPOCH = new Date(0);

export const memberState = (chat, userId) => chat.state?.[String(userId)] || {};

export const isMember = (chat, userId) =>
  chat.participants.some((p) => String(p) === String(userId));

export const isAdmin = (chat, userId) =>
  (chat.admins || []).some((a) => String(a) === String(userId));

// A member only sees messages after they joined and after they last cleared the chat
export const visibleFrom = (chat, userId) => {
  const { joinedAt, clearedAt } = memberState(chat, userId);
  return new Date(Math.max(+new Date(joinedAt || EPOCH), +new Date(clearedAt || EPOCH)));
};

// Filter matching every message in the chat that this member may see
export const visibleFilter = (chat, userId) => ({
  chatId: chat._id,
  createdAt: { $gt: visibleFrom(chat, userId) },
  deletedFor: { $ne: oid(userId) },
  // Expired messages are gone at once, even before the sweeper deletes them
  expiresAt: { $not: { $lte: new Date() } },
});

export const requireChat = async (chatId, userId) => {
  requireId(chatId, "chat ID");
  const chat = await Chat.findById(chatId).lean();
  if (!chat) throw new HttpError(404, "Chat not found");
  if (!isMember(chat, userId)) throw new HttpError(403, "You are not in this chat");
  return chat;
};

export const requireGroup = async (chatId, userId, { admin = false } = {}) => {
  const chat = await requireChat(chatId, userId);
  if (!chat.isGroup) throw new HttpError(400, "This is not a group");
  if (admin && !isAdmin(chat, userId)) throw new HttpError(403, "Only group admins can do that");
  return chat;
};

export const updateMemberState = (chatId, userId, changes) =>
  Chat.updateOne(
    { _id: chatId },
    {
      $set: Object.fromEntries(
        Object.entries(changes).map(([key, value]) => [`state.${userId}.${key}`, value])
      ),
    },
    { timestamps: false }
  );

export const countUnread = (chatId, userId) =>
  Message.countDocuments({ chatId, unreadBy: userId, deletedFor: { $ne: userId } });

const lastVisibleMessage = async (chat, userId) => {
  const last = chat.lastMessage;
  if (
    last?._id &&
    last.createdAt > visibleFrom(chat, userId) &&
    !(last.deletedFor || []).some((id) => String(id) === String(userId))
  ) {
    return last;
  }
  return Message.findOne(visibleFilter(chat, userId)).sort({ createdAt: -1, _id: -1 }).lean();
};

// `chat.lastMessage` must be populated
const serializeChat = async (chat, userId, unreadCount) => {
  const state = memberState(chat, userId);
  const last = await lastVisibleMessage(chat, userId);
  return {
    _id: chat._id,
    isGroup: Boolean(chat.isGroup),
    name: chat.name || "",
    description: chat.description || "",
    avatar: signUrl(chat.avatar),
    createdBy: chat.createdBy || null,
    createdAt: chat.createdAt,
    participants: chat.participants,
    admins: chat.admins || [],
    onlyAdminsSend: Boolean(chat.onlyAdminsSend),
    onlyAdminsEdit: Boolean(chat.onlyAdminsEdit),
    disappearing: chat.disappearing || 0,
    lastMessage: last ? serializeMessage(last, userId) : null,
    activityAt: last?.createdAt || state.joinedAt || chat.createdAt,
    visibleFrom: visibleFrom(chat, userId),
    unreadCount,
    markedUnread: Boolean(state.markedUnread),
    archived: Boolean(state.archived),
    pinnedAt: state.pinnedAt || null,
    mutedUntil: state.mutedUntil || null,
  };
};

export const getChatFor = async (chatId, userId) => {
  const chat = await Chat.findById(chatId).populate("lastMessage").lean();
  if (!chat || !isMember(chat, userId)) return null;
  return serializeChat(chat, userId, await countUnread(chatId, userId));
};

export const listChatsFor = async (userId) => {
  const [chats, unread] = await Promise.all([
    Chat.find({ participants: userId, [`state.${userId}.hidden`]: { $ne: true } })
      .populate("lastMessage")
      .lean(),
    Message.aggregate([
      { $match: { unreadBy: oid(userId), deletedFor: { $ne: oid(userId) } } },
      { $group: { _id: "$chatId", count: { $sum: 1 } } },
    ]),
  ]);
  const counts = new Map(unread.map((u) => [String(u._id), u.count]));
  return Promise.all(
    chats.map((chat) => serializeChat(chat, userId, counts.get(String(chat._id)) || 0))
  );
};

// Sends each listed member their own view of the chat
export const pushChat = async (chatId, userIds) => {
  await Promise.all(
    userIds.map(async (userId) => {
      const chat = await getChatFor(chatId, userId);
      if (chat) emitToUser(userId, "chat:upsert", chat);
    })
  );
};

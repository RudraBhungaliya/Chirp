import User from "../models/User.js";
import { emitToUsers, getOnlineUserIds, isUserOnline } from "../realtime/hub.js";
import { signUrl } from "./media.js";

const has = (list, id) => (list || []).some((x) => String(x) === String(id));

// What `viewerId` is allowed to know about `user`
export const publicUser = (user, viewerId) => {
  const self = String(user._id) === String(viewerId);
  const hidden =
    !self && (user.privacy?.lastSeen === "nobody" || has(user.blocked, viewerId));
  return {
    _id: user._id,
    userName: user.userName,
    displayName: user.displayName,
    avatar: signUrl(user.avatar),
    bio: user.bio || "",
    isActive: !hidden && isUserOnline(user._id),
    lastSeen: hidden ? null : user.lastSeen,
  };
};

export const privateUser = (user) => ({
  ...publicUser(user, user._id),
  email: user.email,
  blocked: user.blocked || [],
  privacy: {
    lastSeen: user.privacy?.lastSeen || "everyone",
    readReceipts: user.privacy?.readReceipts !== false,
  },
});

// Presence is part of the payload, so each audience is addressed separately
export const broadcastUser = (user) => {
  const allowed = [];
  const restricted = [];
  for (const id of getOnlineUserIds()) {
    if (id === String(user._id)) continue;
    (has(user.blocked, id) ? restricted : allowed).push(id);
  }
  emitToUsers(allowed, "user:update", publicUser(user, allowed[0]));
  emitToUsers(restricted, "user:update", publicUser(user, restricted[0]));
  emitToUsers([user._id], "me:update", privateUser(user));
};

export const updatePresence = async (userId) => {
  const user = await User.findByIdAndUpdate(
    userId,
    { isActive: isUserOnline(userId), lastSeen: new Date() },
    { returnDocument: "after" }
  ).lean();
  if (user) broadcastUser(user);
};

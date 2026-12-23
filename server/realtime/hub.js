// Holds the Socket.IO server and who is connected, so that controllers and
// services can push events without importing the gateway.
let io = null;
const sockets = new Map(); // userId -> Set of socket ids

export const setIo = (instance) => {
  io = instance;
};

export const emitToUser = (userId, event, payload) => {
  io?.to(`user:${userId}`).emit(event, payload);
};

export const emitToUsers = (userIds, event, payload) => {
  const rooms = [...new Set(userIds.map((id) => `user:${id}`))];
  if (rooms.length) io?.to(rooms).emit(event, payload);
};

export const emitToAll = (event, payload) => io?.emit(event, payload);

// Returns true when this is the user's first connection
export const addSocket = (userId, socketId) => {
  const set = sockets.get(userId) || new Set();
  set.add(socketId);
  sockets.set(userId, set);
  return set.size === 1;
};

// Returns true when the user has no connections left
export const removeSocket = (userId, socketId) => {
  const set = sockets.get(userId);
  if (!set) return false;
  set.delete(socketId);
  if (set.size) return false;
  sockets.delete(userId);
  return true;
};

export const isUserOnline = (userId) => sockets.has(String(userId));
export const getOnlineUserIds = () => [...sockets.keys()];

import { Server } from "socket.io";
import { corsOrigin } from "../config/env.js";
import { verifyToken } from "../middleware/auth.js";
import User from "../models/User.js";
import { countUnread, requireChat, updateMemberState } from "../services/chats.js";
import { markDelivered, markRead } from "../services/messages.js";
import { updatePresence } from "../services/users.js";
import { registerCalls } from "./calls.js";
import { addSocket, emitToUser, emitToUsers, removeSocket, setIo } from "./hub.js";

// Refreshing a page drops and reopens the socket; do not flicker offline
const OFFLINE_GRACE_MS = 3000;

export const createGateway = (server) => {
  const io = new Server(server, {
    cors: { origin: corsOrigin, credentials: true },
    pingInterval: 10000,
    pingTimeout: 8000,
    maxHttpBufferSize: 1e6,
  });
  setIo(io);

  io.use(async (socket, next) => {
    try {
      socket.userId = verifyToken(socket.handshake.auth?.token);
    } catch {
      return next(new Error("unauthorized"));
    }
    try {
      if (!(await User.exists({ _id: socket.userId }))) return next(new Error("unauthorized"));
      next();
    } catch {
      next(new Error("unavailable"));
    }
  });

  io.on("connection", (socket) => {
    const { userId } = socket;
    socket.join(`user:${userId}`);
    if (addSocket(userId, socket.id)) {
      updatePresence(userId).catch((err) => console.error("Presence:", err.message));
    }

    // Validates input, reports failures through the ack, and never lets one
    // client's bad payload crash the process.
    const handle = (event, fn) => {
      socket.on(event, async (payload, ack) => {
        const reply = typeof ack === "function" ? ack : () => {};
        try {
          const result = await fn(payload && typeof payload === "object" ? payload : {});
          reply({ ok: true, ...result });
        } catch (err) {
          if (!err.status) console.error(`Socket ${event}:`, err);
          reply({ ok: false, error: err.status ? err.message : "Something went wrong" });
        }
      });
    };

    handle("typing", async ({ chatId, state }) => {
      const chat = await requireChat(chatId, userId);
      const others = chat.participants.map(String).filter((id) => id !== userId);
      if (!chat.isGroup && others.length) {
        if (await User.exists({ _id: others[0], blocked: userId })) return;
      }
      emitToUsers(others, "typing", {
        chatId,
        userId,
        state: ["typing", "recording"].includes(state) ? state : null,
      });
    });

    handle("delivered", ({ chatId } = {}) =>
      chatId ? requireChat(chatId, userId).then(() => markDelivered(userId, chatId)) : markDelivered(userId)
    );

    handle("read", async ({ chatId }) => {
      const chat = await requireChat(chatId, userId);
      await markRead(userId, chat);
      if (chat.state?.[userId]?.markedUnread) {
        await updateMemberState(chatId, userId, { markedUnread: false });
      }
      emitToUser(userId, "chat:read", { chatId, unreadCount: await countUnread(chatId, userId) });
    });

    registerCalls(socket, handle);

    socket.on("disconnect", () => {
      setTimeout(() => {
        if (removeSocket(userId, socket.id)) {
          updatePresence(userId).catch((err) => console.error("Presence:", err.message));
        }
      }, OFFLINE_GRACE_MS).unref();
    });
  });

  return io;
};

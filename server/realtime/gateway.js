import { Server } from "socket.io";
import env, { corsOrigin } from "../config/env.js";
import { whenDbReady } from "../config/db.js";
import { verifyToken } from "../middleware/auth.js";
import User from "../models/User.js";
import { countUnread, requireChat, updateMemberState } from "../services/chats.js";
import {
  addConnection,
  RENEW_MS,
  removeConnection,
  renewConnections,
} from "../services/connections.js";
import { markDelivered, markRead } from "../services/messages.js";
import { updatePresence } from "../services/users.js";
import { background, delay } from "../utils/background.js";
import { subscribe } from "./bus.js";
import { announceRinging, deviceLeft, registerCalls } from "./calls.js";
import { deviceRoom, emitLocally, emitToUser, emitToUsers, setIo, userRoom } from "./hub.js";

// Refreshing a page drops and reopens the socket; do not flicker offline
const OFFLINE_GRACE_MS = 3000;

export const createGateway = (server) => {
  const io = new Server(server, {
    path: "/api/socket.io", // next to the REST API, so hosts route both alike
    cors: { origin: corsOrigin, credentials: true },
    pingInterval: 10000,
    pingTimeout: 8000,
    maxHttpBufferSize: 1e6,
  });
  setIo(io);

  // After a gap in the event stream clients must catch up, which they do on connect
  const listen = () => subscribe(emitLocally, () => io.disconnectSockets(true));

  const renewal = setInterval(() => {
    background(Promise.resolve(renewConnections([...io.sockets.sockets.keys()])), "Presence");
  }, RENEW_MS);
  renewal.unref();
  io.engine.on("close", () => clearInterval(renewal));

  io.use(async (socket, next) => {
    let userId;
    try {
      userId = verifyToken(socket.handshake.auth?.token);
    } catch {
      return next(new Error("unauthorized"));
    }
    try {
      if (!(await whenDbReady())) return next(new Error("unavailable"));
      if (!(await User.exists({ _id: userId }))) return next(new Error("unauthorized"));
      if (env.cluster) await listen();
      const { deviceId } = socket.handshake.auth;
      const known = typeof deviceId === "string" && /^[\w-]{8,64}$/.test(deviceId);
      socket.data = { userId, device: known ? deviceId : socket.id };
      next();
    } catch (err) {
      console.error("Socket handshake:", err.message);
      next(new Error("unavailable"));
    }
  });

  io.on("connection", (socket) => {
    const { userId, device } = socket.data;
    socket.join([userRoom(userId), deviceRoom(userId, device)]);

    const joined = addConnection(socket.id, userId, device);
    background(
      joined.then(async (first) => {
        if (first) await updatePresence(userId);
        await announceRinging(socket);
      }),
      "Connect"
    );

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
      background(
        (async () => {
          await joined.catch(() => {});
          await delay(OFFLINE_GRACE_MS);
          if (await removeConnection(socket.id, userId)) await updatePresence(userId);
          await deviceLeft(userId, device);
        })(),
        "Disconnect"
      );
    });
  });

  return io;
};

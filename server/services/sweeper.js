import Message from "../models/Message.js";
import Status from "../models/Status.js";
import Chat from "../models/Chat.js";
import { emitToUsers } from "../realtime/hub.js";
import { releaseFile } from "./media.js";

const INTERVAL_MS = 30_000;

// Removes expired statuses and disappearing messages together with their files.
// A plain TTL index would leave the uploaded bytes behind for ever.
export const sweep = async () => {
  const expired = { expiresAt: { $lte: new Date() } };

  const statuses = await Status.find(expired).select("file").limit(500).lean();
  if (statuses.length) {
    await Status.deleteMany({ _id: { $in: statuses.map((s) => s._id) } });
    for (const s of statuses) await releaseFile(s.file?.url);
  }

  const messages = await Message.find(expired).select("chatId file").limit(500).lean();
  if (!messages.length) return;
  await Message.deleteMany({ _id: { $in: messages.map((m) => m._id) } });
  for (const m of messages) await releaseFile(m.file?.url);

  const byChat = Map.groupBy(messages, (m) => String(m.chatId));
  for (const [chatId, list] of byChat) {
    const chat = await Chat.findById(chatId).select("participants").lean();
    if (chat) {
      emitToUsers(chat.participants, "message:removed", { chatId, ids: list.map((m) => m._id) });
    }
  }
};

export const startSweeper = () => {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await sweep();
    } catch (err) {
      console.error("Sweep failed:", err.message);
    } finally {
      running = false;
    }
  }, INTERVAL_MS);
  timer.unref();
  return () => clearInterval(timer);
};

import { useSyncExternalStore } from "react";

const initial = () => ({
  me: null,
  users: {},
  chats: {},
  messages: {}, // chatId -> { list (oldest first, no gaps), hasMore }
  outbox: [], // messages the server has not confirmed yet, oldest first
  progress: {}, // clientId -> 0..1
  typing: {}, // chatId -> { userId: "typing" | "recording" }
  statuses: [],
  selectedId: null,
  jumpTo: null, // { chatId, messageId }
  ready: false,
  connected: false,
  call: null,
  toasts: [],
  config: { devLogin: false, maxFileSize: 2048 * 1024 * 1024, iceServers: [] },
});

let state = initial();
const listeners = new Set();

export const getState = () => state;

export const setState = (update) => {
  const patch = typeof update === "function" ? update(state) : update;
  if (!patch) return;
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
};

export const resetState = () => setState({ ...initial(), config: state.config });

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

// `selector` must return a value that keeps its identity until it really changes
export const useStore = (selector) => useSyncExternalStore(subscribe, () => selector(state));

export const useChat = (id) => useStore((s) => (id ? s.chats[id] : undefined));
export const useUser = (id) => useStore((s) => (id ? s.users[id] : undefined));
export const useMe = () => useStore((s) => s.me);

/* ---------- derived ---------- */

export const nameOf = (id, lower = false) => {
  if (id === state.me?._id) return lower ? "you" : "You";
  return state.users[id]?.displayName || "Someone";
};

export const otherId = (chat, meId = state.me?._id) =>
  chat.isGroup ? null : chat.participants.find((id) => id !== meId) || meId;

export const chatTitle = (chat, users = state.users, me = state.me) => {
  if (chat.isGroup) return chat.name;
  const id = otherId(chat, me?._id);
  const name = users[id]?.displayName || "Someone";
  return id === me?._id ? `${name} (You)` : name;
};

export const chatAvatar = (chat, users = state.users, me = state.me) =>
  chat.isGroup ? chat.avatar : users[otherId(chat, me?._id)]?.avatar;

export const isMuted = (chat) => Boolean(chat.mutedUntil && new Date(chat.mutedUntil) > Date.now());

let toastId = 0;
export const toast = (text, kind = "info") => {
  const id = ++toastId;
  setState((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, kind }] }));
  setTimeout(() => setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 4500);
};

// Runs an action and shows its failure to the user; resolves to undefined on error
export const attempt = async (promise) => {
  try {
    return await promise;
  } catch (err) {
    toast(err.message || "Something went wrong", "error");
    return undefined;
  }
};

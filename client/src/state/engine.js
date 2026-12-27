import localforage from "localforage";
import { io } from "socket.io-client";
import { api, API, setSession, upload } from "../lib/api";
import { preview } from "../lib/format";
import { attachCalls, dropCall } from "./call";
import { playIncoming, showNotification } from "./notify";
import {
  chatAvatar,
  chatTitle,
  getState,
  isMuted,
  nameOf,
  resetState,
  setState,
  toast,
} from "./store";

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || API || undefined;
const PAGE = 50;
const CACHED_PER_CHAT = 50;
const SYNC_MARGIN_MS = 60_000; // covers events lost while a drop went unnoticed
const TYPING_TTL_MS = 5000;
const TYPING_EVERY_MS = 2500;

// Tells the server that a reconnecting socket is still this tab, e.g. during a call
const DEVICE_ID = crypto.randomUUID();

const db = localforage.createInstance({ name: "chirp" });

let socket = null;
let session = 0; // bumped on sign-in/out, so late responses of an old session are ignored
let userKey = "";
let lastSync = null;
let onSignOut = () => {};

const byId = (list) => Object.fromEntries(list.map((x) => [x._id, x]));

/* ================= local cache ================= */

let saveTimer = null;
const persist = () => {
  if (saveTimer || !userKey) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const { me, users, chats, messages } = getState();
    if (!me) return;
    const recent = Object.fromEntries(
      Object.entries(messages).map(([id, { list, hasMore }]) => [
        id,
        { list: list.slice(-CACHED_PER_CHAT), hasMore: hasMore || list.length > CACHED_PER_CHAT },
      ])
    );
    db.setItem(`${userKey}:state`, { users, chats, messages: recent, lastSync }).catch(() => {});
  }, 1000);
};

const outboxKey = (clientId) => `${userKey}:outbox:${clientId}`;

const loadOutbox = async (prefix) => {
  const items = [];
  await db.iterate((value, key) => {
    if (key.startsWith(prefix)) items.push(value);
  });
  return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
};

/* ================= message bookkeeping ================= */

const order = (a, b) =>
  a.createdAt === b.createdAt ? (a._id < b._id ? -1 : 1) : a.createdAt < b.createdAt ? -1 : 1;

const statusOf = (m) => {
  if (!m.recipients?.length) return m.status;
  if (m.recipients.every((id) => m.readAt[id])) return "read";
  return m.recipients.every((id) => m.deliveredAt[id] || m.readAt[id]) ? "delivered" : "sent";
};

// Merges messages into a chat without ever creating a gap in its history
const merge = (entry, incoming) => {
  if (!entry) return entry;
  const map = new Map(entry.list.map((m) => [m._id, m]));
  const oldest = entry.list[0]?.createdAt;
  for (const m of incoming) {
    const known = map.get(m._id);
    // An equally old copy never wins: receipts applied since then would be lost
    if (known ? known.updatedAt < m.updatedAt : !entry.hasMore || !oldest || m.createdAt >= oldest) {
      map.set(m._id, m);
    }
  }
  return { ...entry, list: [...map.values()].sort(order) };
};

const putChat = (chat) =>
  setState((s) => {
    const entry = s.messages[chat._id];
    const cleared = entry?.list.length && entry.list[0].createdAt <= chat.visibleFrom;
    return {
      chats: { ...s.chats, [chat._id]: chat },
      ...(cleared && {
        messages: {
          ...s.messages,
          [chat._id]: { list: entry.list.filter((m) => m.createdAt > chat.visibleFrom), hasMore: false },
        },
      }),
    };
  });

const refreshChat = async (chatId) => {
  const current = session;
  try {
    const chat = await api("GET", `/chats/${chatId}`);
    if (current === session) putChat(chat);
  } catch {
    // The next sync will bring it
  }
};

const dropChat = (chatId) =>
  setState((s) => {
    const { [chatId]: _chat, ...chats } = s.chats;
    const { [chatId]: _list, ...messages } = s.messages;
    return { chats, messages, selectedId: s.selectedId === chatId ? null : s.selectedId };
  });

const dropFromOutbox = (clientId) => {
  resumes.delete(clientId);
  db.removeItem(outboxKey(clientId)).catch(() => {});
  setState((s) => {
    const { [clientId]: _done, ...progress } = s.progress;
    return { outbox: s.outbox.filter((m) => m.clientId !== clientId), progress };
  });
};

const applyMessage = (m) => {
  if (m.clientId && getState().outbox.some((o) => o.clientId === m.clientId)) dropFromOutbox(m.clientId);
  setState((s) => {
    const chat = s.chats[m.chatId];
    const last = chat?.lastMessage;
    const isLast = chat && (!last || (last._id === m._id ? last.updatedAt < m.updatedAt : order(last, m) < 0));
    return {
      messages: { ...s.messages, ...(s.messages[m.chatId] && { [m.chatId]: merge(s.messages[m.chatId], [m]) }) },
      ...(isLast && {
        chats: {
          ...s.chats,
          [m.chatId]: {
            ...chat,
            lastMessage: m,
            activityAt: m.createdAt > chat.activityAt ? m.createdAt : chat.activityAt,
          },
        },
      }),
    };
  });
  persist();
};

const removeMessages = (chatId, ids) => {
  const gone = new Set(ids);
  setState((s) => {
    const entry = s.messages[chatId];
    return entry && {
      messages: { ...s.messages, [chatId]: { ...entry, list: entry.list.filter((m) => !gone.has(m._id)) } },
    };
  });
  const last = getState().chats[chatId]?.lastMessage;
  if (last && gone.has(last._id)) refreshChat(chatId);
  persist();
};

/* ================= reading ================= */

const isReading = (chatId) =>
  getState().selectedId === chatId && document.visibilityState === "visible" && document.hasFocus();

const markRead = (chatId) => {
  const chat = getState().chats[chatId];
  if (!chat || !socket?.connected) return;
  if (!chat.unreadCount && !chat.markedUnread) return;
  setState((s) => ({ chats: { ...s.chats, [chatId]: { ...chat, unreadCount: 0, markedUnread: false } } }));
  socket.emit("read", { chatId });
};

const onAttention = () => {
  const { selectedId } = getState();
  if (selectedId && isReading(selectedId)) markRead(selectedId);
};

/* ================= socket events ================= */

const seen = new Set();

const onNewMessage = async (m) => {
  const { me, chats } = getState();
  if (m.updatedAt > (lastSync || "")) lastSync = m.updatedAt;
  const repeat = seen.has(m._id);
  seen.add(m._id);
  setTyping(m.chatId, m.sender, null);
  if (!chats[m.chatId]) await refreshChat(m.chatId); // arrives with its unread count
  else if (!repeat && m.sender !== me._id && m.type !== "system" && m.call?.outcome !== "completed") {
    setState((s) => {
      const chat = s.chats[m.chatId];
      return chat && { chats: { ...s.chats, [m.chatId]: { ...chat, unreadCount: chat.unreadCount + 1 } } };
    });
  }
  applyMessage(m);
  if (repeat || m.sender === me._id || m.type === "system") return;

  if (isReading(m.chatId)) return markRead(m.chatId);
  socket?.emit("delivered", { chatId: m.chatId });
  const chat = getState().chats[m.chatId];
  if (!chat || isMuted(chat) || m.call) return;
  playIncoming();
  const body = preview(m, { nameOf, meId: me._id });
  showNotification({
    title: chatTitle(chat),
    body: chat.isGroup ? `${nameOf(m.sender)}: ${body}` : body,
    icon: chatAvatar(chat),
    tag: m.chatId,
    onClick: () => selectChat(m.chatId),
  });
};

const onReceipt = ({ chatId, userId, kind, at }) => {
  const { me } = getState();
  const update = (m) => {
    if (!m || m.sender !== me._id || m.createdAt > at || !m.recipients?.includes(userId)) return m;
    if (m.readAt[userId] || (kind === "delivered" && m.deliveredAt[userId])) return m;
    const next = {
      ...m,
      deliveredAt: { ...m.deliveredAt, [userId]: m.deliveredAt[userId] || at },
      readAt: kind === "read" ? { ...m.readAt, [userId]: at } : m.readAt,
    };
    return { ...next, status: statusOf(next) };
  };
  setState((s) => {
    const chat = s.chats[chatId];
    const entry = s.messages[chatId];
    return {
      ...(chat && { chats: { ...s.chats, [chatId]: { ...chat, lastMessage: update(chat.lastMessage) } } }),
      ...(entry && { messages: { ...s.messages, [chatId]: { ...entry, list: entry.list.map(update) } } }),
    };
  });
};

const typingTimers = new Map();
const setTyping = (chatId, userId, value) => {
  const key = `${chatId}:${userId}`;
  clearTimeout(typingTimers.get(key));
  typingTimers.delete(key);
  setState((s) => {
    const current = s.typing[chatId] || {};
    if ((current[userId] || null) === value) return null;
    const { [userId]: _old, ...rest } = current;
    return { typing: { ...s.typing, [chatId]: value ? { ...rest, [userId]: value } : rest } };
  });
  if (value) typingTimers.set(key, setTimeout(() => setTyping(chatId, userId, null), TYPING_TTL_MS));
};

/* ================= sync ================= */

const loadUsers = async () => setState({ users: byId(await api("GET", "/users")) });
const loadStatuses = async () => setState({ statuses: await api("GET", "/status") });

let retryTimer = null;
const sync = async () => {
  const current = session;
  clearTimeout(retryTimer);
  try {
    const since = new Date(lastSync ? new Date(lastSync) - SYNC_MARGIN_MS : Date.now());
    const [data, me] = await Promise.all([
      api("GET", `/message/sync?since=${since.toISOString()}`),
      api("GET", "/users/me"),
      loadUsers(),
      loadStatuses(),
    ]);
    if (current !== session) return;
    const chats = byId(data.chats);
    setState((s) => {
      const removed = new Set(data.removed);
      const changed = Map.groupBy(data.messages, (m) => m.chatId);
      const messages = {};
      // Without a sync point, or after too long a gap, cached history may have holes
      if (!data.reset && lastSync) {
        for (const [id, entry] of Object.entries(s.messages)) {
          const chat = chats[id];
          if (!chat) continue;
          const merged = merge(entry, changed.get(id) || []);
          messages[id] = {
            ...merged,
            list: merged.list.filter((m) => !removed.has(m._id) && m.createdAt > chat.visibleFrom),
          };
        }
      }
      return {
        me,
        chats,
        messages,
        ready: true,
        selectedId: chats[s.selectedId] ? s.selectedId : null,
      };
    });
    for (const m of data.messages) if (m.clientId) dropConfirmed(m);
    lastSync = data.serverTime;
    socket?.emit("delivered", {});
    const { selectedId } = getState();
    if (selectedId) {
      loadMessages(selectedId);
      onAttention();
    }
    flushAll();
    persist();
  } catch (err) {
    if (current !== session || err.status === 401) return;
    retryTimer = setTimeout(sync, 4000);
  }
};

const dropConfirmed = (m) => {
  if (getState().outbox.some((o) => o.clientId === m.clientId)) dropFromOutbox(m.clientId);
};

/* ================= session ================= */

const connect = (token) => {
  socket = io(SOCKET_URL, {
    path: "/api/socket.io",
    auth: { token, deviceId: DEVICE_ID },
    // Long-polling needs every request to reach the same server instance
    transports: ["websocket"],
    reconnectionDelay: 500,
    reconnectionDelayMax: 5000,
  });
  const on = (event, fn) => socket.on(event, fn);

  on("connect", () => {
    setState({ connected: true });
    sync();
  });
  on("disconnect", () => setState({ connected: false, typing: {} }));
  on("connect_error", (err) => {
    setState({ connected: false });
    if (err.message === "unauthorized") return onSignOut();
    // The server refused the handshake itself; socket.io will not retry that
    if (!socket.active) setTimeout(() => socket?.connect(), 3000);
  });

  on("message:new", onNewMessage);
  on("message:update", applyMessage);
  on("message:removed", ({ chatId, ids }) => removeMessages(chatId, ids));
  on("receipt", onReceipt);
  on("typing", ({ chatId, userId, state }) => setTyping(chatId, userId, state));
  on("chat:upsert", (chat) => {
    putChat(chat);
    persist();
  });
  on("chat:removed", ({ chatId }) => {
    dropChat(chatId);
    persist();
  });
  on("chat:read", ({ chatId, unreadCount }) =>
    setState((s) => {
      const chat = s.chats[chatId];
      return chat && { chats: { ...s.chats, [chatId]: { ...chat, unreadCount, markedUnread: false } } };
    })
  );
  on("user:update", (user) => setState((s) => ({ users: { ...s.users, [user._id]: user } })));
  on("me:update", (me) => setState((s) => ({ me, users: { ...s.users, [me._id]: { ...s.users[me._id], ...me } } })));
  on("status:new", (status) =>
    setState((s) => ({ statuses: [...s.statuses.filter((x) => x._id !== status._id), status] }))
  );
  on("status:deleted", ({ statusId }) =>
    setState((s) => ({ statuses: s.statuses.filter((x) => x._id !== statusId) }))
  );
  const patchStatus = (id, patch) =>
    setState((s) => ({ statuses: s.statuses.map((x) => (x._id === id ? { ...x, ...patch(x) } : x)) }));
  on("status:seen", ({ statusId }) => patchStatus(statusId, () => ({ viewed: true })));
  on("status:viewed", ({ statusId, viewer }) =>
    patchStatus(statusId, (x) => ({ viewers: [...(x.viewers || []), viewer] }))
  );
  attachCalls(socket);
};

export const startEngine = async ({ token, user, signOut }) => {
  const current = ++session;
  userKey = user._id;
  onSignOut = signOut;
  lastSync = null;
  seen.clear();
  setSession({ token, onExpired: signOut });
  resetState();
  setState({ me: { blocked: [], privacy: {}, ...user }, users: { [user._id]: user } });

  // Show the last known state immediately, then let the sync correct it
  try {
    const [cached, outbox] = await Promise.all([
      db.getItem(`${userKey}:state`),
      loadOutbox(`${userKey}:outbox:`),
    ]);
    if (current !== session) return;
    if (cached) {
      lastSync = cached.lastSync;
      setState({ users: cached.users, chats: cached.chats, messages: cached.messages, ready: true });
    }
    setState({ outbox });
  } catch {
    // No IndexedDB (private browsing): start empty
  }
  if (current !== session) return;
  connect(token);
  window.addEventListener("focus", onAttention);
  document.addEventListener("visibilitychange", onAttention);
};

export const stopEngine = () => {
  session++;
  clearTimeout(retryTimer);
  dropCall();
  socket?.disconnect();
  socket = null;
  window.removeEventListener("focus", onAttention);
  document.removeEventListener("visibilitychange", onAttention);
  setSession({ token: null, onExpired: null });
  resetState();
};

// Signing out leaves nothing readable on a shared computer
export const forgetDevice = async () => {
  clearTimeout(saveTimer);
  saveTimer = null;
  userKey = "";
  await db.clear().catch(() => {});
};

export const loadConfig = async () => {
  try {
    setState({ config: await api("GET", "/config") });
  } catch {
    setTimeout(loadConfig, 5000); // server unreachable; the defaults apply meanwhile
  }
};

/* ================= actions: chats ================= */

export const selectChat = (chatId, messageId = null) => {
  setState({ selectedId: chatId, jumpTo: messageId ? { chatId, messageId } : null });
  if (!chatId) return;
  loadMessages(chatId);
  onAttention();
};

export const openChatWith = async (userId) => {
  const { chats, me } = getState();
  const existing = Object.values(chats).find(
    (c) =>
      !c.isGroup &&
      (userId === me._id ? c.participants.length === 1 : c.participants.includes(userId))
  );
  const chat = existing || (await api("POST", "/chats", { userId }));
  if (!existing) putChat(chat);
  selectChat(chat._id);
  return chat;
};

const saveChat = async (request) => {
  const chat = await request;
  putChat(chat);
  return chat;
};

export const createGroup = async ({ name, members, avatar }) => {
  let chat = await saveChat(api("POST", "/chats/group", { name, members }));
  if (avatar) chat = await setGroupAvatar(chat._id, avatar);
  selectChat(chat._id);
};
export const setGroupAvatar = (chatId, blob) => {
  const form = new FormData();
  form.append("avatar", blob, "avatar.jpg");
  return saveChat(api("PUT", `/chats/${chatId}/avatar`, form));
};
export const updateChat = (chatId, changes) => saveChat(api("PATCH", `/chats/${chatId}`, changes));
export const setChatState = (chatId, changes) => saveChat(api("PUT", `/chats/${chatId}/state`, changes));
export const addMembers = (chatId, userIds) => saveChat(api("POST", `/chats/${chatId}/members`, { userIds }));
export const removeMember = (chatId, userId) => api("DELETE", `/chats/${chatId}/members/${userId}`);
export const setAdmin = (chatId, userId, admin) =>
  saveChat(api("PUT", `/chats/${chatId}/admins/${userId}`, { admin }));
export const clearChat = (chatId) => api("POST", `/chats/${chatId}/clear`);
export const deleteChat = (chatId) => api("DELETE", `/chats/${chatId}`);

/* ================= actions: messages ================= */

const loading = new Set();
const fetchPage = async (chatId, query) => {
  if (loading.has(chatId)) return;
  loading.add(chatId);
  const current = session;
  try {
    const { messages, hasMore } = await api("GET", `/message/${chatId}?${query}`);
    if (current !== session) return;
    setState((s) => {
      const existing = s.messages[chatId]?.list || [];
      const map = new Map(messages.map((m) => [m._id, m]));
      for (const m of existing) if (!map.has(m._id) || map.get(m._id).updatedAt <= m.updatedAt) map.set(m._id, m);
      return { messages: { ...s.messages, [chatId]: { list: [...map.values()].sort(order), hasMore } } };
    });
    persist();
  } finally {
    loading.delete(chatId);
  }
};

export const loadMessages = async (chatId) => {
  if (getState().messages[chatId]) return;
  try {
    await fetchPage(chatId, `limit=${PAGE}`);
  } catch (err) {
    if (err.status) toast(err.message, "error");
    // Offline: the sync after reconnecting loads the open chat
  }
};

export const loadOlder = async (chatId) => {
  const entry = getState().messages[chatId];
  if (!entry?.hasMore || !entry.list.length) return;
  await fetchPage(chatId, `limit=${PAGE}&before=${entry.list[0]._id}`);
};

// Makes sure a message is loaded, paging back as far as needed
export const ensureMessage = async (chatId, messageId) => {
  const entry = getState().messages[chatId];
  if (entry?.list.some((m) => m._id === messageId)) return;
  const before = entry?.list.length ? `&before=${entry.list[0]._id}` : "";
  await fetchPage(chatId, `limit=${PAGE}&until=${messageId}${before}`);
};

const previews = new Map(); // clientId -> object URL, so sent media does not flicker
export const localPreview = (item) => {
  if (item.blob && !previews.has(item.clientId)) {
    previews.set(item.clientId, URL.createObjectURL(item.blob));
  }
  return previews.get(item.clientId);
};

export const send = (chatId, { content = "", file = null, type = "text", meta = {}, replyTo = null }) => {
  const { me } = getState();
  const item = {
    _id: null,
    clientId: crypto.randomUUID(),
    chatId,
    sender: me._id,
    type,
    content: content.trim(),
    blob: file,
    file: file && { name: file.name, mime: file.type, size: file.size, ...meta },
    replyTo: replyTo && {
      messageId: replyTo._id,
      sender: replyTo.sender,
      type: replyTo.type,
      content: replyTo.content,
      file: replyTo.file,
    },
    reactions: [],
    createdAt: new Date().toISOString(),
    status: "pending",
  };
  item._id = item.clientId;
  db.setItem(outboxKey(item.clientId), item).catch(() => {});
  setState((s) => ({ outbox: [...s.outbox, item] }));
  flush(chatId);
};

const patchOutbox = (clientId, patch) =>
  setState((s) => ({ outbox: s.outbox.map((m) => (m.clientId === clientId ? { ...m, ...patch } : m)) }));

const aborts = new Map();
const resumes = new Map(); // clientId -> how far an interrupted upload got
const deliver = (item) => {
  const replyTo = item.replyTo?.messageId;
  if (!item.blob) {
    return api("POST", `/message/${item.chatId}`, { content: item.content, clientId: item.clientId, replyTo });
  }
  const { name, voice, waveform, width, height, duration } = item.file;
  const fields = {
    type: item.type, content: item.content, clientId: item.clientId, name, replyTo, width, height, duration,
    voice: voice && "true",
    waveform: waveform && JSON.stringify(waveform),
  };
  const abort = new AbortController();
  aborts.set(item.clientId, abort);
  let shown = 0;
  if (!resumes.has(item.clientId)) resumes.set(item.clientId, {});
  return upload(`/message/${item.chatId}/file`, item.blob, fields, {
    signal: abort.signal,
    resume: resumes.get(item.clientId),
    onProgress: (value) => {
      if (value < 1 && value - shown < 0.02) return;
      shown = value;
      setState((s) => ({ progress: { ...s.progress, [item.clientId]: value } }));
    },
  }).finally(() => aborts.delete(item.clientId));
};

// Sends a chat's queue strictly in order. Anything interrupted by a lost
// connection stays queued, on disk, and goes out after reconnecting.
const flushing = new Set();
const flush = async (chatId) => {
  if (flushing.has(chatId)) return;
  flushing.add(chatId);
  const current = session;
  try {
    for (;;) {
      const item = getState().outbox.find((m) => m.chatId === chatId && m.status === "pending");
      if (!item || current !== session) return;
      try {
        const saved = await deliver(item);
        if (current !== session) return;
        applyMessage(saved);
        dropFromOutbox(item.clientId);
      } catch (err) {
        if (current !== session || err.status === -1) continue;
        const temporary = !err.status || err.status >= 500 || [401, 408, 429].includes(err.status);
        if (temporary) {
          setTimeout(() => current === session && flush(chatId), 5000);
          return;
        }
        patchOutbox(item.clientId, { status: "failed" });
        toast(err.message, "error");
      }
    }
  } finally {
    flushing.delete(chatId);
  }
};
const flushAll = () => new Set(getState().outbox.map((m) => m.chatId)).forEach(flush);

export const retrySend = (item) => {
  patchOutbox(item.clientId, { status: "pending" });
  flush(item.chatId);
};
export const cancelSend = (item) => {
  dropFromOutbox(item.clientId);
  aborts.get(item.clientId)?.abort();
};

const messagePath = (m) => `/message/${m.chatId}/${m._id}`;
const change = async (request) => applyMessage(await request);
export const editMessage = (m, content) => change(api("PATCH", messagePath(m), { content }));
export const react = (m, emoji) => change(api("PUT", `${messagePath(m)}/reaction`, { emoji }));
export const star = (m, starred) => change(api("PUT", `${messagePath(m)}/star`, { starred }));
export const deleteForEveryone = (m) => change(api("DELETE", messagePath(m)));
export const deleteForMe = async (m) => {
  await api("DELETE", `${messagePath(m)}?scope=me`);
  removeMessages(m.chatId, [m._id]);
};
export const forward = (messageIds, chatIds) => api("POST", "/message/forward", { messageIds, chatIds });

let typingSent = { key: "", at: 0 };
export const sendTyping = (chatId, state) => {
  const key = `${chatId}:${state}`;
  if (state ? key === typingSent.key && Date.now() - typingSent.at < TYPING_EVERY_MS : !typingSent.at) return;
  typingSent = state ? { key, at: Date.now() } : { key: "", at: 0 };
  socket?.volatile.emit("typing", { chatId, state });
};

/* ================= actions: people and status ================= */

const saveMe = async (request) => {
  const me = await request;
  setState((s) => ({ me, users: { ...s.users, [me._id]: { ...s.users[me._id], ...me } } }));
};
export const updateProfile = (fields) => saveMe(api("PUT", "/users/profile", fields));
export const updatePrivacy = (fields) => saveMe(api("PUT", "/users/privacy", fields));
export const setBlocked = (userId, blocked) => saveMe(api("PUT", `/users/${userId}/block`, { blocked }));
export const removeAvatar = () => saveMe(api("DELETE", "/users/avatar"));
export const setAvatar = (blob) => {
  const form = new FormData();
  form.append("avatar", blob, "avatar.jpg");
  return saveMe(api("PUT", "/users/avatar", form));
};

export const postTextStatus = (content, background) => api("POST", "/status", { content, background });
export const postMediaStatus = (file, content, onProgress) =>
  upload("/status", file, { content, name: file.name }, { onProgress });
export const viewStatus = (status) => {
  if (status.viewed) return;
  api("PUT", `/status/${status._id}/view`).catch(() => {});
};
export const replyToStatus = (status, content) => api("POST", `/status/${status._id}/reply`, { content });
export const deleteStatus = (status) => api("DELETE", `/status/${status._id}`);

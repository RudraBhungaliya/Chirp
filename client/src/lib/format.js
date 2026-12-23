const DAY = 86_400_000;

export const time = (value) =>
  new Date(value).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

const daysAgo = (value) => {
  const start = (d) => new Date(d).setHours(0, 0, 0, 0);
  return Math.round((start(Date.now()) - start(value)) / DAY);
};

export const dayLabel = (value) => {
  const days = daysAgo(value);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  const date = new Date(value);
  if (days < 7) return date.toLocaleDateString([], { weekday: "long" });
  return date.toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" });
};

export const listTime = (value) => {
  const days = daysAgo(value);
  if (days <= 0) return time(value);
  if (days === 1) return "Yesterday";
  const date = new Date(value);
  return days < 7 ? date.toLocaleDateString([], { weekday: "long" }) : date.toLocaleDateString();
};

export const dateTime = (value) => `${dayLabel(value)} at ${time(value)}`;

export const lastSeen = (user) => {
  if (!user) return "";
  if (user.isActive) return "online";
  if (!user.lastSeen) return "";
  const days = daysAgo(user.lastSeen);
  const day = days <= 0 ? "today" : days === 1 ? "yesterday" : new Date(user.lastSeen).toLocaleDateString();
  return `last seen ${day} at ${time(user.lastSeen)}`;
};

export const duration = (seconds) => {
  const s = Math.max(0, Math.round(seconds || 0));
  const pad = (n) => String(n).padStart(2, "0");
  const h = Math.floor(s / 3600);
  return h ? `${h}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
};

export const fileSize = (bytes = 0) => {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < 2) [value, unit] = [value / 1024, unit + 1];
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
};

export const DISAPPEARING = [
  { value: 0, label: "Off" },
  { value: 86400, label: "24 hours" },
  { value: 604800, label: "7 days" },
  { value: 7776000, label: "90 days" },
];

const callText = ({ kind, outcome, duration: seconds }, mine) => {
  const noun = kind === "video" ? "video call" : "voice call";
  if (outcome === "completed") return `${kind === "video" ? "Video" : "Voice"} call, ${duration(seconds)}`;
  if (mine) return { declined: `Declined ${noun}`, busy: `Busy, ${noun}` }[outcome] || `Unanswered ${noun}`;
  return `Missed ${noun}`;
};

const systemText = (m, nameOf) => {
  const { kind, targets = [], value } = m.system;
  const who = nameOf(m.sender);
  const whom = targets.map((id) => nameOf(id, true)).join(", ");
  const be = who === "You" ? "are" : "is";
  switch (kind) {
    case "created": return `${who} created the group “${value}”`;
    case "added": return `${who} added ${whom}`;
    case "removed": return `${who} removed ${whom}`;
    case "left": return `${who} left`;
    case "promoted": return `${who} made ${whom} an admin`;
    case "demoted": return `${who} removed ${whom} as an admin`;
    case "renamed": return `${who} changed the group name to “${value}”`;
    case "description": return `${who} changed the group description`;
    case "avatar": return `${who} changed the group photo`;
    case "onlyAdminsSend":
      return value === "true" ? `${who} allowed only admins to send messages` : `${who} allowed everyone to send messages`;
    case "onlyAdminsEdit":
      return value === "true" ? `${who} allowed only admins to edit the group` : `${who} allowed everyone to edit the group`;
    case "disappearing": {
      const option = DISAPPEARING.find((d) => String(d.value) === value);
      return Number(value) ? `${who} set messages to disappear after ${option?.label}` : `${who} turned off disappearing messages`;
    }
    default: return `${who} ${be} here`;
  }
};

const MEDIA_LABEL = { image: "📷 Photo", video: "🎥 Video", document: "📄 Document", audio: "🎵 Audio" };

// One-line description of any message, for the chat list, quotes and notifications
export const preview = (m, { nameOf, meId }) => {
  if (!m) return "";
  if (m.deleted) return m.sender === meId ? "You deleted this message" : "This message was deleted";
  if (m.system) return systemText(m, nameOf);
  if (m.call) return `📞 ${callText(m.call, m.sender === meId)}`;
  if (m.type === "text") return m.content;
  if (m.file?.voice) return `🎤 ${duration(m.file.duration)}`;
  const label = MEDIA_LABEL[m.type] || "Message";
  if (m.content) return `${label.split(" ")[0]} ${m.content}`;
  return m.type === "document" && m.file?.name ? `📄 ${m.file.name}` : label;
};

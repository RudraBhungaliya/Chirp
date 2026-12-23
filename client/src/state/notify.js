import { mediaUrl } from "../lib/api";
import { getPrefs } from "./preferences";

let ctx = null;
const audio = () => {
  ctx ||= new (window.AudioContext || window.webkitAudioContext)();
  ctx.resume?.().catch(() => {});
  return ctx;
};

const tone = (from, to, at, length, volume) => {
  const c = audio();
  const osc = c.createOscillator();
  const gain = c.createGain();
  const t = c.currentTime + at;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + length);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(volume, t + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(gain).connect(c.destination);
  osc.start(t);
  osc.stop(t + length);
};

export const playIncoming = () => {
  if (!getPrefs().sounds) return;
  tone(880, 1320, 0, 0.14, 0.08);
  tone(1320, 1760, 0.12, 0.16, 0.06);
};

let ringTimer = null;
export const startRinging = (outgoing) => {
  stopRinging();
  const ring = () => {
    if (outgoing) return tone(425, 426, 0, 1, 0.04);
    [0, 0.2, 0.4, 0.6].forEach((at) => tone(1000, 1300, at, 0.16, 0.1));
  };
  ring();
  ringTimer = setInterval(ring, outgoing ? 3500 : 2200);
};
export const stopRinging = () => {
  clearInterval(ringTimer);
  ringTimer = null;
};

export const askNotificationPermission = async () => {
  if (!("Notification" in window)) return "unsupported";
  return Notification.permission === "default" ? Notification.requestPermission() : Notification.permission;
};

export const showNotification = ({ title, body, icon, tag, onClick }) => {
  if (!getPrefs().notifications || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;
  try {
    const n = new Notification(title, {
      body,
      tag,
      icon: mediaUrl(icon) || "/default-avatar.jpeg",
      silent: true,
    });
    n.onclick = () => {
      window.focus();
      onClick?.();
      n.close();
    };
  } catch {
    // Some mobile browsers only allow notifications from a service worker
  }
};

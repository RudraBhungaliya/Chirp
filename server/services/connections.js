import Connection from "../models/Connection.js";
import { INSTANCE } from "../realtime/bus.js";

const LIFETIME_MS = 75_000;
export const RENEW_MS = 25_000;

const expiry = () => new Date(Date.now() + LIFETIME_MS);
const live = () => ({ expiresAt: { $gt: new Date() } });

// Returns true when this is the user's only connection
export const addConnection = async (id, user, device) => {
  await Connection.updateOne(
    { _id: id },
    { $set: { user, device, instance: INSTANCE, expiresAt: expiry() } },
    { upsert: true }
  );
  return !(await Connection.exists({ user, _id: { $ne: id }, ...live() }));
};

// Returns true when the user has no connections left
export const removeConnection = async (id, user) => {
  await Connection.deleteOne({ _id: id });
  return !(await isOnline(user));
};

export const renewConnections = (ids) =>
  ids.length && Connection.updateMany({ _id: { $in: ids } }, { $set: { expiresAt: expiry() } });

// Connections of an instance that stopped without saying goodbye. Returns the
// users who went offline with it.
export const reapConnections = async () => {
  const dead = await Connection.find({ expiresAt: { $lte: new Date() } }).limit(500).lean();
  if (!dead.length) return [];
  await Connection.deleteMany({ _id: { $in: dead.map((c) => c._id) } });
  const online = await getOnline();
  return [...new Set(dead.map((c) => String(c.user)))].filter((id) => !online.has(id));
};

export const isOnline = async (user) => Boolean(await Connection.exists({ user, ...live() }));

export const isDeviceOnline = async (user, device) =>
  Boolean(await Connection.exists({ user, device, ...live() }));

export const getOnline = async () => new Set((await Connection.distinct("user", live())).map(String));

export const dropInstance = () => Connection.deleteMany({ instance: INSTANCE });

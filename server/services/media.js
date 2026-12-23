import crypto from "crypto";
import mongoose from "mongoose";
import env from "../config/env.js";
import Message from "../models/Message.js";
import Status from "../models/Status.js";
import { isId, oid } from "../utils/http.js";

const PREFIX = "/api/message/file/";

export const bucket = () =>
  new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: "uploads" });

export const fileUrl = (id) => `${PREFIX}${id}`;

const signature = (id) =>
  crypto.createHmac("sha256", env.jwtSecret).update(`file:${id}`).digest("base64url").slice(0, 32);

export const verifySignature = (id, sig) => {
  const expected = Buffer.from(signature(id));
  const actual = Buffer.from(typeof sig === "string" ? sig : "");
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
};

// <img> and <video> cannot send an Authorization header, so links handed to a
// chat member carry a signature. Without it the file cannot be fetched.
export const signUrl = (url) => {
  if (typeof url !== "string" || !url.startsWith(PREFIX)) return url || "";
  const id = url.slice(PREFIX.length).split("?")[0];
  return isId(id) ? `${PREFIX}${id}?sig=${signature(id)}` : url;
};

export const signFile = (file) => (file?.url ? { ...file, url: signUrl(file.url) } : null);

// Deletes the stored bytes unless a forwarded copy or a status still uses them
export const releaseFile = async (url) => {
  if (!url?.startsWith(PREFIX)) return;
  const [message, status] = await Promise.all([
    Message.exists({ "file.url": url }),
    Status.exists({ "file.url": url }),
  ]);
  if (message || status) return;
  try {
    await bucket().delete(oid(url.slice(PREFIX.length)));
  } catch (err) {
    if (!/not found/i.test(err.message)) console.warn("[Media] delete failed:", err.message);
  }
};

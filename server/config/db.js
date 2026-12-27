import crypto from "crypto";
import { attachDatabasePool } from "@vercel/functions";
import mongoose from "mongoose";
import { background } from "../utils/background.js";

const serverless = Boolean(process.env.VERCEL);

const options = {
  // Every serverless instance has its own pool, and Atlas caps the total
  maxPoolSize: serverless ? 10 : 20,
  minPoolSize: serverless ? 0 : 2,
  maxIdleTimeMS: serverless ? 30000 : 0,
  socketTimeoutMS: 45000,
  serverSelectionTimeoutMS: 5000,
  heartbeatFrequencyMS: 10000,
  autoIndex: false, // built explicitly below, after obsolete ones are gone
};

const RETRY_MS = 5000;
let ready = false;
let closing = false;
let announceReady;
const readyOnce = new Promise((resolve) => (announceReady = resolve));

// Indexes from earlier versions whose behaviour was harmful:
// - chatId_1_clientId_1 rejected a second message without a clientId in the same chat
// - file.expiresAt_1 deleted every message containing a video after 24 hours
const OBSOLETE_MESSAGE_INDEXES = ["chatId_1_clientId_1", "file.expiresAt_1"];
const NAMESPACE_NOT_FOUND = 26;
const INDEX_NOT_FOUND = 27;

const indexVersion = () =>
  crypto
    .createHash("sha1")
    .update(JSON.stringify(Object.values(mongoose.models).map((m) => [m.modelName, m.schema.indexes()])))
    .digest("hex");

// Skipped when this exact set of indexes was already built, to start faster
const prepareIndexes = async () => {
  const meta = mongoose.connection.collection("meta");
  const version = indexVersion();
  if ((await meta.findOne({ _id: "indexes" }))?.version === version) return;
  let complete = true;

  for (const name of OBSOLETE_MESSAGE_INDEXES) {
    try {
      await mongoose.connection.collection("messages").dropIndex(name);
      console.log(`[MongoDB] Dropped obsolete index ${name}`);
    } catch (err) {
      if (![NAMESPACE_NOT_FOUND, INDEX_NOT_FOUND].includes(err.code)) {
        complete = false;
        console.warn(`[MongoDB] Could not drop index ${name}: ${err.message}`);
      }
    }
  }
  for (const model of Object.values(mongoose.models)) {
    try {
      await model.createIndexes();
    } catch (err) {
      complete = false;
      console.warn(`[MongoDB] Index build failed for ${model.modelName}: ${err.message}`);
    }
  }
  const { connection } = mongoose;
  await connection
    .collection("uploads.chunks")
    .createIndex({ files_id: 1, n: 1 }, { unique: true });
  await connection.collection("events").createIndex({ at: 1 }, { expireAfterSeconds: 300 });
  if (complete) await meta.updateOne({ _id: "indexes" }, { $set: { version } }, { upsert: true });
};

// Resolves once connected; keeps retrying so a slow or late database never
// leaves the server permanently stuck. Never logs the URI: it holds a password.
export const connectDB = async () => {
  const uri = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/chirp";
  while (!closing) {
    try {
      const { connection } = await mongoose.connect(uri, options);
      if (serverless) {
        attachDatabasePool(connection.getClient());
        background(prepareIndexes(), "Indexes");
      } else {
        await prepareIndexes();
      }
      ready = true;
      announceReady();
      console.log(`[MongoDB] Connected to ${connection.host} (${connection.name})`);
      return;
    } catch (err) {
      console.warn(`[MongoDB] Connection failed: ${err.message}. Retrying in ${RETRY_MS / 1000}s`);
      await mongoose.disconnect().catch(() => {});
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
    }
  }
};

mongoose.connection.on("disconnected", () => {
  if (ready && !closing) console.warn("[MongoDB] Connection lost, reconnecting...");
});
mongoose.connection.on("error", (err) => console.error("[MongoDB]", err.message));

export const isDbConnected = () => ready && mongoose.connection.readyState === 1;

// Lets the first requests wait for the connection instead of failing
export const whenDbReady = async (timeoutMs = 8000) => {
  if (!ready) {
    let timer;
    const timeout = new Promise((resolve) => (timer = setTimeout(resolve, timeoutMs)));
    await Promise.race([readyOnce, timeout]);
    clearTimeout(timer);
  }
  return ready;
};

export const disconnectDB = async () => {
  closing = true;
  await mongoose.disconnect();
};

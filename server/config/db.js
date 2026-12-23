import mongoose from "mongoose";

const options = {
  maxPoolSize: 20,
  minPoolSize: 2,
  socketTimeoutMS: 45000,
  serverSelectionTimeoutMS: 5000,
  heartbeatFrequencyMS: 10000,
  autoIndex: false, // built explicitly below, after obsolete ones are gone
};

const RETRY_MS = 5000;
let ready = false;
let closing = false;

// Indexes from earlier versions whose behaviour was harmful:
// - chatId_1_clientId_1 rejected a second message without a clientId in the same chat
// - file.expiresAt_1 deleted every message containing a video after 24 hours
const OBSOLETE_MESSAGE_INDEXES = ["chatId_1_clientId_1", "file.expiresAt_1"];
const NAMESPACE_NOT_FOUND = 26;
const INDEX_NOT_FOUND = 27;

const prepareIndexes = async () => {
  for (const name of OBSOLETE_MESSAGE_INDEXES) {
    try {
      await mongoose.connection.collection("messages").dropIndex(name);
      console.log(`[MongoDB] Dropped obsolete index ${name}`);
    } catch (err) {
      if (![NAMESPACE_NOT_FOUND, INDEX_NOT_FOUND].includes(err.code)) {
        console.warn(`[MongoDB] Could not drop index ${name}: ${err.message}`);
      }
    }
  }
  for (const model of Object.values(mongoose.models)) {
    try {
      await model.createIndexes();
    } catch (err) {
      console.warn(`[MongoDB] Index build failed for ${model.modelName}: ${err.message}`);
    }
  }
};

// Resolves once connected; keeps retrying so a slow or late database never
// leaves the server permanently stuck. Never logs the URI: it holds a password.
export const connectDB = async () => {
  const uri = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/chirp";
  while (!closing) {
    try {
      const { connection } = await mongoose.connect(uri, options);
      await prepareIndexes();
      ready = true;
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

export const disconnectDB = async () => {
  closing = true;
  await mongoose.disconnect();
};

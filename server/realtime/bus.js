import crypto from "crypto";
import mongoose from "mongoose";
import { delay } from "../utils/background.js";

// Carries events between server instances through a MongoDB change stream, so
// that people connected to different instances still reach each other. Only
// used when several instances can run at once; needs a replica set (Atlas is one).
export const INSTANCE = crypto.randomUUID();

const collection = () => mongoose.connection.collection("events");

/* ---------- sending: one batch at a time, which preserves order ---------- */

let queue = [];
let flushing = null;

const flush = async () => {
  try {
    while (queue.length) {
      const batch = queue;
      queue = [];
      await collection().insertMany(batch);
    }
  } finally {
    flushing = null;
  }
};

export const publish = (rooms, event, payload, except) => {
  const data = JSON.stringify(payload);
  queue.push({ origin: INSTANCE, rooms, event, data, except, at: new Date() });
  flushing ||= flush();
  return flushing;
};

/* ---------- receiving ---------- */

let subscription = null;

const follow = async (startAtOperationTime, onEvent, onGap) => {
  let from = startAtOperationTime;
  for (;;) {
    const stream = collection().watch(
      [{ $match: { operationType: "insert", "fullDocument.origin": { $ne: INSTANCE } } }],
      from ? { startAtOperationTime: from } : {}
    );
    try {
      for (;;) {
        const { fullDocument: e } = await stream.next();
        onEvent(e.rooms, e.event, JSON.parse(e.data), e.except);
      }
    } catch (err) {
      await stream.close().catch(() => {});
      if (mongoose.connection.readyState === 0) {
        subscription = null;
        return;
      }
      // The driver resumes by itself after a hiccup, so events were lost here
      console.error("Event stream restarted:", err.message);
      from = undefined;
      await delay(1000);
      onGap();
    }
  }
};

// Resolves once no later event can be missed
export const subscribe = (onEvent, onGap) => {
  subscription ||= mongoose.connection.db
    .command({ ping: 1 })
    .then(({ operationTime }) => {
      follow(operationTime, onEvent, onGap);
    })
    .catch((err) => {
      subscription = null;
      throw err;
    });
  return subscription;
};

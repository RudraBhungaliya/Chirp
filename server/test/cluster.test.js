// Two separate server processes sharing one database, as on a serverless host
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import { after, before, test } from "node:test";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { io as connect } from "socket.io-client";
import { client } from "./helpers.js";

const local = ["/opt/homebrew/bin/mongod", "/usr/local/bin/mongod", "/usr/bin/mongod"].find((p) =>
  fs.existsSync(p)
);
const PORTS = [5871, 5872];
const urls = PORTS.map((p) => `http://127.0.0.1:${p}`);
const MB = 1024 * 1024;

let mongo;
const processes = [];
const sockets = [];
let ana, ben, chat;

const launch = async (port) => {
  const child = spawn(process.execPath, ["server.js"], {
    cwd: new URL("..", import.meta.url),
    stdio: ["ignore", "ignore", "inherit"],
    env: {
      ...process.env,
      PORT: port,
      NODE_ENV: "test",
      CLUSTER: "true",
      MONGO_URI: mongo.getUri("chirp_cluster"),
      JWT_SECRET: "test-secret",
      ENABLE_DEV_LOGIN: "true",
      MAX_FILE_SIZE_MB: "12",
      SWEEP_INTERVAL_MS: "1000",
    },
  });
  processes.push(child);
  for (let i = 0; i < 100; i++) {
    const res = await fetch(`http://127.0.0.1:${port}/api/health`).catch(() => null);
    if (res?.ok) return child;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Server on ${port} did not start`);
};

const next = (socket, event, match = () => true, ms = 4000) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`No ${event} received`)), ms);
    const listener = (payload) => {
      if (!match(payload)) return;
      clearTimeout(timer);
      socket.off(event, listener);
      resolve(payload);
    };
    socket.on(event, listener);
  });

const open = async (url, token, deviceId) => {
  const socket = connect(url, { path: "/api/socket.io", auth: { token, deviceId }, transports: ["websocket"], forceNew: true });
  sockets.push(socket);
  await next(socket, "connect");
  return socket;
};
const ask = (socket, event, payload) => socket.timeout(3000).emitWithAck(event, payload);

const login = async (name, url) => {
  const { body } = await client(url)("POST", "/api/auth/dev-login", { name });
  const deviceId = `device-${name}`;
  return {
    id: body.user._id,
    token: body.token,
    deviceId,
    api: client(url, body.token),
    socket: await open(url, body.token, deviceId),
  };
};

before(async () => {
  mongo = await MongoMemoryReplSet.create({
    replSet: { count: 1 },
    ...(local && { binary: { systemBinary: local } }),
  });
  await launch(PORTS[0]);
  await launch(PORTS[1]);
  ana = await login("Ana", urls[0]);
  ben = await login("Ben", urls[1]);
  chat = (await ana.api("POST", "/api/chats", { userId: ben.id })).body;
});
after(async () => {
  sockets.forEach((s) => s.disconnect());
  processes.forEach((p) => p.kill("SIGKILL"));
  await mongo?.stop();
});

test("messages, receipts and presence cross instances, in order and once", async () => {
  const got = [];
  ben.socket.on("message:new", (m) => got.push(m.content));
  const last = next(ben.socket, "message:new", (m) => m.content === "19");
  for (let i = 0; i < 20; i++) {
    await ana.api("POST", `/api/message/${chat._id}`, { content: String(i) });
  }
  await last;
  assert.deepEqual(got, Array.from({ length: 20 }, (_, i) => String(i)));

  const read = next(ana.socket, "receipt", (r) => r.kind === "read");
  await ask(ben.socket, "read", { chatId: chat._id });
  assert.equal((await read).userId, ben.id);

  const seen = (await ana.api("GET", "/api/users")).body.find((u) => u._id === ben.id);
  assert.equal(seen.isActive, true);
});

test("a call connects across instances and survives a dropped socket", async () => {
  const ringing = next(ben.socket, "call:incoming");
  const { callId } = await ask(ana.socket, "call:start", { chatId: chat._id, kind: "audio" });
  assert.equal((await ringing).callId, callId);
  const accepted = next(ana.socket, "call:accepted");
  assert.equal((await ask(ben.socket, "call:accept", { callId })).ok, true);
  await accepted;

  // Ana's connection reaches its time limit and she lands on the other instance
  ana.socket.disconnect();
  ana.socket = await open(urls[1], ana.token, ana.deviceId);
  assert.deepEqual(await ask(ana.socket, "call:check", { callId }), { ok: true, answered: true });
  const signal = next(ana.socket, "call:signal");
  await ask(ben.socket, "call:signal", { callId, data: { sdp: "x" } });
  assert.deepEqual((await signal).data, { sdp: "x" });

  const logged = next(ben.socket, "message:new", (m) => m.type === "call");
  await ask(ana.socket, "call:end", { callId });
  assert.equal((await logged).call.outcome, "completed");
  assert.equal((await ask(ana.socket, "call:check", { callId })).ok, false);
});

test("large files arrive in parts through different instances", async () => {
  const bytes = Buffer.alloc(9.5 * MB, (Math.PI * 1e9).toString(36));
  bytes.writeUInt32BE(0xdeadbeef, 5 * MB);
  const begun = await ana.api("POST", "/api/upload", { name: "großes.bin", mime: "video/mp4", size: bytes.length });
  assert.equal(begun.status, 201);
  const { uploadId, partSize } = begun.body;
  const put = (who, url, index, data) =>
    fetch(`${url}/api/upload/${uploadId}/${index}`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${who.token}`, "Content-Type": "application/octet-stream" },
      body: data,
    }).then((r) => r.status);
  const part = (i) => bytes.subarray(i * partSize, (i + 1) * partSize);
  const path = `/api/message/${chat._id}/file`;
  const message = { uploadId, type: "video", name: "großes.bin", clientId: "big-1" };

  assert.equal(await put(ben, urls[1], 0, part(0)), 404, "only the owner may add parts");
  assert.equal(await put(ana, urls[0], 0, part(0).subarray(1)), 400);
  assert.equal(await put(ana, urls[0], 9, part(0)), 400);
  assert.deepEqual(await Promise.all([put(ana, urls[0], 2, part(2)), put(ana, urls[1], 0, part(0))]), [200, 200]);
  assert.equal((await ana.api("POST", path, message)).status, 409, "a part is still missing");
  assert.equal(await put(ana, urls[1], 1, part(1)), 200);
  assert.equal(await put(ana, urls[0], 1, part(1)), 200, "repeating a part is harmless");

  const sent = await ana.api("POST", path, message);
  assert.equal(sent.status, 201);
  assert.equal(sent.body.file.size, bytes.length);
  const again = await ana.api("POST", path, message);
  assert.equal(again.body._id, sent.body._id);

  const file = await fetch(urls[1] + sent.body.file.url);
  assert.ok(Buffer.from(await file.arrayBuffer()).equals(bytes));
  const range = await fetch(urls[1] + sent.body.file.url, { headers: { Range: `bytes=${5 * MB}-${5 * MB + 3}` } });
  assert.equal(Buffer.from(await range.arrayBuffer()).toString("hex"), "deadbeef");

  const huge = await ana.api("POST", "/api/upload", { name: "x", mime: "video/mp4", size: 13 * MB });
  assert.equal(huge.status, 413);
});

test("people on an instance that dies go offline", async () => {
  const { MongoClient } = (await import("mongoose")).default.mongo;
  const db = await MongoClient.connect(mongo.getUri("chirp_cluster"));
  const online = next(ben.socket, "user:update", (u) => u.displayName === "Cy" && u.isActive);
  const cy = await login("Cy", urls[0]);
  await online;
  processes[0].kill("SIGKILL");
  cy.socket.disconnect();
  const { modifiedCount } = await db
    .db()
    .collection("connections")
    .updateMany({ device: cy.deviceId }, { $set: { expiresAt: new Date(0) } });
  await db.close();
  assert.equal(modifiedCount, 1, "the dead instance could not clean up");
  // The surviving instance notices on its next sweep
  const update = await next(ben.socket, "user:update", (u) => u._id === cy.id && !u.isActive);
  assert.ok(update.lastSeen);
});

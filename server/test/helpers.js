import fs from "fs";
import http from "http";
import { MongoMemoryServer } from "mongodb-memory-server";

const local = ["/opt/homebrew/bin/mongod", "/usr/local/bin/mongod", "/usr/bin/mongod"].find((p) =>
  fs.existsSync(p)
);

// Set before anything loads .env, so tests can never reach a real database
export const startServer = async () => {
  const mongo = await MongoMemoryServer.create(local ? { binary: { systemBinary: local } } : {});
  Object.assign(process.env, {
    NODE_ENV: "test",
    MONGO_URI: mongo.getUri("chirp_test"),
    JWT_SECRET: "test-secret",
    ENABLE_DEV_LOGIN: "true",
    MAX_FILE_SIZE_MB: "5",
  });
  const { connectDB, disconnectDB } = await import("../config/db.js");
  const { createApp } = await import("../app.js");
  const { createGateway } = await import("../realtime/gateway.js");
  await connectDB();
  const server = http.createServer(createApp());
  const io = createGateway(server);
  await new Promise((resolve) => server.listen(0, resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    stop: async () => {
      await io.close();
      await disconnectDB();
      await mongo.stop();
    },
  };
};

export const client = (url, token) => async (method, path, body) => {
  const isForm = body instanceof FormData;
  const res = await fetch(url + path, {
    method,
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(body && !isForm && { "Content-Type": "application/json" }),
    },
    body: isForm ? body : body && JSON.stringify(body),
  });
  const type = res.headers.get("content-type") || "";
  return { status: res.status, body: type.includes("json") ? await res.json() : await res.text(), headers: res.headers };
};

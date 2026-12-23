import http from "http";
import { connectDB, disconnectDB } from "./config/db.js";
import env from "./config/env.js";
import { createApp } from "./app.js";
import { createGateway } from "./realtime/gateway.js";
import { startSweeper } from "./services/sweeper.js";

const server = http.createServer(createApp());
// Node aborts requests after 5 minutes by default, which cuts off large uploads
server.requestTimeout = 0;
const io = createGateway(server);

server.on("error", (err) => {
  console.error(`[Chirp] Could not start: ${err.message}`);
  process.exit(1);
});
server.listen(env.port, () => console.log(`[Chirp] Listening on port ${env.port}`));

await connectDB();
const stopSweeper = startSweeper();

let stopping = false;
const shutdown = async (signal) => {
  if (stopping) return;
  stopping = true;
  console.log(`[Chirp] ${signal}: shutting down`);
  setTimeout(() => process.exit(1), 10000).unref();
  stopSweeper();
  await io.close();
  await disconnectDB();
  process.exit(0);
};
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

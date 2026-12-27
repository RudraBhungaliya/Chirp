import http from "http";
import { connectDB, disconnectDB } from "./config/db.js";
import { createApp } from "./app.js";
import { createGateway } from "./realtime/gateway.js";
import { dropInstance } from "./services/connections.js";
import { startSweeper } from "./services/sweeper.js";

// Everything except listening on a port, which is up to the host: server.js
// does it for a normal process, and Vercel does it for api/index.js.
export const server = http.createServer(createApp());
// Node aborts requests after 5 minutes by default, which cuts off large uploads
server.requestTimeout = 0;
const io = createGateway(server);

let stopSweeper = () => {};
connectDB().then(() => {
  stopSweeper = startSweeper();
});

export const stop = async () => {
  stopSweeper();
  await io.close();
  await dropInstance().catch(() => {});
  await disconnectDB();
};

import env from "./config/env.js";
import { server, stop } from "./bootstrap.js";

server.on("error", (err) => {
  console.error(`[Chirp] Could not start: ${err.message}`);
  process.exit(1);
});
server.listen(env.port, () => console.log(`[Chirp] Listening on port ${env.port}`));

let stopping = false;
const shutdown = async (signal) => {
  if (stopping) return;
  stopping = true;
  console.log(`[Chirp] ${signal}: shutting down`);
  setTimeout(() => process.exit(1), 10000).unref();
  await stop();
  process.exit(0);
};
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

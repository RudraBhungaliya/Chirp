// The whole server (REST API and Socket.IO) as one Vercel Function
import { server } from "../server/bootstrap.js";

// `vercel dev` recognises a server by its listen() call, deployments by the export
if (!["production", "preview"].includes(process.env.VERCEL_ENV)) server.listen();

export default server;

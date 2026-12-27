import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import compression from "compression";
import cors from "cors";
import express from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { isDbConnected, whenDbReady } from "./config/db.js";
import env, { corsOrigin } from "./config/env.js";
import authRoute from "./routes/authRoute.js";
import chatRoute from "./routes/chatRoute.js";
import messageRoute from "./routes/messageRoute.js";
import statusRoute from "./routes/statusRoute.js";
import uploadRoute from "./routes/uploadRoute.js";
import userRoute from "./routes/userRoute.js";
import { errorHandler } from "./utils/http.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(here, "../client/dist");

const limiter = (limit, minutes, options = {}) =>
  rateLimit({
    windowMs: minutes * 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    message: { msg: "Too many requests, please slow down" },
    ...options,
  });

const contentSecurityPolicy = {
  directives: {
    defaultSrc: ["'self'"],
    scriptSrc: ["'self'", "https://accounts.google.com/gsi/client"],
    styleSrc: ["'self'", "'unsafe-inline'", "https://accounts.google.com/gsi/style"],
    imgSrc: ["'self'", "data:", "blob:", "https:"],
    mediaSrc: ["'self'", "blob:", "https:"],
    connectSrc: ["'self'", "ws:", "wss:", "https://accounts.google.com/gsi/"],
    frameSrc: ["https://accounts.google.com/gsi/"],
    objectSrc: ["'none'"],
    frameAncestors: ["'none'"],
    upgradeInsecureRequests: null,
  },
};

export const createApp = () => {
  const app = express();
  if (env.isProduction || process.env.VERCEL) app.set("trust proxy", 1);

  app.use(
    helmet({
      contentSecurityPolicy,
      crossOriginResourcePolicy: { policy: "cross-origin" },
      // The Google sign-in popup reports back to this window
      crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
    })
  );
  app.use(compression());
  app.use(cors({ origin: corsOrigin, credentials: true }));

  app.get("/api/health", async (req, res) => {
    await whenDbReady();
    const db = isDbConnected();
    res.status(db ? 200 : 503).json({ status: db ? "ok" : "starting", dbConnected: db });
  });
  app.get("/api/config", (req, res) => {
    res.json({
      devLogin: env.devLogin,
      maxFileSize: env.maxFileSize,
      iceServers: env.iceServers,
    });
  });

  // Media is exempt: opening one busy chat can load dozens of files at once
  app.use(
    "/api",
    limiter(1200, 1, { skip: (req) => req.path.startsWith("/message/file/") })
  );
  app.use("/api/auth", limiter(60, 15));
  app.use(express.json({ limit: "1mb" }));

  app.use("/api", async (req, res, next) => {
    if (await whenDbReady()) return next();
    res.status(503).json({ msg: "The server is starting, please try again" });
  });
  app.use("/api/auth", authRoute);
  app.use("/api/chats", chatRoute);
  app.use("/api/message", messageRoute);
  app.use("/api/status", statusRoute);
  app.use("/api/upload", uploadRoute);
  app.use("/api/users", userRoute);
  app.use("/api", (req, res) => res.status(404).json({ msg: "Not found" }));

  if (fs.existsSync(clientDist)) {
    app.use(
      express.static(clientDist, {
        setHeaders: (res, file) => {
          if (file.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          }
        },
      })
    );
    app.use((req, res, next) => {
      if (req.method !== "GET") return next();
      res.sendFile(path.join(clientDist, "index.html"));
    });
  }

  app.use(errorHandler);
  return app;
};

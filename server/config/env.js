import "dotenv/config";

const isProduction = process.env.NODE_ENV === "production";

if (isProduction && !process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET must be set in production");
}

const list = (value) =>
  (value || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

const iceServers = [{ urls: "stun:stun.l.google.com:19302" }];
if (process.env.TURN_URL) {
  iceServers.push({
    urls: list(process.env.TURN_URL),
    username: process.env.TURN_USERNAME || "",
    credential: process.env.TURN_CREDENTIAL || "",
  });
}

const origins = list(process.env.ALLOWED_ORIGINS);

const env = {
  isProduction,
  // Several instances may run at once, so events must travel through the database
  cluster: Boolean(process.env.VERCEL) || process.env.CLUSTER === "true",
  port: parseInt(process.env.PORT, 10) || 5001,
  jwtSecret: process.env.JWT_SECRET || "chirp_jwt_secret_dev_key",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  googleClientId: process.env.GOOGLE_CLIENT_ID || "",
  // Password-less test accounts. Opt-in, and never available in production.
  devLogin: !isProduction && process.env.ENABLE_DEV_LOGIN === "true",
  maxFileSize: (parseInt(process.env.MAX_FILE_SIZE_MB, 10) || 2048) * 1024 * 1024,
  allowedOrigins: origins.length
    ? origins
    : [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://localhost:5001",
      ],
  iceServers,
};

export const corsOrigin = (origin, callback) => {
  if (
    !origin ||
    !isProduction ||
    env.allowedOrigins.includes("*") ||
    env.allowedOrigins.includes(origin)
  ) {
    return callback(null, true);
  }
  return callback(null, false);
};

export default env;

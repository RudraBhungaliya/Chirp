import jwt from "jsonwebtoken";
import env from "../config/env.js";

export const signToken = (userId) =>
  jwt.sign({ userId: String(userId) }, env.jwtSecret, { expiresIn: env.jwtExpiresIn });

export const verifyToken = (token) => String(jwt.verify(token, env.jwtSecret).userId);

export default function auth(req, res, next) {
  const [scheme, token] = (req.headers.authorization || "").split(" ");
  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ msg: "Please sign in" });
  }
  try {
    req.userId = verifyToken(token);
  } catch {
    return res.status(401).json({ msg: "Your session has expired" });
  }
  next();
}

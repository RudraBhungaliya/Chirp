import crypto from "crypto";
import { OAuth2Client } from "google-auth-library";
import env from "../config/env.js";
import { signToken } from "../middleware/auth.js";
import User from "../models/User.js";
import { broadcastUser, privateUser } from "../services/users.js";
import { HttpError, text } from "../utils/http.js";

const google = new OAuth2Client(env.googleClientId);

const uniqueUserName = (email) => {
  const base = email.split("@")[0].toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20);
  return `${base || "user"}_${crypto.randomBytes(3).toString("hex")}`;
};

const signUp = async (fields) => {
  const user = await User.create({
    ...fields,
    userName: uniqueUserName(fields.email),
    isProfileComplete: true,
  });
  await broadcastUser(user.toObject());
  return user;
};

const respond = (res, user) =>
  res.json({ token: signToken(user._id), user: privateUser(user.toObject()) });

export const googleAuth = async (req, res) => {
  if (!env.googleClientId) {
    throw new HttpError(400, "Google sign-in is not configured on the server");
  }
  let payload;
  try {
    const ticket = await google.verifyIdToken({
      idToken: String(req.body?.credential || ""),
      audience: env.googleClientId,
    });
    payload = ticket.getPayload();
  } catch (err) {
    console.warn("Google sign-in rejected:", err.message);
    throw new HttpError(401, "Google sign-in failed");
  }

  const { sub, email, name, picture } = payload;
  const user =
    (await User.findOne({ googleId: sub })) ||
    (await signUp({
      googleId: sub,
      email,
      displayName: (name || email.split("@")[0]).slice(0, 50),
      avatar: picture || "",
    }));
  respond(res, user);
};

// Password-less accounts for local testing. Requires ENABLE_DEV_LOGIN=true, and
// only ever reaches accounts it created itself, never a real Google account.
export const devLogin = async (req, res) => {
  if (!env.devLogin) throw new HttpError(404, "Not found");
  const name = text(req.body?.name, 50, "Name");
  if (!name) throw new HttpError(400, "Name is required");
  const key = Buffer.from(name.toLowerCase()).toString("hex");
  const googleId = `dev_${key}`;
  const user =
    (await User.findOne({ googleId })) ||
    (await signUp({ googleId, email: `${key}@dev.chirp.invalid`, displayName: name }));
  respond(res, user);
};

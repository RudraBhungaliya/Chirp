import User from "../models/User.js";
import { getOnline } from "../services/connections.js";
import { releaseFile } from "../services/media.js";
import { broadcastUser, privateUser, publicUser } from "../services/users.js";
import { escapeRegex, HttpError, requireId, text } from "../utils/http.js";

const PUBLIC_FIELDS =
  "userName displayName avatar bio lastSeen createdAt blocked privacy";

const save = async (userId, update) => {
  const user = await User.findByIdAndUpdate(userId, update, {
    returnDocument: "after",
    runValidators: true,
  }).lean();
  if (!user) throw new HttpError(404, "User not found");
  await broadcastUser(user);
  return user;
};

export const getMe = async (req, res) => {
  const user = await User.findById(req.userId).lean();
  if (!user) throw new HttpError(401, "This account no longer exists");
  res.json(privateUser(user));
};

export const updateProfile = async (req, res) => {
  const userName = text(req.body?.userName, 30, "Username").toLowerCase();
  const displayName = text(req.body?.displayName, 50, "Name");
  if (!displayName) throw new HttpError(400, "Name is required");
  if (!/^[a-z0-9._]{3,30}$/.test(userName)) {
    throw new HttpError(
      400,
      "Usernames are 3 to 30 characters: letters, numbers, dots and underscores"
    );
  }
  try {
    const user = await save(req.userId, {
      $set: {
        userName,
        displayName,
        bio: text(req.body.bio, 160, "About"),
        isProfileComplete: true,
      },
    });
    res.json(privateUser(user));
  } catch (err) {
    if (err.code === 11000) throw new HttpError(400, "Username is already taken");
    throw err;
  }
};

export const updateAvatar = async (req, res) => {
  if (!req.file) throw new HttpError(400, "Choose a PNG, JPEG, WebP or GIF image");
  const previous = await User.findById(req.userId).select("avatar").lean();
  const user = await save(req.userId, { $set: { avatar: req.file.url } });
  await releaseFile(previous?.avatar);
  res.json(privateUser(user));
};

export const removeAvatar = async (req, res) => {
  const previous = await User.findById(req.userId).select("avatar").lean();
  const user = await save(req.userId, { $set: { avatar: "" } });
  await releaseFile(previous?.avatar);
  res.json(privateUser(user));
};

export const updatePrivacy = async (req, res) => {
  const { lastSeen, readReceipts } = req.body || {};
  const changes = {};
  if (["everyone", "nobody"].includes(lastSeen)) changes["privacy.lastSeen"] = lastSeen;
  if (typeof readReceipts === "boolean") changes["privacy.readReceipts"] = readReceipts;
  if (!Object.keys(changes).length) throw new HttpError(400, "Nothing to update");
  res.json(privateUser(await save(req.userId, { $set: changes })));
};

export const setBlocked = async (req, res) => {
  const target = requireId(req.params.userId, "user ID");
  if (target === req.userId) throw new HttpError(400, "You cannot block yourself");
  const user = await save(
    req.userId,
    req.body?.blocked ? { $addToSet: { blocked: target } } : { $pull: { blocked: target } }
  );
  res.json(privateUser(user));
};

export const searchUsers = async (req, res) => {
  const q = text(req.query.q, 100, "Search");
  if (!q) return res.json([]);
  const pattern = { $regex: escapeRegex(q), $options: "i" };
  const [users, online] = await Promise.all([
    User.find({
      _id: { $ne: req.userId },
      $or: [{ userName: pattern }, { displayName: pattern }],
    })
      .select(PUBLIC_FIELDS)
      .limit(20)
      .lean(),
    getOnline(),
  ]);
  res.json(users.map((u) => publicUser(u, req.userId, online)));
};

export const getAllUsers = async (req, res) => {
  const [users, online] = await Promise.all([
    User.find({}).select(PUBLIC_FIELDS).sort({ displayName: 1 }).lean(),
    getOnline(),
  ]);
  res.json(users.map((u) => publicUser(u, req.userId, online)));
};

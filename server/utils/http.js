import mongoose from "mongoose";

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const isId = (value) =>
  typeof value === "string" && /^[a-f\d]{24}$/i.test(value);

export const requireId = (value, label = "ID") => {
  if (!isId(value)) throw new HttpError(400, `Invalid ${label}`);
  return value;
};

export const idList = (value, label = "IDs") => {
  if (!Array.isArray(value) || !value.length) {
    throw new HttpError(400, `${label} are required`);
  }
  return [...new Set(value.map((v) => requireId(v, label)))];
};

export const oid = (value) => new mongoose.Types.ObjectId(String(value));

export const text = (value, max, label = "Text") => {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") throw new HttpError(400, `${label} must be text`);
  const trimmed = value.trim();
  if (trimmed.length > max) {
    throw new HttpError(400, `${label} must be at most ${max} characters`);
  }
  return trimmed;
};

export const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// eslint-disable-next-line no-unused-vars
export const errorHandler = (err, req, res, next) => {
  if (res.headersSent) return res.destroy();
  if (err.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ msg: "File is too large" });
  }
  if (err.name === "ValidationError" || err.name === "CastError") {
    return res.status(400).json({ msg: err.message });
  }
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(`${req.method} ${req.path}:`, err);
  res.status(status).json({ msg: status >= 500 ? "Something went wrong" : err.message });
};

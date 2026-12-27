import mongoose from "mongoose";
import env from "../config/env.js";
import Upload from "../models/Upload.js";
import { HttpError, requireId, text } from "../utils/http.js";
import { bucket, fileUrl } from "./media.js";

// Large files arrive in parts, each in its own request: hosts cap the size of
// one request, and a lost connection then costs one part instead of everything.
// Parts are written directly as GridFS chunks, so finishing copies nothing.
const CHUNK = 1024 * 1024;
const CHUNKS_PER_PART = 4;
export const PART_SIZE = CHUNK * CHUNKS_PER_PART;
const ABANDONED_MS = 24 * 60 * 60 * 1000;

const chunks = () => mongoose.connection.collection("uploads.chunks");
const files = () => mongoose.connection.collection("uploads.files");

const requireUpload = async (id, userId) => {
  const upload = await Upload.findOne({ _id: requireId(id, "upload ID"), user: userId }).lean();
  if (!upload) throw new HttpError(404, "This upload has expired");
  return upload;
};

export const beginUpload = async (userId, { name, mime, size } = {}) => {
  if (!Number.isInteger(size) || size <= 0) throw new HttpError(400, "Invalid file size");
  if (size > env.maxFileSize) throw new HttpError(413, "File is too large");
  const upload = await Upload.create({
    user: userId,
    name: text(name, 255, "File name") || "file",
    mime: text(mime, 255, "File type") || "application/octet-stream",
    size,
  });
  return { uploadId: upload._id, partSize: PART_SIZE };
};

// Sending the same part twice is harmless
export const storePart = async (id, userId, index, data) => {
  const upload = await requireUpload(id, userId);
  const offset = index * PART_SIZE;
  if (!Number.isInteger(index) || index < 0 || offset >= upload.size) {
    throw new HttpError(400, "Invalid part");
  }
  const expected = Math.min(PART_SIZE, upload.size - offset);
  if (!Buffer.isBuffer(data) || data.length !== expected) {
    throw new HttpError(400, "Incomplete part");
  }
  const writes = [];
  for (let at = 0; at < data.length; at += CHUNK) {
    const n = index * CHUNKS_PER_PART + at / CHUNK;
    writes.push({
      updateOne: {
        filter: { files_id: upload._id, n },
        update: { $set: { data: new mongoose.mongo.Binary(data.subarray(at, at + CHUNK)) } },
        upsert: true,
      },
    });
  }
  await chunks().bulkWrite(writes, { ordered: false });
};

const describe = (file) => ({
  id: String(file._id),
  url: fileUrl(file._id),
  size: file.length,
  mimetype: file.metadata.mime,
  originalname: file.filename,
});

// Turns the parts into a stored file. Asking again returns the same file.
export const finishUpload = async (id, userId) => {
  const done = await files().findOne({
    _id: new mongoose.Types.ObjectId(requireId(id, "upload ID")),
    "metadata.uploadedBy": String(userId),
  });
  if (done) return describe(done);

  const upload = await requireUpload(id, userId);
  const stored = await chunks().countDocuments({ files_id: upload._id });
  if (stored !== Math.ceil(upload.size / CHUNK)) throw new HttpError(409, "Upload is incomplete");
  const file = {
    _id: upload._id,
    length: upload.size,
    chunkSize: CHUNK,
    uploadDate: new Date(),
    filename: upload.name,
    contentType: upload.mime,
    metadata: { mime: upload.mime, uploadedBy: String(userId) },
  };
  await files().updateOne({ _id: file._id }, { $setOnInsert: file }, { upsert: true });
  await Upload.deleteOne({ _id: upload._id });
  return describe(file);
};

export const discardStaleUploads = async () => {
  const stale = await Upload.find({ createdAt: { $lt: new Date(Date.now() - ABANDONED_MS) } })
    .limit(100)
    .lean();
  for (const { _id } of stale) {
    if (!(await bucket().find({ _id }).hasNext())) await chunks().deleteMany({ files_id: _id });
    await Upload.deleteOne({ _id });
  }
};

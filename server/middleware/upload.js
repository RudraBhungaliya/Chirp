import multer from "multer";
import env from "../config/env.js";
import { bucket, fileUrl } from "../services/media.js";
import { oid } from "../utils/http.js";

// Streams straight into GridFS, so file size is not bounded by server memory
const gridFsStorage = {
  _handleFile(req, file, cb) {
    const mime = file.mimetype || "application/octet-stream";
    const upload = bucket().openUploadStream(file.originalname || "file", {
      contentType: mime, // read by databases written before metadata.mime existed
      metadata: { mime, uploadedBy: req.userId },
    });
    let settled = false;
    const finish = (err, info) => {
      if (settled) return;
      settled = true;
      cb(err, info);
    };
    file.stream.on("error", (err) => {
      upload.abort().catch(() => {});
      finish(err);
    });
    upload.on("error", finish);
    upload.on("finish", () =>
      finish(null, { id: String(upload.id), url: fileUrl(upload.id), size: upload.length })
    );
    file.stream.pipe(upload);
  },
  _removeFile(req, file, cb) {
    if (!file.id) return cb(null);
    bucket()
      .delete(oid(file.id))
      .then(() => cb(null), () => cb(null));
  },
};

export const upload = multer({
  storage: gridFsStorage,
  limits: { fileSize: env.maxFileSize, files: 1, fieldSize: 1024 * 1024 },
});

export const uploadAvatar = multer({
  storage: gridFsStorage,
  limits: { fileSize: Math.min(env.maxFileSize, 10 * 1024 * 1024), files: 1 },
  fileFilter: (req, file, cb) => cb(null, /^image\/(jpeg|png|webp|gif)$/.test(file.mimetype)),
});

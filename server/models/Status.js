import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;

export const STATUS_TTL_MS = 24 * 60 * 60 * 1000;

const statusSchema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: "User", required: true },
    type: { type: String, enum: ["text", "image", "video"], default: "text" },
    content: { type: String, default: "", trim: true, maxlength: 700 },
    background: { type: String, default: "#075E54" },
    file: {
      type: new mongoose.Schema(
        { name: String, mime: String, url: String, size: Number, duration: Number },
        { _id: false }
      ),
      default: null,
    },
    viewers: [{ _id: false, user: ObjectId, at: Date }],
    expiresAt: {
      type: Date,
      default: () => new Date(Date.now() + STATUS_TTL_MS),
      index: true,
    },
  },
  { timestamps: true }
);

statusSchema.index({ user: 1, createdAt: 1 });

export default mongoose.model("Status", statusSchema);

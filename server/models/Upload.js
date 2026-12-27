import mongoose from "mongoose";

// A file still being sent in parts. Its id becomes the id of the stored file.
const uploadSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, required: true },
  name: String,
  mime: String,
  size: { type: Number, required: true },
  createdAt: { type: Date, default: Date.now },
});

uploadSchema.index({ createdAt: 1 });

export default mongoose.model("Upload", uploadSchema);

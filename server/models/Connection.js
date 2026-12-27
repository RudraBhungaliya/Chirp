import mongoose from "mongoose";

// One document per open socket, so that every server instance knows who is
// online. Instances renew theirs; whatever a crashed one leaves behind expires.
const connectionSchema = new mongoose.Schema({
  _id: String, // socket id
  user: { type: mongoose.Schema.Types.ObjectId, required: true },
  device: { type: String, required: true },
  instance: { type: String, required: true },
  expiresAt: { type: Date, required: true },
});

connectionSchema.index({ user: 1, device: 1 });
connectionSchema.index({ instance: 1 });
connectionSchema.index({ expiresAt: 1 });

export default mongoose.model("Connection", connectionSchema);

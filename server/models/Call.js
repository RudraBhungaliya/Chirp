import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;

// A call that is ringing or in progress. Finished ones live on as messages.
const callSchema = new mongoose.Schema({
  _id: String,
  chatId: { type: ObjectId, required: true },
  kind: { type: String, enum: ["audio", "video"], required: true },
  from: { type: ObjectId, required: true },
  to: { type: ObjectId, required: true },
  fromDevice: { type: String, required: true },
  toDevice: String,
  silent: { type: Boolean, default: false },
  ringUntil: { type: Date, required: true },
  answeredAt: { type: Date, default: null },
  orphanedAt: { type: Date, default: null },
});

callSchema.index({ from: 1 });
callSchema.index({ to: 1 });

export default mongoose.model("Call", callSchema);

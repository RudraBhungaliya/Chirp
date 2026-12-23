import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;

const fileFields = {
  name: String,
  mime: String,
  url: String,
  size: Number,
  width: Number,
  height: Number,
  duration: Number,
  voice: Boolean,
  waveform: { type: [Number], default: undefined },
};

const messageSchema = new mongoose.Schema(
  {
    chatId: { type: ObjectId, ref: "Chat", required: true },
    sender: { type: ObjectId, ref: "User", required: true },

    type: {
      type: String,
      enum: ["text", "image", "video", "audio", "document", "system", "call"],
      default: "text",
    },
    content: { type: String, default: "", trim: true, maxlength: 65536 },
    file: { type: new mongoose.Schema(fileFields, { _id: false }), default: null },

    // Client-generated id: matches optimistic UI and makes retries idempotent
    clientId: String,

    // Snapshot of the quoted message (or status), so quotes survive deletion
    replyTo: {
      type: new mongoose.Schema(
        {
          messageId: ObjectId,
          statusId: ObjectId,
          sender: ObjectId,
          type: { type: String },
          content: String,
          file: new mongoose.Schema(fileFields, { _id: false }),
        },
        { _id: false }
      ),
      default: null,
    },
    forwarded: { type: Boolean, default: false },
    editedAt: Date,
    expiresAt: Date,

    reactions: [
      {
        _id: false,
        user: { type: ObjectId, ref: "User" },
        emoji: String,
      },
    ],
    starredBy: [ObjectId],

    // Delivery bookkeeping. The two "pending" arrays shrink as receipts arrive.
    recipients: [ObjectId],
    undeliveredTo: [ObjectId],
    unreadBy: [ObjectId],
    deliveredAt: { type: Map, of: Date },
    readAt: { type: Map, of: Date },

    // Written by versions before per-recipient receipts; only read for old messages
    status: String,

    deleted: { type: Boolean, default: false },
    deletedFor: [ObjectId],

    system: {
      type: new mongoose.Schema(
        { kind: String, targets: [ObjectId], value: String },
        { _id: false }
      ),
      default: undefined,
    },
    call: {
      type: new mongoose.Schema(
        { kind: String, outcome: String, duration: Number },
        { _id: false }
      ),
      default: undefined,
    },
  },
  { timestamps: true }
);

messageSchema.index({ chatId: 1, createdAt: -1, _id: -1 });
messageSchema.index({ chatId: 1, updatedAt: 1 });
messageSchema.index(
  { chatId: 1, clientId: 1 },
  {
    name: "chat_client_id",
    unique: true,
    partialFilterExpression: { clientId: { $type: "string" } },
  }
);
messageSchema.index({ unreadBy: 1, chatId: 1 });
messageSchema.index({ undeliveredTo: 1 });
messageSchema.index({ starredBy: 1, createdAt: -1 });
messageSchema.index({ expiresAt: 1 }, { sparse: true });
messageSchema.index({ "file.url": 1 }, { sparse: true });

export default mongoose.model("Message", messageSchema);

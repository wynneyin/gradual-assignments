import mongoose, { Schema, model, Types } from 'mongoose';

export interface IMessage {
  _id: Types.ObjectId;
  conversation: Types.ObjectId;
  author: Types.ObjectId;
  content: string;
  replyTo: Types.ObjectId | null;
  mentions: Types.ObjectId[];
  deletedAt: Date | null;
  createdAt: Date;
}

const messageSchema = new Schema<IMessage>(
  {
    conversation: {
      type: Schema.Types.ObjectId,
      ref: 'Conversation',
      required: true,
    },
    author: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    content: { type: String, required: true, maxlength: 4000 },
    replyTo: { type: Schema.Types.ObjectId, ref: 'Message', default: null },
    mentions: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    deletedAt: { type: Date, default: null },
    createdAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);

messageSchema.index({ conversation: 1, createdAt: -1 });

export const Message =
  (mongoose.models.Message as mongoose.Model<IMessage>) ??
  model<IMessage>('Message', messageSchema);

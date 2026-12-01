import mongoose, { Schema, model, Types } from 'mongoose';

export type ConversationKind = 'channel' | 'dm';

export interface IConversation {
  _id: Types.ObjectId;
  kind: ConversationKind;
  name: string;
  members: Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

const conversationSchema = new Schema<IConversation>(
  {
    kind: { type: String, enum: ['channel', 'dm'], required: true },
    name: { type: String, default: '' },
    members: [{ type: Schema.Types.ObjectId, ref: 'User', required: true }],
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now },
  },
  { versionKey: false },
);

conversationSchema.index({ members: 1, updatedAt: -1 });

export const Conversation =
  (mongoose.models.Conversation as mongoose.Model<IConversation>) ??
  model<IConversation>('Conversation', conversationSchema);

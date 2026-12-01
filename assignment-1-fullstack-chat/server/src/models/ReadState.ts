import mongoose, { Schema, model, Types } from 'mongoose';

export interface IReadState {
  _id: Types.ObjectId;
  user: Types.ObjectId;
  conversation: Types.ObjectId;
  lastReadAt: Date;
}

const readStateSchema = new Schema<IReadState>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    conversation: {
      type: Schema.Types.ObjectId,
      ref: 'Conversation',
      required: true,
    },
    lastReadAt: { type: Date, default: () => new Date(0) },
  },
  { versionKey: false },
);

readStateSchema.index({ user: 1, conversation: 1 }, { unique: true });

export const ReadState =
  (mongoose.models.ReadState as mongoose.Model<IReadState>) ??
  model<IReadState>('ReadState', readStateSchema);

import mongoose, { Schema, model, Types } from 'mongoose';

export interface IUser {
  _id: Types.ObjectId;
  name: string;
  username: string;
  title: string;
  avatarColor: string;
}

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true },
    username: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    title: { type: String, default: 'Community member' },
    avatarColor: { type: String, default: '#60A5FA' },
  },
  { versionKey: false },
);

export const User =
  (mongoose.models.User as mongoose.Model<IUser>) ??
  model<IUser>('User', userSchema);

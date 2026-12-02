import mongoose from 'mongoose';

const fileMetaSchema = new mongoose.Schema(
  {
    originalName: { type: String, required: true },
    filename: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    url: { type: String, required: true },
  },
  { _id: false }
);

const resourceSchema = new mongoose.Schema(
  {
    room: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Room',
      required: true,
    },
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    type: {
      type: String,
      enum: ['note', 'link', 'file'],
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 160,
    },
    body: {
      type: String,
      trim: true,
      maxlength: 10000,
      default: '',
    },
    url: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },
    fileMeta: {
      type: fileMetaSchema,
      default: undefined,
    },
    tags: {
      type: [
        {
          type: String,
          lowercase: true,
          trim: true,
          maxlength: 32,
        },
      ],
      validate: {
        validator: (arr) => arr.length <= 10,
        message: 'A resource can have at most 10 tags',
      },
      default: [],
    },
    voteCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

resourceSchema.index({ title: 'text', body: 'text', tags: 'text' });
resourceSchema.index({ room: 1, createdAt: -1 });
resourceSchema.index({ room: 1, tags: 1 });

export const Resource = mongoose.model('Resource', resourceSchema);

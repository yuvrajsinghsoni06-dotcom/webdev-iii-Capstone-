import mongoose from 'mongoose';

export const DEFAULT_DURATIONS_MS = {
  focus: 25 * 60 * 1000,
  shortBreak: 5 * 60 * 1000,
  longBreak: 15 * 60 * 1000,
};

const timerStateSchema = new mongoose.Schema(
  {
    room: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Room',
      required: true,
      unique: true,
    },
    phase: {
      type: String,
      enum: ['focus', 'shortBreak', 'longBreak'],
      default: 'focus',
      required: true,
    },
    status: {
      type: String,
      enum: ['idle', 'running', 'paused'],
      default: 'idle',
      required: true,
    },
    startedAtServer: {
      type: Date,
      default: null,
    },
    durationMs: {
      type: Number,
      default: DEFAULT_DURATIONS_MS.focus,
      required: true,
      min: 0,
    },
    remainingMsAtPause: {
      type: Number,
      default: DEFAULT_DURATIONS_MS.focus,
      required: true,
      min: 0,
    },
    cycleCount: {
      type: Number,
      default: 0,
      required: true,
      min: 0,
    },
    startedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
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

export const TimerState = mongoose.model('TimerState', timerStateSchema);

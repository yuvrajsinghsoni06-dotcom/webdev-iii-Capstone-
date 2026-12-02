import { Message } from '../models/Message.js';
import { Room } from '../models/Room.js';
import { chatSendSchema, chatTypingSchema } from '../validators/message.validator.js';

const CHAT_WINDOW_MS = 10_000;
const CHAT_MAX_MESSAGES = 15;

export function registerChatHandlers(io, socket) {
  const user = socket.data.user;
  const recentTimestamps = [];

  function isRateLimited() {
    const now = Date.now();
    while (recentTimestamps.length > 0 && now - recentTimestamps[0] > CHAT_WINDOW_MS) {
      recentTimestamps.shift();
    }
    if (recentTimestamps.length >= CHAT_MAX_MESSAGES) {
      return true;
    }
    recentTimestamps.push(now);
    return false;
  }

  socket.on('chat:send', async (payload, ack) => {
    const respond = typeof ack === 'function' ? ack : () => {};
    try {
      const parsed = chatSendSchema.safeParse(payload);
      if (!parsed.success) {
        return respond({
          ok: false,
          error: { code: 'VALIDATION_ERROR', message: 'Invalid chat message payload' },
        });
      }

      const { roomId, content } = parsed.data;

      if (!socket.rooms.has(roomId)) {
        return respond({
          ok: false,
          error: { code: 'FORBIDDEN', message: 'Join the room before sending messages' },
        });
      }

      const isMember = await Room.exists({ _id: roomId, 'members.user': user._id });
      if (!isMember) {
        return respond({
          ok: false,
          error: { code: 'FORBIDDEN', message: 'You are not a member of this room' },
        });
      }

      if (isRateLimited()) {
        return respond({
          ok: false,
          error: { code: 'RATE_LIMITED', message: 'Sending messages too fast' },
        });
      }

      const message = await Message.create({
        room: roomId,
        sender: user._id,
        content,
      });

      await message.populate('sender', 'name avatarUrl');
      const serialized = message.toJSON();

      io.to(roomId).emit('chat:message', { message: serialized });
      return respond({ ok: true, message: serialized });
    } catch {
      return respond({
        ok: false,
        error: { code: 'INTERNAL_ERROR', message: 'Failed to send message' },
      });
    }
  });

  socket.on('chat:typing', (payload) => {
    const parsed = chatTypingSchema.safeParse(payload);
    if (!parsed.success) return;

    const { roomId, isTyping } = parsed.data;
    if (!socket.rooms.has(roomId)) return;

    socket.to(roomId).emit('chat:typing', {
      roomId,
      userId: user._id,
      name: user.name,
      isTyping,
    });
  });
}

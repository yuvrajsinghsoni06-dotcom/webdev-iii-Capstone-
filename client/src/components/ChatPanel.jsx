import { useEffect, useRef, useState } from 'react';
import { api, getApiErrorMessage } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useSocket } from '../context/SocketContext.jsx';

export default function ChatPanel({ roomId }) {
  const { user } = useAuth();
  const { socket } = useSocket();

  const [messages, setMessages] = useState([]);
  const [nextCursor, setNextCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState('');
  const [typingUsers, setTypingUsers] = useState({});

  const bottomRef = useRef(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api
      .get(`/rooms/${roomId}/messages`, { params: { limit: 30 } })
      .then((res) => {
        if (!active) return;
        setMessages(res.data.messages || []);
        setNextCursor(res.data.nextCursor);
        setHasMore(Boolean(res.data.hasMore));
      })
      .catch((err) => {
        if (active) setError(getApiErrorMessage(err, 'Failed to load chat history'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [roomId]);

  useEffect(() => {
    if (!socket) return undefined;

    function onMessage({ message }) {
      if (String(message.room) !== String(roomId)) return;
      setMessages((prev) => [...prev, message]);
    }

    function onTyping({ roomId: evtRoom, userId, name, isTyping }) {
      if (String(evtRoom) !== String(roomId) || String(userId) === String(user?._id)) return;
      setTypingUsers((prev) => {
        const next = { ...prev };
        if (isTyping) next[userId] = name;
        else delete next[userId];
        return next;
      });
    }

    socket.on('chat:message', onMessage);
    socket.on('chat:typing', onTyping);
    return () => {
      socket.off('chat:message', onMessage);
      socket.off('chat:typing', onTyping);
    };
  }, [socket, roomId, user?._id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  async function loadOlder() {
    if (!nextCursor) return;
    try {
      const res = await api.get(`/rooms/${roomId}/messages`, {
        params: { before: nextCursor, limit: 30 },
      });
      setMessages((prev) => [...(res.data.messages || []), ...prev]);
      setNextCursor(res.data.nextCursor);
      setHasMore(Boolean(res.data.hasMore));
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load older messages'));
    }
  }

  function handleSend(e) {
    e.preventDefault();
    const content = draft.trim();
    if (!content || !socket) return;
    setDraft('');
    socket.emit('chat:typing', { roomId, isTyping: false });
    socket.emit('chat:send', { roomId, content }, (ack) => {
      if (ack && !ack.ok) {
        setError(ack.error?.message || 'Failed to send message');
      }
    });
  }

  function handleInputChange(e) {
    setDraft(e.target.value);
    if (socket) {
      socket.emit('chat:typing', { roomId, isTyping: e.target.value.trim().length > 0 });
    }
  }

  const typingNames = Object.values(typingUsers);

  return (
    <section
      aria-label="Room Chat"
      className="flex h-96 flex-col rounded-xl border border-slate-200 bg-white shadow-sm"
    >
      <div className="border-b border-slate-200 px-4 py-2.5">
        <h2 className="text-sm font-semibold text-slate-900">Room Chat</h2>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto p-3 text-sm">
        {hasMore && (
          <button
            type="button"
            onClick={loadOlder}
            className="w-full rounded border border-slate-200 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            Load older messages
          </button>
        )}

        {loading ? (
          <p className="text-xs text-slate-500">Loading messages...</p>
        ) : error ? (
          <p role="alert" className="text-xs text-red-600">
            {error}
          </p>
        ) : messages.length === 0 ? (
          <p className="text-xs text-slate-500">No messages yet. Say hello!</p>
        ) : (
          messages.map((msg) => {
            const isOwn = String(msg.sender?._id || msg.sender) === String(user?._id);
            return (
              <div key={msg._id} className={`flex flex-col ${isOwn ? 'items-end' : 'items-start'}`}>
                <span className="text-[11px] font-medium text-slate-500">
                  {msg.sender?.name || 'User'}
                </span>
                <div
                  className={`mt-0.5 max-w-[85%] rounded-lg px-3 py-1.5 text-sm ${
                    isOwn ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-900'
                  }`}
                >
                  {msg.content}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {typingNames.length > 0 && (
        <p className="px-3 pb-1 text-[11px] italic text-slate-500">
          {typingNames.join(', ')} {typingNames.length === 1 ? 'is' : 'are'} typing...
        </p>
      )}

      <form onSubmit={handleSend} className="flex gap-2 border-t border-slate-200 p-2.5">
        <label htmlFor="chat-input" className="sr-only">
          Chat message
        </label>
        <input
          id="chat-input"
          type="text"
          value={draft}
          onChange={handleInputChange}
          placeholder="Message the room..."
          maxLength={2000}
          className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!draft.trim() || !socket}
          className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          Send
        </button>
      </form>
    </section>
  );
}

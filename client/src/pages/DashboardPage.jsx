import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getApiErrorMessage } from '../api/client.js';
import { useCreateRoomMutation, useJoinRoomMutation, useRoomsQuery } from '../api/queries.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useDebounce } from '../hooks/useDebounce.js';

export default function DashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState('mine');
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebounce(searchInput, 300);

  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [allowMemberTimerControl, setAllowMemberTimerControl] = useState(false);
  const [formError, setFormError] = useState('');

  const [joinTargetId, setJoinTargetId] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [joinError, setJoinError] = useState('');

  const roomsQuery = useRoomsQuery({ q: debouncedSearch, mine: tab === 'mine' });
  const createRoom = useCreateRoomMutation();
  const joinRoom = useJoinRoomMutation();

  async function handleCreateRoom(e) {
    e.preventDefault();
    setFormError('');
    try {
      const room = await createRoom.mutateAsync({
        name: name.trim(),
        subject: subject.trim(),
        description: description.trim(),
        isPrivate,
        allowMemberTimerControl,
      });
      setShowCreate(false);
      setName('');
      setSubject('');
      setDescription('');
      navigate(`/rooms/${room._id}`);
    } catch (err) {
      setFormError(getApiErrorMessage(err, 'Failed to create room'));
    }
  }

  async function handleJoinRoom(roomId, code) {
    setJoinError('');
    try {
      await joinRoom.mutateAsync({ roomId, inviteCode: code });
      navigate(`/rooms/${roomId}`);
    } catch (err) {
      setJoinError(getApiErrorMessage(err, 'Could not join room'));
    }
  }

  const rooms = roomsQuery.data?.rooms || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Study Rooms</h1>
          <p className="text-sm text-slate-600">
            Jump back into your rooms or discover public study groups.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          {showCreate ? 'Close' : '+ Create Room'}
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreateRoom}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
        >
          <h2 className="text-lg font-semibold text-slate-900">New Study Room</h2>
          {formError && (
            <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-700">
              {formError}
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="room-name" className="block text-sm font-medium text-slate-700">
                Room name
              </label>
              <input
                id="room-name"
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Linear Algebra"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="room-subject" className="block text-sm font-medium text-slate-700">
                Subject
              </label>
              <input
                id="room-subject"
                type="text"
                required
                minLength={2}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g., Mathematics"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label htmlFor="room-desc" className="block text-sm font-medium text-slate-700">
              Description
            </label>
            <textarea
              id="room-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What will this group focus on?"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div className="flex flex-wrap gap-6 text-sm">
            <label className="inline-flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={isPrivate}
                onChange={(e) => setIsPrivate(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              Private room (requires invite code)
            </label>
            <label className="inline-flex items-center gap-2 text-slate-700">
              <input
                type="checkbox"
                checked={allowMemberTimerControl}
                onChange={(e) => setAllowMemberTimerControl(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              Allow any member to control Pomodoro timer
            </label>
          </div>
          <button
            type="submit"
            disabled={createRoom.isPending}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            {createRoom.isPending ? 'Creating...' : 'Create Room'}
          </button>
        </form>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-2" role="tablist" aria-label="Room filter">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'mine'}
            onClick={() => setTab('mine')}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
              tab === 'mine'
                ? 'bg-indigo-600 text-white'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            My Rooms
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'discover'}
            onClick={() => setTab('discover')}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
              tab === 'discover'
                ? 'bg-indigo-600 text-white'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            Discover
          </button>
        </div>

        <div className="w-full sm:w-72">
          <label htmlFor="room-search" className="sr-only">
            Search rooms
          </label>
          <input
            id="room-search"
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search by room name or subject..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Join private room by ID + Invite code */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (joinTargetId.trim()) {
              handleJoinRoom(joinTargetId.trim(), inviteCode.trim());
            }
          }}
          className="flex flex-col gap-2 sm:flex-row sm:items-center"
        >
          <span className="text-sm font-medium text-slate-700">Join private room:</span>
          <input
            type="text"
            aria-label="Room ID"
            value={joinTargetId}
            onChange={(e) => setJoinTargetId(e.target.value)}
            placeholder="Room ID"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
          />
          <input
            type="text"
            aria-label="Invite code"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value)}
            placeholder="Invite code"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={joinRoom.isPending}
            className="rounded-lg border border-indigo-600 px-3 py-1.5 text-sm font-medium text-indigo-600 hover:bg-indigo-50"
          >
            Join
          </button>
        </form>
        {joinError && (
          <p role="alert" className="mt-2 text-sm text-red-600">
            {joinError}
          </p>
        )}
      </div>

      {roomsQuery.isLoading ? (
        <p className="text-sm text-slate-500" role="status">
          Loading rooms...
        </p>
      ) : roomsQuery.isError ? (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {getApiErrorMessage(roomsQuery.error, 'Failed to load rooms')}
        </div>
      ) : rooms.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">
            {tab === 'mine'
              ? 'You have not joined any rooms yet. Create one or switch to Discover!'
              : 'No matching public rooms found.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rooms.map((room) => {
            const isMember = room.members?.some(
              (m) => String(m.user?._id || m.user) === String(user?._id)
            );
            return (
              <article
                key={room._id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="inline-block rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                      {room.subject}
                    </span>
                    {room.isPrivate && (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
                        Private
                      </span>
                    )}
                  </div>
                  <h2 className="mt-2 text-lg font-semibold text-slate-900">{room.name}</h2>
                  {room.description && (
                    <p className="mt-1 line-clamp-2 text-sm text-slate-600">{room.description}</p>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                  <span className="text-xs text-slate-500">
                    {room.members?.length || 1} member(s)
                  </span>
                  {isMember ? (
                    <Link
                      to={`/rooms/${room._id}`}
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
                    >
                      Open Room
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleJoinRoom(room._id)}
                      disabled={joinRoom.isPending}
                      className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      Join Room
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

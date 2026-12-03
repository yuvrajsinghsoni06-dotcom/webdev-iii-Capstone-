import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { getApiErrorMessage, SERVER_ORIGIN } from '../api/client.js';
import {
  useCreateResourceMutation,
  useDeleteResourceMutation,
  useLeaveRoomMutation,
  useRoomQuery,
  useRoomResourcesQuery,
  useToggleBookmarkMutation,
  useToggleVoteMutation,
} from '../api/queries.js';
import ChatPanel from '../components/ChatPanel.jsx';
import CreateResourceModal from '../components/CreateResourceModal.jsx';
import MembersPanel from '../components/MembersPanel.jsx';
import PomodoroPanel from '../components/PomodoroPanel.jsx';
import ResourceCard from '../components/ResourceCard.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useSocket } from '../context/SocketContext.jsx';
import { useDebounce } from '../hooks/useDebounce.js';
import { computeClockOffset } from '../lib/timer.js';

export default function RoomPage() {
  const { roomId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { socket } = useSocket();

  const [searchInput, setSearchInput] = useState('');
  const debouncedQ = useDebounce(searchInput, 300);
  const [tag, setTag] = useState('');
  const [type, setType] = useState('');
  const [sort, setSort] = useState('new');
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [selectedResource, setSelectedResource] = useState(null);

  useEffect(() => {
    if (!selectedResource) return undefined;
    function onKeyDown(e) {
      if (e.key === 'Escape') setSelectedResource(null);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedResource]);

  const [onlineUsers, setOnlineUsers] = useState([]);
  const [timerState, setTimerState] = useState(null);
  const [offsetMs, setOffsetMs] = useState(0);

  const roomQuery = useRoomQuery(roomId);
  const resourcesQuery = useRoomResourcesQuery(roomId, {
    q: debouncedQ,
    tag,
    type,
    sort,
    page,
  });

  const createResource = useCreateResourceMutation(roomId);
  const deleteResource = useDeleteResourceMutation(roomId);
  const toggleVote = useToggleVoteMutation(roomId);
  const toggleBookmark = useToggleBookmarkMutation(roomId);
  const leaveRoom = useLeaveRoomMutation();

  const applyTimerState = useCallback((state) => {
    if (!state) return;
    if (typeof state.serverNow === 'number') {
      setOffsetMs(computeClockOffset(state.serverNow));
    }
    setTimerState(state);
  }, []);

  useEffect(() => {
    if (!socket || !roomId) return undefined;

    function handlePresence({ roomId: evtRoom, onlineUsers: users }) {
      if (String(evtRoom) === String(roomId)) {
        setOnlineUsers(users || []);
      }
    }

    function handleTimerState(state) {
      if (String(state.roomId) === String(roomId)) {
        applyTimerState(state);
      }
    }

    socket.on('presence:update', handlePresence);
    socket.on('timer:state', handleTimerState);

    socket.emit('room:join', { roomId }, (ack) => {
      if (ack?.ok) {
        setOnlineUsers(ack.onlineUsers || []);
        if (ack.timerState) applyTimerState(ack.timerState);
      }
    });

    return () => {
      socket.emit('room:leave', { roomId });
      socket.off('presence:update', handlePresence);
      socket.off('timer:state', handleTimerState);
    };
  }, [socket, roomId, applyTimerState]);

  if (roomQuery.isLoading) {
    return (
      <p className="text-sm text-slate-500" role="status">
        Loading study room...
      </p>
    );
  }

  if (roomQuery.isError) {
    return (
      <div
        role="alert"
        className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
      >
        {getApiErrorMessage(roomQuery.error, 'Could not load room')}
      </div>
    );
  }

  const room = roomQuery.data;
  const myMember = room.members?.find((m) => String(m.user?._id || m.user) === String(user?._id));
  const myRole = myMember?.role || null;
  const isModOrOwner = myRole === 'owner' || myRole === 'moderator';
  const canControlTimer = isModOrOwner || Boolean(room.allowMemberTimerControl);

  const resources = resourcesQuery.data?.resources || [];
  const pagination = resourcesQuery.data?.pagination;

  async function handleLeaveRoom() {
    await leaveRoom.mutateAsync(roomId);
    navigate('/');
  }

  return (
    <div className="space-y-6">
      {/* Room Header */}
      <section className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
              {room.subject}
            </span>
            {room.isPrivate && (
              <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
                Private
              </span>
            )}
            {room.inviteCode && (
              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                Invite: {room.inviteCode}
              </span>
            )}
          </div>
          <h1 className="mt-1.5 text-2xl font-bold text-slate-900">{room.name}</h1>
          {room.description && <p className="mt-1 text-sm text-slate-600">{room.description}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            + Share Resource
          </button>
          {myRole && myRole !== 'owner' && (
            <button
              type="button"
              onClick={handleLeaveRoom}
              disabled={leaveRoom.isPending}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Leave Room
            </button>
          )}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Main Resources Column */}
        <div className="space-y-4 lg:col-span-2">
          {/* Search & Filters */}
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
            <label htmlFor="res-search" className="sr-only">
              Search resources
            </label>
            <input
              id="res-search"
              type="search"
              value={searchInput}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setPage(1);
              }}
              placeholder="Search notes, links, tags..."
              className="min-w-[180px] flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
            />

            <select
              aria-label="Filter by type"
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
            >
              <option value="">All types</option>
              <option value="note">Notes</option>
              <option value="link">Links</option>
              <option value="file">Files</option>
            </select>

            <select
              aria-label="Sort resources"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
            >
              <option value="new">Newest</option>
              <option value="top">Top voted</option>
            </select>

            {tag && (
              <button
                type="button"
                onClick={() => {
                  setTag('');
                  setPage(1);
                }}
                className="rounded-full bg-indigo-100 px-2.5 py-1 text-xs font-medium text-indigo-800"
              >
                #{tag} ✕
              </button>
            )}
          </div>

          {resourcesQuery.isLoading ? (
            <p className="text-sm text-slate-500" role="status">
              Loading resources...
            </p>
          ) : resourcesQuery.isError ? (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
            >
              {getApiErrorMessage(resourcesQuery.error, 'Failed to load resources')}
            </div>
          ) : resources.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <p className="text-sm text-slate-600">
                No resources match your filters. Share a note, link, or file to get started!
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {resources.map((resource) => {
                const isAuthor =
                  String(resource.author?._id || resource.author) === String(user?._id);
                return (
                  <ResourceCard
                    key={resource._id}
                    resource={resource}
                    canDelete={isAuthor || isModOrOwner}
                    onToggleVote={(r) =>
                      toggleVote.mutate({ resourceId: r._id, hasVoted: Boolean(r.hasVoted) })
                    }
                    onToggleBookmark={(r) =>
                      toggleBookmark.mutate({
                        resourceId: r._id,
                        isBookmarked: Boolean(r.isBookmarked),
                      })
                    }
                    onDelete={(id) => deleteResource.mutate(id)}
                    onSelectTag={(t) => {
                      setTag(t);
                      setPage(1);
                    }}
                    onOpenDetail={(r) => setSelectedResource(r)}
                  />
                );
              })}
            </div>
          )}

          {pagination && pagination.totalPages > 1 && (
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="rounded border border-slate-300 bg-white px-3 py-1 text-sm disabled:opacity-50"
              >
                Previous
              </button>
              <span className="text-sm text-slate-600">
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <button
                type="button"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded border border-slate-300 bg-white px-3 py-1 text-sm disabled:opacity-50"
              >
                Next
              </button>
            </div>
          )}
        </div>

        {/* Right Sidebar: Pomodoro, Chat, Members */}
        <aside className="space-y-5">
          <PomodoroPanel
            timerState={timerState}
            offsetMs={offsetMs}
            canControl={canControlTimer}
            onStart={() => socket?.emit('timer:start', { roomId })}
            onPause={() => socket?.emit('timer:pause', { roomId })}
            onResume={() => socket?.emit('timer:resume', { roomId })}
            onReset={() => socket?.emit('timer:reset', { roomId })}
          />
          <ChatPanel roomId={roomId} />
          <MembersPanel members={room.members} onlineUsers={onlineUsers} />
        </aside>
      </div>

      <CreateResourceModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreate={(payload) => createResource.mutateAsync(payload)}
        isSubmitting={createResource.isPending}
      />

      {selectedResource && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="detail-title"
        >
          <div className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <h2 id="detail-title" className="text-xl font-bold text-slate-900">
                {selectedResource.title}
              </h2>
              <button
                type="button"
                onClick={() => setSelectedResource(null)}
                aria-label="Close detail"
                className="rounded p-1 text-slate-500 hover:bg-slate-100"
              >
                ✕
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Shared by {selectedResource.author?.name || 'Unknown'} •{' '}
              {new Date(selectedResource.createdAt).toLocaleString()}
            </p>
            {selectedResource.body && (
              <p className="mt-4 whitespace-pre-line text-sm text-slate-800">
                {selectedResource.body}
              </p>
            )}
            {selectedResource.url && (
              <a
                href={selectedResource.url}
                target="_blank"
                rel="noreferrer"
                className="mt-4 inline-block break-all text-sm font-medium text-indigo-600 hover:underline"
              >
                {selectedResource.url}
              </a>
            )}
            {selectedResource.fileMeta?.url && (
              <a
                href={`${SERVER_ORIGIN}${selectedResource.fileMeta.url}`}
                className="mt-4 inline-block rounded-md bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-200"
              >
                Download {selectedResource.fileMeta.originalName}
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

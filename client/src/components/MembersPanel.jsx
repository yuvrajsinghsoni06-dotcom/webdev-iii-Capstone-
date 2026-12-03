export default function MembersPanel({ members = [], onlineUsers = [] }) {
  const onlineIds = new Set(onlineUsers.map((u) => String(u._id)));

  return (
    <section
      aria-label="Room Members"
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
    >
      <h2 className="text-sm font-semibold text-slate-900">
        Members ({members.length}) • {onlineUsers.length} online
      </h2>
      <ul className="mt-3 space-y-2 text-sm">
        {members.map((m) => {
          const uid = String(m.user?._id || m.user);
          const isOnline = onlineIds.has(uid);
          return (
            <li key={uid} className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  aria-label={isOnline ? 'Online' : 'Offline'}
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    isOnline ? 'bg-emerald-500' : 'bg-slate-300'
                  }`}
                />
                <span className="truncate text-slate-800">{m.user?.name || 'Member'}</span>
              </div>
              <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium capitalize text-slate-600">
                {m.role}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

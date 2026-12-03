import { SERVER_ORIGIN } from '../api/client.js';

export default function ResourceCard({
  resource,
  canDelete,
  onToggleVote,
  onToggleBookmark,
  onDelete,
  onSelectTag,
  onOpenDetail,
}) {
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="rounded bg-slate-100 px-2 py-0.5 font-medium uppercase text-slate-700">
              {resource.type}
            </span>
            <span>by {resource.author?.name || 'Unknown'}</span>
            <span>•</span>
            <time dateTime={resource.createdAt}>
              {new Date(resource.createdAt).toLocaleDateString()}
            </time>
          </div>

          <h3 className="mt-1.5 text-base font-semibold text-slate-900">
            <button
              type="button"
              onClick={() => onOpenDetail(resource)}
              className="text-left hover:text-indigo-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded"
            >
              {resource.title}
            </button>
          </h3>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-pressed={Boolean(resource.hasVoted)}
            aria-label={
              resource.hasVoted
                ? `Remove upvote (${resource.voteCount})`
                : `Upvote (${resource.voteCount})`
            }
            onClick={() => onToggleVote(resource)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
              resource.hasVoted
                ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <span aria-hidden="true">▲</span>
            <span>{resource.voteCount}</span>
          </button>

          <button
            type="button"
            aria-pressed={Boolean(resource.isBookmarked)}
            aria-label={resource.isBookmarked ? 'Remove bookmark' : 'Bookmark resource'}
            onClick={() => onToggleBookmark(resource)}
            className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
              resource.isBookmarked
                ? 'border-amber-400 bg-amber-50 text-amber-800'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {resource.isBookmarked ? 'Saved' : 'Save'}
          </button>
        </div>
      </div>

      {resource.body && (
        <p className="mt-2 whitespace-pre-line text-sm text-slate-700 line-clamp-3">
          {resource.body}
        </p>
      )}

      {resource.url && (
        <a
          href={resource.url}
          target="_blank"
          rel="noreferrer"
          className="mt-2 inline-block break-all text-sm font-medium text-indigo-600 hover:underline"
        >
          {resource.url}
        </a>
      )}

      {resource.fileMeta?.url && (
        <a
          href={`${SERVER_ORIGIN}${resource.fileMeta.url}`}
          className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-200"
        >
          Download {resource.fileMeta.originalName} ({Math.ceil(resource.fileMeta.size / 1024)} KB)
        </a>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {resource.tags?.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => onSelectTag(t)}
              className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 hover:bg-indigo-100 hover:text-indigo-700"
            >
              #{t}
            </button>
          ))}
        </div>

        {canDelete && (
          <button
            type="button"
            onClick={() => onDelete(resource._id)}
            className="text-xs font-medium text-red-600 hover:underline"
          >
            Delete
          </button>
        )}
      </div>
    </article>
  );
}

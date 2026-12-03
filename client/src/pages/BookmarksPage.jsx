import { useState } from 'react';
import { Link } from 'react-router-dom';
import { getApiErrorMessage, SERVER_ORIGIN } from '../api/client.js';
import { useMyBookmarksQuery, useToggleBookmarkMutation } from '../api/queries.js';

export default function BookmarksPage() {
  const [page, setPage] = useState(1);
  const bookmarksQuery = useMyBookmarksQuery(page);
  const toggleBookmark = useToggleBookmarkMutation();

  const bookmarks = bookmarksQuery.data?.bookmarks || [];
  const pagination = bookmarksQuery.data?.pagination;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Saved Bookmarks</h1>
        <p className="text-sm text-slate-600">
          Quick access to study notes, links, and files you bookmarked across rooms.
        </p>
      </div>

      {bookmarksQuery.isLoading ? (
        <p className="text-sm text-slate-500" role="status">
          Loading bookmarks...
        </p>
      ) : bookmarksQuery.isError ? (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          {getApiErrorMessage(bookmarksQuery.error, 'Failed to load bookmarks')}
        </div>
      ) : bookmarks.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <p className="text-sm text-slate-600">
            No bookmarks yet. Open a study room and bookmark resources to save them here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {bookmarks.map(({ _id, resource }) => (
            <article
              key={_id}
              className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-medium uppercase">
                    {resource.type}
                  </span>
                  {resource.room && (
                    <Link
                      to={`/rooms/${resource.room._id}`}
                      className="font-medium text-indigo-600 hover:underline"
                    >
                      {resource.room.name}
                    </Link>
                  )}
                </div>
                <h2 className="font-semibold text-slate-900">{resource.title}</h2>
                {resource.body && (
                  <p className="text-sm text-slate-600 line-clamp-2">{resource.body}</p>
                )}
                {resource.url && (
                  <a
                    href={resource.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block text-sm text-indigo-600 hover:underline"
                  >
                    {resource.url}
                  </a>
                )}
                {resource.fileMeta?.url && (
                  <a
                    href={`${SERVER_ORIGIN}${resource.fileMeta.url}`}
                    className="inline-block text-sm text-indigo-600 hover:underline"
                  >
                    Download {resource.fileMeta.originalName}
                  </a>
                )}
              </div>
              <button
                type="button"
                onClick={() =>
                  toggleBookmark.mutate({ resourceId: resource._id, isBookmarked: true })
                }
                className="self-start rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 sm:self-center"
              >
                Remove
              </button>
            </article>
          ))}
        </div>
      )}

      {pagination && pagination.totalPages > 1 && (
        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="rounded border border-slate-300 px-3 py-1 text-sm disabled:opacity-50"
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
            className="rounded border border-slate-300 px-3 py-1 text-sm disabled:opacity-50"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}

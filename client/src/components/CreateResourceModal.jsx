import { useEffect, useState } from 'react';
import { getApiErrorMessage } from '../api/client.js';

export default function CreateResourceModal({ open, onClose, onCreate, isSubmitting }) {
  const [type, setType] = useState('note');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [url, setUrl] = useState('');
  const [tags, setTags] = useState('');
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return undefined;
    function onKeyDown(e) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    try {
      if (type === 'file') {
        if (!file) {
          setError('Please choose a file to upload.');
          return;
        }
        const formData = new FormData();
        formData.append('type', 'file');
        formData.append('title', title.trim());
        if (body.trim()) formData.append('body', body.trim());
        if (tags.trim()) formData.append('tags', tags.trim());
        formData.append('file', file);
        await onCreate(formData);
      } else {
        const tagList = tags
          .split(',')
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean);
        await onCreate({
          type,
          title: title.trim(),
          body: body.trim(),
          url: type === 'link' ? url.trim() : '',
          tags: tagList,
        });
      }
      setTitle('');
      setBody('');
      setUrl('');
      setTags('');
      setFile(null);
      onClose();
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to share resource'));
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-resource-title"
    >
      <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 id="create-resource-title" className="text-lg font-semibold text-slate-900">
            Share Study Resource
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded p-1 text-slate-500 hover:bg-slate-100"
          >
            ✕
          </button>
        </div>

        {error && (
          <p role="alert" className="mt-3 rounded bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="res-type" className="block text-sm font-medium text-slate-700">
              Resource type
            </label>
            <select
              id="res-type"
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            >
              <option value="note">Text Note</option>
              <option value="link">External Link</option>
              <option value="file">File Upload (PDF, Image, Markdown, Text)</option>
            </select>
          </div>

          <div>
            <label htmlFor="res-title" className="block text-sm font-medium text-slate-700">
              Title
            </label>
            <input
              id="res-title"
              type="text"
              required
              minLength={2}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Eigenvalues Cheat Sheet"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {type === 'link' && (
            <div>
              <label htmlFor="res-url" className="block text-sm font-medium text-slate-700">
                URL
              </label>
              <input
                id="res-url"
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://..."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          )}

          {type === 'file' && (
            <div>
              <label htmlFor="res-file" className="block text-sm font-medium text-slate-700">
                File (max 5 MB)
              </label>
              <input
                id="res-file"
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="mt-1 block w-full text-sm text-slate-600"
              />
            </div>
          )}

          <div>
            <label htmlFor="res-body" className="block text-sm font-medium text-slate-700">
              {type === 'note' ? 'Note content' : 'Description (optional)'}
            </label>
            <textarea
              id="res-body"
              rows={4}
              required={type === 'note'}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write your notes or summary..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="res-tags" className="block text-sm font-medium text-slate-700">
              Tags (comma-separated, max 10)
            </label>
            <input
              id="res-tags"
              type="text"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="exam, linear, chapter-3"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {isSubmitting ? 'Sharing...' : 'Share'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

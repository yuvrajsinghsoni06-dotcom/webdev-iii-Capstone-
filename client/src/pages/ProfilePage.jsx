import { Link } from 'react-router-dom';
import { useRoomsQuery } from '../api/queries.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function ProfilePage() {
  const { user } = useAuth();
  const myRoomsQuery = useRoomsQuery({ mine: true });
  const rooms = myRoomsQuery.data?.rooms || [];

  return (
    <div className="max-w-2xl space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-bold text-slate-900">Profile</h1>
        <dl className="mt-4 space-y-3 text-sm">
          <div>
            <dt className="font-medium text-slate-500">Name</dt>
            <dd className="text-slate-900">{user?.name}</dd>
          </div>
          <div>
            <dt className="font-medium text-slate-500">Email</dt>
            <dd className="text-slate-900">{user?.email}</dd>
          </div>
          <div>
            <dt className="font-medium text-slate-500">Joined</dt>
            <dd className="text-slate-900">
              {user?.createdAt ? new Date(user.createdAt).toLocaleDateString() : '—'}
            </dd>
          </div>
        </dl>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">My Study Rooms ({rooms.length})</h2>
        {myRoomsQuery.isLoading ? (
          <p className="mt-3 text-sm text-slate-500">Loading rooms...</p>
        ) : rooms.length === 0 ? (
          <p className="mt-3 text-sm text-slate-600">You have not joined any rooms yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {rooms.map((room) => (
              <li key={room._id} className="flex items-center justify-between py-2.5 text-sm">
                <div>
                  <span className="font-medium text-slate-900">{room.name}</span>
                  <span className="ml-2 text-slate-500">({room.subject})</span>
                </div>
                <Link to={`/rooms/${room._id}`} className="text-indigo-600 hover:underline">
                  Open
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

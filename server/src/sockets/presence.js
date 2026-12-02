// Map<roomId, Map<userId, { user: { _id, name, avatarUrl }, sockets: Set<string> }>>
const roomPresence = new Map();

export function addPresence(roomId, user, socketId) {
  const rid = String(roomId);
  const uid = String(user._id);

  let usersMap = roomPresence.get(rid);
  if (!usersMap) {
    usersMap = new Map();
    roomPresence.set(rid, usersMap);
  }

  let entry = usersMap.get(uid);
  const isNewOnline = !entry;
  if (!entry) {
    entry = {
      user: {
        _id: uid,
        name: user.name,
        avatarUrl: user.avatarUrl || '',
      },
      sockets: new Set(),
    };
    usersMap.set(uid, entry);
  }

  entry.sockets.add(socketId);
  return isNewOnline;
}

export function removePresence(roomId, userId, socketId) {
  const rid = String(roomId);
  const uid = String(userId);
  const usersMap = roomPresence.get(rid);
  if (!usersMap) return false;

  const entry = usersMap.get(uid);
  if (!entry) return false;

  entry.sockets.delete(socketId);
  if (entry.sockets.size === 0) {
    usersMap.delete(uid);
    if (usersMap.size === 0) {
      roomPresence.delete(rid);
    }
    return true;
  }
  return false;
}

export function removeSocketFromAllRooms(socketId, userId) {
  const changedRooms = [];
  for (const rid of [...roomPresence.keys()]) {
    if (removePresence(rid, userId, socketId)) {
      changedRooms.push(rid);
    }
  }
  return changedRooms;
}

export function getRoomPresence(roomId) {
  const usersMap = roomPresence.get(String(roomId));
  if (!usersMap) return [];
  return [...usersMap.values()].map((entry) => entry.user);
}

export function clearAllPresence() {
  roomPresence.clear();
}

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './client.js';

export function useRoomsQuery({ q = '', mine = false, page = 1 } = {}) {
  return useQuery({
    queryKey: ['rooms', { q, mine, page }],
    queryFn: async () => {
      const params = { page, limit: 20 };
      if (q.trim()) params.q = q.trim();
      if (mine) params.mine = 'true';
      const res = await api.get('/rooms', { params });
      return res.data;
    },
  });
}

export function useRoomQuery(roomId) {
  return useQuery({
    queryKey: ['room', roomId],
    queryFn: async () => {
      const res = await api.get(`/rooms/${roomId}`);
      return res.data.room;
    },
    enabled: Boolean(roomId),
  });
}

export function useCreateRoomMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload) => {
      const res = await api.post('/rooms', payload);
      return res.data.room;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['rooms'] });
    },
  });
}

export function useJoinRoomMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ roomId, inviteCode }) => {
      const body = inviteCode ? { inviteCode } : {};
      const res = await api.post(`/rooms/${roomId}/join`, body);
      return res.data.room;
    },
    onSuccess: (room) => {
      qc.invalidateQueries({ queryKey: ['rooms'] });
      qc.setQueryData(['room', room._id], room);
    },
  });
}

export function useLeaveRoomMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (roomId) => {
      await api.post(`/rooms/${roomId}/leave`);
      return roomId;
    },
    onSuccess: (roomId) => {
      qc.invalidateQueries({ queryKey: ['rooms'] });
      qc.removeQueries({ queryKey: ['room', roomId] });
    },
  });
}

export function useRoomResourcesQuery(
  roomId,
  { q = '', tag = '', type = '', sort = 'new', page = 1 } = {}
) {
  const isSearch = Boolean(q.trim());
  return useQuery({
    queryKey: ['resources', roomId, { q, tag, type, sort, page }],
    queryFn: async () => {
      if (isSearch) {
        const params = { q: q.trim(), page, limit: 20 };
        if (tag) params.tags = tag;
        if (type) params.type = type;
        if (sort !== 'new') params.sort = sort;
        const res = await api.get(`/rooms/${roomId}/search`, { params });
        return res.data;
      }
      const params = { sort, page, limit: 20 };
      if (tag) params.tag = tag;
      if (type) params.type = type;
      const res = await api.get(`/rooms/${roomId}/resources`, { params });
      return res.data;
    },
    enabled: Boolean(roomId),
  });
}

export function useCreateResourceMutation(roomId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload) => {
      const isFormData = payload instanceof FormData;
      const res = await api.post(`/rooms/${roomId}/resources`, payload, {
        headers: isFormData ? { 'Content-Type': 'multipart/form-data' } : undefined,
      });
      return res.data.resource;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['resources', roomId] });
    },
  });
}

export function useDeleteResourceMutation(roomId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (resourceId) => {
      await api.delete(`/resources/${resourceId}`);
      return resourceId;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['resources', roomId] });
      qc.invalidateQueries({ queryKey: ['bookmarks'] });
    },
  });
}

function updateResourceInQueries(qc, roomId, resourceId, updater) {
  qc.setQueriesData({ queryKey: ['resources', roomId] }, (old) => {
    if (!old?.resources) return old;
    return {
      ...old,
      resources: old.resources.map((r) => (r._id === resourceId ? updater(r) : r)),
    };
  });
}

export function useToggleVoteMutation(roomId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ resourceId, hasVoted }) => {
      const res = hasVoted
        ? await api.delete(`/resources/${resourceId}/vote`)
        : await api.put(`/resources/${resourceId}/vote`);
      return res.data;
    },
    onMutate: async ({ resourceId, hasVoted }) => {
      await qc.cancelQueries({ queryKey: ['resources', roomId] });
      const previous = qc.getQueriesData({ queryKey: ['resources', roomId] });

      updateResourceInQueries(qc, roomId, resourceId, (r) => ({
        ...r,
        hasVoted: !hasVoted,
        voteCount: Math.max(0, r.voteCount + (hasVoted ? -1 : 1)),
      }));

      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        for (const [key, data] of context.previous) {
          qc.setQueryData(key, data);
        }
      }
    },
    onSuccess: (data, { resourceId }) => {
      updateResourceInQueries(qc, roomId, resourceId, (r) => ({
        ...r,
        hasVoted: data.hasVoted,
        voteCount: data.voteCount,
      }));
    },
  });
}

export function useToggleBookmarkMutation(roomId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ resourceId, isBookmarked }) => {
      const res = isBookmarked
        ? await api.delete(`/resources/${resourceId}/bookmark`)
        : await api.put(`/resources/${resourceId}/bookmark`);
      return res.data;
    },
    onMutate: async ({ resourceId, isBookmarked }) => {
      await qc.cancelQueries({ queryKey: ['resources', roomId] });
      const previous = qc.getQueriesData({ queryKey: ['resources', roomId] });

      updateResourceInQueries(qc, roomId, resourceId, (r) => ({
        ...r,
        isBookmarked: !isBookmarked,
      }));

      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        for (const [key, data] of context.previous) {
          qc.setQueryData(key, data);
        }
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['bookmarks'] });
    },
  });
}

export function useMyBookmarksQuery(page = 1) {
  return useQuery({
    queryKey: ['bookmarks', page],
    queryFn: async () => {
      const res = await api.get('/me/bookmarks', { params: { page, limit: 20 } });
      return res.data;
    },
  });
}

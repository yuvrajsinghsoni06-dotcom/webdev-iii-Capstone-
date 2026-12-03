import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { api } from '../api/client.js';
import { useRoomResourcesQuery, useToggleVoteMutation } from '../api/queries.js';
import ResourceCard from '../components/ResourceCard.jsx';

function VoteHarness({ roomId }) {
  const query = useRoomResourcesQuery(roomId);
  const toggleVote = useToggleVoteMutation(roomId);
  const resource = query.data?.resources?.[0];
  if (!resource) return <p>Loading...</p>;
  return (
    <ResourceCard
      resource={resource}
      canDelete={false}
      onToggleVote={(r) => toggleVote.mutate({ resourceId: r._id, hasVoted: r.hasVoted })}
      onToggleBookmark={() => {}}
      onDelete={() => {}}
      onSelectTag={() => {}}
      onOpenDetail={() => {}}
    />
  );
}

describe('Vote button optimistic update', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('optimistically increments voteCount and rolls back if API fails', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({
      data: {
        resources: [
          {
            _id: 'res-1',
            type: 'note',
            title: 'Linear Algebra Notes',
            body: 'Vectors and matrices',
            tags: ['linear'],
            voteCount: 3,
            hasVoted: false,
            isBookmarked: false,
            createdAt: new Date().toISOString(),
            author: { name: 'Alice' },
          },
        ],
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      },
    });

    let rejectVote;
    vi.spyOn(api, 'put').mockImplementation(
      () =>
        new Promise((_res, rej) => {
          rejectVote = rej;
        })
    );

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <VoteHarness roomId="room-1" />
      </QueryClientProvider>
    );

    const voteBtn = await screen.findByRole('button', { name: /upvote \(3\)/i });
    expect(voteBtn).toHaveTextContent('3');

    fireEvent.click(voteBtn);

    // Optimistic update immediately reflects 4 and pressed=true
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /remove upvote \(4\)/i })).toHaveTextContent('4');
    });

    // Simulate server failure -> rolls back to 3
    rejectVote(new Error('Network error'));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /upvote \(3\)/i })).toHaveTextContent('3');
    });
  });
});

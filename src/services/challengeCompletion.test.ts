import type { SupabaseClient } from '@supabase/supabase-js';
import { completeChallenge, loadChallengeContext } from './challengeCompletion';

describe('challenge completion boundary', () => {
  it('publishes through one RPC without accepting an author or award', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { feedItemId: 'feed', completedAt: '2026-12-21T00:00Z', suspended: false, late: false }, error: null });
    await completeChallenge({ rpc } as unknown as SupabaseClient, { challengeId: 'challenge', participatingCircleId: 'circle', audience: 'circle', body: 'Hello!', photos: [] });
    expect(rpc).toHaveBeenCalledWith('complete_circle_weekly_challenge', { p_challenge_id: 'challenge', p_circle_id: 'circle', p_audience: 'circle', p_body: 'Hello!', p_photos: [] });
  });
  it('does not claim completion on a failed or ambiguous request', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: new Error('Network interrupted') });
    await expect(completeChallenge({ rpc } as unknown as SupabaseClient, { challengeId: 'challenge', participatingCircleId: 'circle', audience: 'organization', body: 'My story', photos: [] })).rejects.toThrow('Network interrupted');
  });
  it('loads only server-eligible Circles and the owner completion', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { circles: [], completion: null, submissions: [] }, error: null });
    expect(await loadChallengeContext({ rpc } as unknown as SupabaseClient, 'challenge')).toEqual({ circles: [], completion: null, submissions: [] });
    expect(rpc).toHaveBeenCalledWith('get_circle_weekly_challenge_context', { p_challenge_id: 'challenge' });
  });
});

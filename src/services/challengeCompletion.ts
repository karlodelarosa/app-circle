import { signFeedPhotos } from './feed';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CommunityFeedItem, FeedAudience } from '../types';

export interface ChallengeCompletion {
  feedItemId: string | null;
  completedAt: string;
  suspended: boolean;
  hiddenByMe?: boolean;
  late: boolean;
}
export interface ChallengeRejection {
  reason: string;
  note: string;
  rejectedAt: string;
}
export interface ChallengeContext {
  circles: Array<{ id: string; name: string }>;
  completion: ChallengeCompletion | null;
  /** Why the latest submission was not accepted; cleared once a new one is sent. */
  rejection?: ChallengeRejection | null;
  submissions: CommunityFeedItem[];
}
export interface ChallengeSubmission {
  challengeId: string;
  participatingCircleId: string;
  audience: FeedAudience;
  body: string;
  photos: Array<{ storagePath: string; altText: string; displayOrder: number }>;
}
export async function completeChallenge(client: SupabaseClient, input: ChallengeSubmission): Promise<ChallengeCompletion> {
  const { data, error } = await client.rpc('complete_circle_weekly_challenge', {
    p_challenge_id: input.challengeId, p_circle_id: input.participatingCircleId,
    p_audience: input.audience, p_body: input.body.trim(), p_photos: input.photos,
  });
  if (error) throw error;
  if (!data?.completedAt) throw new Error('Completion could not be confirmed. Please retry.');
  return data as ChallengeCompletion;
}
export async function loadChallengeContext(client: SupabaseClient, challengeId: string): Promise<ChallengeContext> {
  const { data, error } = await client.rpc('get_circle_weekly_challenge_context', { p_challenge_id: challengeId });
  if (error) throw error;
  return { ...data, submissions: await signFeedPhotos(client, data.submissions ?? []) } as ChallengeContext;
}

import { optimizeFeedPhoto } from './images';
import { getDemoFeedPreferenceIds } from './demoFeedPreferences';
import type { CommunityFeedItem } from '../types';
import type { ChallengeContext } from '../services/challengeCompletion';
const key = (org: string) => `circles:demo-challenges:${org}`;
function read(org: string): CommunityFeedItem[] {
  try { const value: unknown = JSON.parse(sessionStorage.getItem(key(org)) || '[]'); return Array.isArray(value) ? value : []; } catch { return []; }
}
function write(org: string, posts: CommunityFeedItem[]) {
  sessionStorage.setItem(key(org), JSON.stringify(posts));
  window.dispatchEvent(new Event('circles:challenge-change'));
}
function visible(post: CommunityFeedItem) { return !post.isHidden && !getDemoFeedPreferenceIds('hidden').includes(post.id); }
export function demoChallengeFeed(org: string) { return read(org).filter(visible); }
export function saveDemoChallengePost(org: string, post: CommunityFeedItem) {
  const posts = read(org);
  const existing = posts.find((entry) => entry.authorPersonId === post.authorPersonId && entry.challenge?.id === post.challenge?.id);
  if (existing) return existing;
  write(org, [post, ...posts]);
  return post;
}
export function updateDemoChallengePost(org: string, post: CommunityFeedItem) { write(org, read(org).map((entry) => entry.id === post.id ? post : entry)); }
export function removeDemoChallengePost(org: string, id: string) { write(org, read(org).filter((post) => post.id !== id)); }
export function demoChallengeContext(org: string, person: string | undefined, challenge: string, circles: ChallengeContext['circles']): ChallengeContext {
  const posts = read(org).filter((post) => post.challenge?.id === challenge);
  const own = posts.find((post) => post.authorPersonId === person);
  return { circles, completion: own ? { feedItemId: own.isHidden ? null : own.id, completedAt: own.createdAt, suspended: Boolean(own.isHidden), hiddenByMe: getDemoFeedPreferenceIds('hidden').includes(own.id), late: Boolean(own.challenge?.late) } : null, submissions: posts.filter(visible) };
}

export async function demoChallengePhotos(photos: Array<{ file: File; altText: string }>) {
  return Promise.all(photos.map(async (photo, displayOrder) => {
    const blob = await optimizeFeedPhoto(photo.file);
    const url = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error('Photo could not be read.')); reader.readAsDataURL(blob); });
    return { id: crypto.randomUUID(), url, altText: photo.altText.trim(), displayOrder };
  }));
}

export function demoChallengeProgress(org:string,personId:string,circleId:string|undefined,now:number,challenges:import('../types/challenges').WeeklyChallenge[]):import('../services/challengeProgress').ChallengeProgress {
 const posts=read(org).filter(post=>!post.isHidden);
 const achievements=posts.filter(post=>post.authorPersonId===personId&&challenges.some(challenge=>challenge.id===post.challenge?.id)).map(post=>({challengeId:post.challenge!.id,completedAt:post.createdAt,late:post.challenge!.late,feedItemId:visible(post)?post.id:null}));
 return {earned:achievements.length,released:challenges.filter(challenge=>Date.parse(challenge.startsAt)<=now).length,achievements,circleCounts:challenges.map(challenge=>({challengeId:challenge.id,count:new Set(posts.filter(post=>post.challenge?.id===challenge.id&&(post.challengeCircleId??post.groupId)===circleId).map(post=>post.authorPersonId)).size}))};
}

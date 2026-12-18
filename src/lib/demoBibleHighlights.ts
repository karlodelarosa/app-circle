import type { BibleReadingHighlight, CommunityFeedItem } from "../types";

interface DemoHighlight { personId: string; reading: BibleReadingHighlight; post: CommunityFeedItem | null }
const key = (organizationId: string) => `circles:demo-bible-highlights:${organizationId}`;
function read(organizationId: string): DemoHighlight[] {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(key(organizationId)) || "[]");
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}
export function demoBibleFeed(organizationId: string) {
  return read(organizationId).flatMap((entry) => entry.post ? [entry.post] : []);
}
export function demoBibleVerses(organizationId: string, personId: string, translation: string, book: string, chapter: number) {
  return read(organizationId).filter((entry) => entry.personId === personId && entry.reading.translation === translation && entry.reading.book === book && entry.reading.chapter === chapter).map((entry) => entry.reading.verse);
}
export function setDemoBibleHighlight(organizationId: string, person: { personId: string; fullName: string; avatarUrl?: string }, reading: BibleReadingHighlight, highlighted: boolean) {
  const records = read(organizationId);
  const matches = (entry: DemoHighlight) => entry.personId === person.personId && entry.reading.translation === reading.translation && entry.reading.book === reading.book && entry.reading.chapter === reading.chapter && entry.reading.verse === reading.verse;
  if (highlighted && !records.some(matches)) {
    const id = crypto.randomUUID();
    records.unshift({ personId: person.personId, reading, post: {
      id, sourceId: id, type: "post", audience: "organization", destinationName: "Entire organization",
      authorPersonId: person.personId, authorName: person.fullName, authorAvatarUrl: person.avatarUrl,
      body: `Highlighted ${reading.reference}`, bibleReading: reading, createdAt: new Date().toISOString(),
      photos: [], comments: [], commentCount: 0, likeCount: 0, likedByMe: false, canEdit: true, canModerate: false,
    } });
  }
  sessionStorage.setItem(key(organizationId), JSON.stringify(highlighted ? records : records.filter((entry) => !matches(entry))));
}
export function removeDemoBiblePost(organizationId: string, itemId: string) {
  sessionStorage.setItem(key(organizationId), JSON.stringify(read(organizationId).map((entry) => entry.post?.id === itemId ? { ...entry, post: null } : entry)));
}

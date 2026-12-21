import { demoChallengeFeed, saveDemoChallengePost, updateDemoChallengePost, removeDemoChallengePost, demoChallengeContext } from './demoChallenges';
import type { CommunityFeedItem } from '../types';

const post = (): CommunityFeedItem => ({ id:'post', sourceId:'post', type:'post', audience:'circle', groupId:'circle', destinationName:'Circle', authorPersonId:'person', authorName:'Member', body:'Hello', createdAt:'2026-12-21T00:00Z', photos:[], comments:[], commentCount:0, likeCount:0, likedByMe:false, canEdit:true, canModerate:false, challenge:{id:'challenge', week:1, title:'Hello', requiresPhoto:false, late:false} });
beforeEach(() => sessionStorage.clear());
it('keeps exactly one completion per member and challenge across navigation', () => {
 saveDemoChallengePost('org',post()); saveDemoChallengePost('org',{...post(),id:'duplicate'});
 expect(demoChallengeFeed('org')).toHaveLength(1);
 expect(demoChallengeContext('org','person','challenge',[]).completion?.feedItemId).toBe('post');
 expect(demoChallengeFeed('other')).toEqual([]);
});
it('suspends and restores moderation, persists edits, and removes completion on delete', () => {
 saveDemoChallengePost('org',post()); updateDemoChallengePost('org',{...post(),body:'Edited',isHidden:true});
 expect(demoChallengeFeed('org')).toEqual([]);
 expect(demoChallengeContext('org','person','challenge',[]).completion?.suspended).toBe(true);
 updateDemoChallengePost('org',{...post(),body:'Edited'});
 expect(demoChallengeFeed('org')[0].body).toBe('Edited');
 removeDemoChallengePost('org','post');
 expect(demoChallengeContext('org','person','challenge',[]).completion).toBeNull();
});
it('personal hiding removes stories from showcases without revoking completion', () => {
 saveDemoChallengePost('org',post());
 sessionStorage.setItem('circles-demo-hidden-feed-items',JSON.stringify(['post']));
 expect(demoChallengeFeed('org')).toEqual([]);
 expect(demoChallengeContext('org','person','challenge',[]).submissions).toEqual([]);
 expect(demoChallengeContext('org','person','challenge',[]).completion?.suspended).toBe(false);
});

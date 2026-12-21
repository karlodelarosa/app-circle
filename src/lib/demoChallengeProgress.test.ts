import { demoChallenges } from '../data/challenges';
import { demoChallengeProgress, saveDemoChallengePost, updateDemoChallengePost } from './demoChallenges';
import type { CommunityFeedItem } from '../types';
beforeEach(()=>sessionStorage.clear());
it('attributes organization-wide sharing to one Circle and ignores personal hides for awards',()=>{
 const missions=demoChallenges('org');
 const post={id:'post',sourceId:'post',authorPersonId:'person',createdAt:'2026-12-22T00:00Z',audience:'organization',challengeCircleId:'circle',challenge:{id:missions[0].id,week:1,title:'Hello',requiresPhoto:true,late:false}} as CommunityFeedItem;
 saveDemoChallengePost('org',post);
 sessionStorage.setItem('circles-demo-hidden-feed-items',JSON.stringify(['post']));
 const progress=demoChallengeProgress('org','person','circle',Date.parse('2026-12-22T00:00Z'),missions);
 expect(progress.earned).toBe(1);expect(progress.released).toBe(1);expect(progress.circleCounts[0].count).toBe(1);expect(progress.achievements[0].feedItemId).toBeNull();
 expect(demoChallengeProgress('org','person','other',Date.parse('2026-12-22T00:00Z'),missions).circleCounts[0].count).toBe(0);
 updateDemoChallengePost('org',{...post,isHidden:true});expect(demoChallengeProgress('org','person','circle',Date.parse('2026-12-22T00:00Z'),missions).earned).toBe(0);
});

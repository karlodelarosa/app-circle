import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useCircles } from '../AppContext';
import { useMemberGrowth } from '../hooks/useMemberGrowth';
import { Modal } from './Modal';
import { ChallengeBadge } from './WeeklyChallengeCard';
import type { WeeklyChallenge } from '../types/challenges';
export function ChallengeCelebration({challenge,personId,feedItemId,onClose}:{challenge:WeeklyChallenge;personId:string;feedItemId:string|null;onClose:()=>void}) {
 const {holdToasts}=useCircles();
 const growth=useMemberGrowth(personId);
 useEffect(()=>{holdToasts(true);return()=>holdToasts(false);},[holdToasts]);
 return <Modal title="Challenge Completed!" onClose={onClose}><div className="flex flex-col items-center gap-5 py-3 text-center"><div className="challenge-celebration"><ChallengeBadge challenge={challenge}/></div><p className="text-sm text-muted">You earned the achievement</p><p className="rounded-lg bg-parchment px-4 py-2 font-display text-2xl">{challenge.badgeTitle}</p>{growth?.own&&<p className="text-sm font-medium text-olive">+{growth.own.challengeXp} XP</p>}<Link className="primary-button mt-2 w-full" to={`/members/${personId}?tab=achievements&achievement=${challenge.id}`}>View achievement</Link><Link className="secondary-button w-full" to={feedItemId?`/feed/${feedItemId}`:'/'}>Back to feed</Link></div></Modal>;
}

import { Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useCircles } from '../AppContext';
import { useChallengeProgress } from '../hooks/useChallengeProgress';
export function ChallengeCircleProgress({challengeId,circleId}:{challengeId:string;circleId?:string}) {
 const {data}=useCircles();
 const circle=circleId??data?.group?.id;
 const {progress,loading,error}=useChallengeProgress(undefined,circle);
 if(!circle||!data?.currentUser.personId)return null;
 if(error)return <p className="text-xs text-muted">Circle progress unavailable.</p>;
 const count=progress?.circleCounts.find(row=>row.challengeId===challengeId)?.count??0;
 return <Link to={`/challenges/${challengeId}?circle=${circle}`} className="inline-flex min-h-10 items-center gap-2 text-xs text-olive hover:underline"><Users size={16} aria-hidden="true"/>{loading?'Loading Circle progress…':`${count} ${count===1?'member':'members'} completed`}<span className="sr-only"> · View Circle responses</span></Link>;
}

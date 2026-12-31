import { Link, useSearchParams } from 'react-router-dom';
import { LockKeyhole } from 'lucide-react';
import { Modal } from './Modal';
import { ChallengeBadge } from './WeeklyChallengeCard';
import "./profile.css";
import { useChallengeSchedule } from '../hooks/useChallengeSchedule';
import { useChallengeProgress } from '../hooks/useChallengeProgress';
export const achievementDate=(value:string)=>new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Manila',month:'short',day:'numeric',year:'numeric'}).format(new Date(value));
export function ProfileAchievements({personId}:{personId:string}) {
 const schedule=useChallengeSchedule();
 const {progress,loading,error,reload}=useChallengeProgress(personId);
 const [params,setParams]=useSearchParams();
 const selected=schedule.challenges.find(challenge=>challenge.id===params.get('achievement'));
 const earned=progress?.achievements.find(achievement=>achievement.challengeId===selected?.id);
 if(!schedule.enabled)return <p className="paper-panel p-6 text-sm text-muted">Weekly challenges aren’t available yet.</p>;
 if(loading)return <p role="status">Loading achievements…</p>;
 if(error)return <div role="alert"><p>{error}</p><button className="secondary-button mt-3" onClick={reload}>Try again</button></div>;
 return <section aria-labelledby="achievements-title"><div className="paper-panel p-5"><h2 id="achievements-title" className="font-display text-2xl">{progress?.earned??0} weekly challenges completed</h2><p className="mt-2 text-sm text-muted">Out of {progress?.released??0} released challenges</p><progress aria-label="Weekly challenge progress" className="profile-progress mt-4" max={Math.max(progress?.released??0,1)} value={progress?.earned??0}/></div>
 <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-5">{schedule.challenges.map(challenge=>{
  const achievement=progress?.achievements.find(entry=>entry.challengeId===challenge.id);
  const locked=Date.parse(challenge.startsAt)>schedule.now;
  return <Link key={challenge.id} className="flex flex-col items-center rounded-xl p-2 text-center hover:bg-paper" to={achievement?`?tab=achievements&achievement=${challenge.id}`:`/challenges/${challenge.id}`}><span className={achievement?'':'grayscale opacity-50'}><ChallengeBadge challenge={challenge}/></span><span className="mt-3 text-sm font-medium">{achievement?challenge.badgeTitle:challenge.title}</span><span className="mt-1 text-xs text-muted">{achievement?achievementDate(achievement.completedAt):locked?<span className="inline-flex items-center gap-1"><LockKeyhole size={12} aria-hidden="true"/>Locked</span>:'Not earned'}</span></Link>;
 })}</div>
 {selected&&earned&&<Modal title={selected.badgeTitle} subtitle={`Earned ${achievementDate(earned.completedAt)}`} onClose={()=>{const next=new URLSearchParams(params);next.delete('achievement');setParams(next);}}><div className="flex flex-col items-center gap-5 text-center"><ChallengeBadge challenge={selected}/><p>{selected.mission}</p>{earned.feedItemId?<Link className="primary-button" to={`/feed/${earned.feedItemId}`}>View submission</Link>:<p className="text-sm text-muted">This submission is private or hidden from your feed.</p>}<Link className="secondary-button" to={`/challenges/${selected.id}`}>View challenge</Link></div></Modal>}
 </section>;
}

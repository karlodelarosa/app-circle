import { Link } from 'react-router-dom';
import { Award, ChevronRight, Users } from 'lucide-react';
import { useCircles } from '../AppContext';
import { useChallengeSchedule } from '../hooks/useChallengeSchedule';
import { useChallengeProgress } from '../hooks/useChallengeProgress';
import { challengeSummary } from '../services/challenges';
export function ChallengeProgressCards() {
 const {data}=useCircles();
 const schedule=useChallengeSchedule();
 const {progress,error,loading,reload}=useChallengeProgress(undefined,data?.group?.id);
 if(!schedule.enabled||!data?.currentUser.personId)return null;
 if(error)return <div className="paper-panel p-4 text-sm"><p>Progress could not be loaded.</p><button className="text-link mt-2" onClick={reload}>Try again</button></div>;
 if(loading)return <p role="status" className="paper-panel p-4 text-sm text-muted">Loading your journey…</p>;
 const featured=challengeSummary(schedule.challenges,schedule.now).featured;
 const count=progress?.circleCounts.find(row=>row.challengeId===featured?.id)?.count??0;
 return <div className="space-y-4"><Link className="paper-panel block p-5 hover:border-sage" to={`/members/${data.currentUser.personId}?tab=achievements`}><div className="flex items-center gap-3"><Award className="text-olive" size={22} aria-hidden="true"/><div className="flex-1"><h2 className="font-display text-xl">My journey</h2><p className="mt-1 text-xs text-muted">{progress?.earned??0} of {progress?.released??0} released challenges completed</p></div><ChevronRight size={16} aria-hidden="true"/></div><progress aria-label="My challenge journey" className="mt-4 h-2 w-full accent-olive" max={Math.max(progress?.released??0,1)} value={progress?.earned??0}/></Link>{featured&&data.group&&<Link className="paper-panel flex items-center gap-3 p-5 hover:border-sage" to={`/challenges/${featured.id}?circle=${data.group.id}`}><Users size={22} className="text-olive" aria-hidden="true"/><div className="flex-1"><h2 className="font-display text-xl">Our Circle this week</h2><p className="mt-1 text-xs text-muted">{count} {count===1?'member':'members'} completed</p></div><ChevronRight size={16} aria-hidden="true"/></Link>}</div>;
}

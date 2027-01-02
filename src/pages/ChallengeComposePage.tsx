import { useState } from 'react';
import { useCircles } from '../AppContext';
import { ChallengeCelebration } from '../components/ChallengeCelebration';
import type { ChallengeCompletion } from '../services/challengeCompletion';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChallengeRejectionNotice } from '../components/ChallengeRejectionNotice';
import { FeedComposer } from '../components/FeedComposer';
import { useChallengeSchedule } from '../hooks/useChallengeSchedule';
import { useChallengeContext } from '../hooks/useChallengeContext';
import { challengeState } from '../services/challenges';
export function ChallengeComposePage() {
  const { challengeId } = useParams();
  const navigate = useNavigate();
  const {data}=useCircles();
  const [completed,setCompleted]=useState<ChallengeCompletion>();
  const schedule = useChallengeSchedule();
  const {context,loading,error,refresh} = useChallengeContext(challengeId);
  const mission = schedule.challenges.find((entry) => entry.id === challengeId);
  const back = `/challenges/${challengeId}`;
  if (completed && mission && data?.currentUser.personId) return <ChallengeCelebration challenge={mission} personId={data.currentUser.personId} feedItemId={completed.feedItemId} onClose={()=>navigate(completed.feedItemId?`/feed/${completed.feedItemId}`:back)}/>;
  if (schedule.loading || loading) return <p role="status">Opening your challenge…</p>;
  if (schedule.error || error) return <div role="alert" className="paper-panel space-y-4 p-6"><p>{schedule.error || error}</p><button className="secondary-button" onClick={() => { refresh(); schedule.reload(); }}>Try again</button></div>;
  if (!schedule.enabled || !mission || challengeState(mission,schedule.now) === 'upcoming' || !context?.circles.length || context.completion) return <div className="paper-panel space-y-4 p-6"><h1 className="font-display text-3xl">{context?.completion ? 'You already shared this challenge' : 'Challenge sharing isn’t available'}</h1><p className="text-sm text-muted">{context?.completion?.suspended ? 'Your submission is under review.' : !context?.circles.length ? 'Join an active Circle to share your challenge story.' : 'Open the challenge to see its availability and your submission.'}</p><Link className="secondary-button" to={back}>Back to challenge</Link></div>;
  return <section className="mx-auto max-w-2xl"><h1 className="mb-5 font-display text-3xl">Share your challenge story</h1>{context.rejection && <div className="mb-5"><ChallengeRejectionNotice rejection={context.rejection} /></div>}<FeedComposer key={mission.id} challenge={{mission,circles:context.circles,now:schedule.now}} onCreated={() => {}} onPrayer={() => {}} onCancel={() => navigate(back)} onChallengeCreated={setCompleted} /></section>;
}

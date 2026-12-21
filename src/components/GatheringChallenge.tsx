import { useEffect,useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageSquare, Target } from 'lucide-react';
import { useCircles } from '../AppContext';
import { useChallengeSchedule } from '../hooks/useChallengeSchedule';
import { supabase } from '../lib/supabase';
import { ChallengeCircleProgress } from './ChallengeCircleProgress';
import type { Meeting } from '../types';
export function GatheringChallenge({meeting}:{meeting:Meeting}) {
 const {demoMode}=useCircles(); const schedule=useChallengeSchedule();
 const [association,setAssociation]=useState<{meetingId:string;challengeId:string;groupId?:string;icebreaker:string}|null>();
 const [failed,setFailed]=useState(false); const [attempt,setAttempt]=useState(0);
 useEffect(()=>{
  if(!schedule.enabled)return;
  let active=true;
  setFailed(false);
  void(async()=>{try{
   let value;
   if(demoMode||!supabase){const challenge=schedule.challenges.find(entry=>Date.parse(entry.startsAt)<=Date.parse(meeting.meetingDate)&&Date.parse(entry.endsAt)>Date.parse(meeting.meetingDate));value=challenge?{challengeId:challenge.id,groupId:meeting.groupId,icebreaker:challenge.icebreaker}:null;}
   else {const result=await supabase.rpc('get_circle_gathering_challenge',{p_gathering_id:meeting.id});if(result.error)throw result.error;value=result.data;}
   if(active)setAssociation(value?{...value,meetingId:meeting.id}:null);
  }catch{if(active)setFailed(true);}})();
  return()=>{active=false;};
 },[meeting.id,meeting.meetingDate,meeting.groupId,demoMode,schedule.enabled,schedule.challenges,attempt]);
 if(!schedule.enabled)return null;
 if(failed)return <div className="paper-panel p-4 text-sm"><p>Gathering challenge could not be loaded.</p><button className="text-link mt-2" onClick={()=>setAttempt(value=>value+1)}>Try again</button></div>;
 if(!association||association.meetingId!==meeting.id)return null;
 const challenge=schedule.challenges.find(entry=>entry.id===association.challengeId);if(!challenge)return null;
 return <section aria-label="Gathering weekly challenge" className="space-y-4"><div className="rounded-2xl border border-line bg-parchment p-5"><p className="flex items-center gap-2 text-xs font-medium text-olive"><Target size={18} aria-hidden="true"/>This gathering’s challenge</p><h2 className="mt-3 font-display text-2xl">{challenge.title}</h2><p className="mt-2 text-sm leading-6">{challenge.mission}</p>{association.groupId&&<ChallengeCircleProgress challengeId={challenge.id} circleId={association.groupId}/>}<Link className="secondary-button mt-3" to={`/challenges/${challenge.id}${association.groupId?`?circle=${association.groupId}`:''}`}>View Circle responses</Link></div><div className="rounded-2xl border border-line bg-parchment p-5"><h3 className="flex items-center gap-2 text-sm font-medium"><MessageSquare size={18} className="text-olive" aria-hidden="true"/>Icebreaker</h3><p className="mt-3 text-sm italic leading-6">“{association.icebreaker}”</p></div></section>;
}

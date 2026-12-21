import { useEffect, useState } from 'react';
import { useCircles } from '../AppContext';
import { useChallengeSchedule } from './useChallengeSchedule';
import { demoChallengeProgress } from '../lib/demoChallenges';
import { supabase } from '../lib/supabase';
import { getErrorMessage } from '../lib/errors';
import { loadChallengeProgress, type ChallengeProgress } from '../services/challengeProgress';
export function useChallengeProgress(personId?:string,circleId?:string) {
 const {data,demoMode}=useCircles();
 const schedule=useChallengeSchedule();
 const person=personId??data?.currentUser.personId;
 const key=`${data?.organization.id}:${person}:${circleId}:${demoMode}`;
 const [version,setVersion]=useState(0);
 const [result,setResult]=useState<{key:string;progress?:ChallengeProgress;error?:string}>();
 const reload=()=>setVersion(value=>value+1);
 useEffect(()=>{window.addEventListener('circles:challenge-change',reload);window.addEventListener('focus',reload);return()=>{window.removeEventListener('circles:challenge-change',reload);window.removeEventListener('focus',reload);};},[]);
 useEffect(()=>{
  if(!data || !person || !schedule.enabled) return;
  let active=true;
  void (async()=>{try {
   const progress=demoMode||!supabase?demoChallengeProgress(data.organization.id,person,circleId,schedule.now,schedule.challenges):await loadChallengeProgress(supabase,person,circleId);
   if(active)setResult({key,progress});
  } catch(cause){if(active)setResult({key,error:getErrorMessage(cause,'Challenge progress could not be loaded.')});}})();
  return()=>{active=false;};
 },[data,person,circleId,demoMode,key,version,schedule.enabled,schedule.now,schedule.challenges]);
 const current=result?.key===key?result:undefined;
 return {progress:current?.progress,error:current?.error,loading:!current&&schedule.enabled&&Boolean(person),reload};
}

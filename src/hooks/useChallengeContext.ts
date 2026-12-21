import { useEffect, useState } from 'react';
import { useCircles } from '../AppContext';
import { demoChallengeContext } from '../lib/demoChallenges';
import { getErrorMessage } from '../lib/errors';
import { supabase } from '../lib/supabase';
import { loadChallengeContext, type ChallengeContext } from '../services/challengeCompletion';
export function useChallengeContext(challengeId: string | undefined) {
  const { data, demoMode } = useCircles();
  const org = data?.organization.id;
  const person = data?.currentUser.personId;
  const key = `${org}:${person}:${challengeId}:${demoMode}`;
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<{key:string; context?:ChallengeContext; error?:string}>();
  const refresh = () => setVersion((value) => value + 1);
  useEffect(() => {
    window.addEventListener('circles:challenge-change',refresh); window.addEventListener('focus',refresh);
    return () => { window.removeEventListener('circles:challenge-change',refresh); window.removeEventListener('focus',refresh); };
  }, []);
  useEffect(() => {
    if (!data || !org || !challengeId) return;
    let cancelled = false;
    const load = async () => {
      try {
        const context = demoMode || !supabase
          ? demoChallengeContext(org,person,challengeId,data.groups.filter((circle) => circle.leaderId === person || circle.role === 'member').map(({id,name}) => ({id,name})))
          : await loadChallengeContext(supabase,challengeId);
        if (!cancelled) setState({key,context});
      } catch (cause) { if (!cancelled) setState({key,error:getErrorMessage(cause,'Challenge participation could not be loaded.')}); }
    };
    void load();
    return () => { cancelled=true; };
  }, [org,person,challengeId,demoMode,key,version,data]);
  const current = state?.key === key ? state : undefined;
  return {context:current?.context,error:current?.error,loading:!current,refresh};
}

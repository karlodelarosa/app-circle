import { Pencil } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { setDemoFeedPreference } from '../lib/demoFeedPreferences';
import { getErrorMessage } from '../lib/errors';
import { setFeedPersonallyHidden } from '../services/feed';
import type { ChallengeCompletion } from '../services/challengeCompletion';
export function ChallengeSubmissionButton({challengeId,completion,disabled,resubmit=false}:{challengeId:string;completion:ChallengeCompletion|null|undefined;disabled:boolean;resubmit?:boolean}) {
  const navigate = useNavigate();
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const open = async () => {
    setBusy(true); setError('');
    try {
      if (completion?.hiddenByMe && completion.feedItemId) {
        if (supabase) await setFeedPersonallyHidden(supabase,completion.feedItemId,false);
        else setDemoFeedPreference('hidden',completion.feedItemId,false);
        window.dispatchEvent(new Event('circles:challenge-change'));
      }
      navigate(completion?.feedItemId ? `/feed/${completion.feedItemId}` : `/challenges/${challengeId}/complete`);
    } catch (cause) { setError(getErrorMessage(cause,'Your submission could not be opened.')); }
    finally { setBusy(false); }
  };
  return <><button className="primary-button w-full" disabled={disabled || busy || Boolean(completion && !completion.feedItemId)} onClick={() => void open()} aria-describedby="challenge-availability"><Pencil size={18} aria-hidden="true" />{completion?.hiddenByMe ? 'Unhide my submission' : completion ? 'View my submission' : resubmit ? 'Submit again' : 'Complete challenge'}</button>{error && <p className="form-error mt-3" role="alert">{error}</p>}</>;
}

import { RotateCcw } from "lucide-react";
import type { ChallengeRejection } from "../services/challengeCompletion";

export function ChallengeRejectionNotice({ rejection }: { rejection: ChallengeRejection }) {
  return <section aria-labelledby="challenge-rejection-title" className="flex items-start gap-3 rounded-2xl border border-line bg-paper p-4">
    <RotateCcw size={20} className="mt-0.5 shrink-0 text-olive" aria-hidden="true" />
    <div className="min-w-0 text-sm leading-6">
      <h2 id="challenge-rejection-title" className="font-semibold">Your last submission wasn’t accepted</h2>
      <p className="mt-1 break-words">{rejection.reason}</p>
      {rejection.note && <p className="mt-1 whitespace-pre-wrap break-words text-muted">{rejection.note}</p>}
      <p className="mt-2 text-xs text-muted">Only you and your church’s administrators can see this. You can submit again.</p>
    </div>
  </section>;
}

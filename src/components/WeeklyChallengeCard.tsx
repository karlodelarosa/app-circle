import { ArrowRight, BookOpen, Camera, Heart, LockKeyhole, Megaphone, MessageCircle, Target, Users } from "lucide-react";
import { Link } from "react-router-dom";
import { useChallengeSchedule } from "../hooks/useChallengeSchedule";
import { challengeState, challengeSummary, formatChallengeDates } from "../services/challenges";
import type { WeeklyChallenge } from "../types/challenges";
import { ChallengeCircleProgress } from "./ChallengeCircleProgress";
import "./weekly-challenges.css";

export function ChallengeBadge({ challenge }: { challenge: WeeklyChallenge }) {
  const Icon = { hello: Megaphone, faith: MessageCircle, word: BookOpen, leaders: Users, gratitude: Heart }[challenge.badgeKey];
  return <span className="challenge-badge" aria-hidden="true"><Icon size={32} strokeWidth={1.5} /></span>;
}

export function ChallengeArtwork({ challenge }: { challenge: WeeklyChallenge }) {
  const Icon = challenge.requiresPhoto ? Camera : { hello: Megaphone, faith: MessageCircle, word: BookOpen, leaders: Users, gratitude: Heart }[challenge.badgeKey];
  return <div className="challenge-artwork" aria-hidden="true">
    <span className="challenge-photo challenge-photo-back" />
    <span className="challenge-photo"><span><Icon strokeWidth={1.25} /></span></span>
  </div>;
}

export function ChallengeWeek({ challenge }: { challenge: WeeklyChallenge }) {
  return <p className="text-xs font-medium uppercase tracking-wide">Week {String(challenge.week).padStart(2, "0")} <span className="px-1 text-olive" aria-hidden="true">·</span> {formatChallengeDates(challenge)}</p>;
}

export function WeeklyChallengeCard({ challenge, now }: { challenge: WeeklyChallenge; now: number }) {
  const state = challengeState(challenge, now);
  return <Link to={`/challenges/${challenge.id}`} className="challenge-banner group block">
    <div className="challenge-banner-body relative z-[1] flex items-start justify-between gap-2 p-5 sm:p-7">
      <div className="min-w-0 max-w-sm">
        <p className="home-challenge-label font-display"><Target size={21} aria-hidden="true" />This Week’s Challenge</p>
        <ChallengeWeek challenge={challenge} />
        <h2 className="mt-4 font-display text-3xl leading-tight sm:text-4xl">{challenge.title}</h2>
        <p className="mt-2 text-sm leading-6">{challenge.mission}</p>
      </div>
      <ChallengeArtwork challenge={challenge} />
    </div>
    <div className="challenge-banner-footer relative z-[1] m-3 mt-4 flex flex-wrap items-center justify-between gap-3 p-3 sm:m-4 sm:mt-5">
      <span className="inline-flex items-center gap-2 text-xs font-medium text-olive">
        {state === "upcoming" ? <LockKeyhole size={15} aria-hidden="true" /> : <Target size={15} aria-hidden="true" />}
        {state === "upcoming" ? "Upcoming challenge" : state === "past" ? "Catch up anytime" : "This week’s challenge"}
      </span>
      <span className="inline-flex min-h-10 items-center gap-3 rounded-full bg-olive px-4 py-2 text-xs font-medium text-paper group-hover:bg-ink">
        {state === "upcoming" ? "Preview challenge" : "View challenge"}<ArrowRight size={15} aria-hidden="true" />
      </span>
    </div>
  </Link>;
}

export function HomeChallengeCard() {
  const { challenges, enabled, loading, error, reload, now } = useChallengeSchedule();
  if (loading) return <div className="paper-panel mb-5 p-5 text-sm text-muted" role="status">Loading challenges…</div>;
  if (error) return <div className="paper-panel mb-5 flex flex-wrap items-center justify-between gap-3 p-4" role="status"><p className="text-sm text-muted">Weekly challenges could not be loaded.</p><button className="secondary-button" onClick={reload}>Try again</button></div>;
  if (!enabled) return null;
  const { featured, finished } = challengeSummary(challenges, now);
  if (!featured) return null;
  return <div className="home-challenge mb-5">
    <WeeklyChallengeCard challenge={featured} now={now} />
    <div className="mt-2 px-1"><ChallengeCircleProgress challengeId={featured.id}/></div>
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-muted">
      <p>{finished ? "More challenges coming soon" : "Small steps. Shared stories. Grow together."}</p>
      <Link className="inline-flex min-h-10 items-center gap-1 font-medium text-olive hover:underline" to="/challenges">All challenges<ArrowRight size={13} aria-hidden="true" /></Link>
    </div>
  </div>;
}

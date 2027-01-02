import { ArrowLeft, ArrowRight, Award, BookOpen, CalendarDays, LockKeyhole, Target } from "lucide-react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ChallengeArtwork, ChallengeBadge, ChallengeWeek, WeeklyChallengeCard } from "../components/WeeklyChallengeCard";
import { useChallengeContext } from "../hooks/useChallengeContext";
import { ChallengeSubmissionButton } from "../components/ChallengeSubmissionButton";
import { ChallengeRejectionNotice } from "../components/ChallengeRejectionNotice";
import { ChallengeCircleProgress } from "../components/ChallengeCircleProgress";
import { FeedCard } from "../components/FeedCard";
import { useChallengeSchedule } from "../hooks/useChallengeSchedule";
import { challengeState, challengeSummary, formatChallengeDates } from "../services/challenges";

function ScheduleState() {
  const { loading, error, enabled, reload } = useChallengeSchedule();
  if (loading) return <div className="paper-panel p-8 text-sm text-muted" role="status">Loading challenges…</div>;
  if (error) return <div className="paper-panel space-y-4 p-6" role="alert"><p>{error}</p><button className="secondary-button" onClick={reload}>Try again</button></div>;
  return <div className="paper-panel p-8 text-center"><Target className="mx-auto text-olive" aria-hidden="true" /><h1 className="mt-4 font-display text-3xl">{enabled ? "Your Circle’s next adventure is coming" : "Challenges aren’t available yet"}</h1><p className="mt-3 text-sm leading-6 text-muted">{enabled ? "Check back for a new weekly mission to share with your Circle." : "Your organization hasn’t opened weekly challenges. Check back soon."}</p><Link className="secondary-button mt-5" to="/">Back to community</Link></div>;
}

export function ChallengesPage() {
  const { loading, error, enabled, challenges, now } = useChallengeSchedule();
  if (loading || error || !enabled || !challenges.length) return <ScheduleState />;
  const { featured, released, finished } = challengeSummary(challenges, now);
  return <div className="mx-auto max-w-3xl">
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div><p className="page-kicker">Grow together</p><h1 className="mt-2 font-display text-4xl sm:text-5xl">Weekly challenges</h1><p className="mt-3 max-w-lg text-sm leading-6 text-muted">One small mission. A story to share. Something to bring into your next Circle gathering.</p></div>
      <span className="rounded-full border border-line bg-paper px-3 py-2 text-xs text-muted">{released} of {challenges.length} challenges released</span>
    </header>
    {featured && <WeeklyChallengeCard challenge={featured} now={now} />}
    {finished && <p className="mt-5 rounded-2xl bg-sage/20 p-4 text-center text-sm text-olive">More challenges coming soon</p>}
    <section className="mt-8" aria-labelledby="challenge-schedule-title">
      <h2 id="challenge-schedule-title" className="font-display text-2xl">Our first five weeks</h2>
      <p className="mt-2 text-xs text-muted">New missions open Mondays, Manila time. Past missions stay available for catch-up.</p>
      <ol className="paper-panel mt-4 divide-y divide-line overflow-hidden">
        {[...challenges].sort((a, b) => a.week - b.week).filter((challenge) => challenge.id !== featured?.id).map((challenge) => {
          const state = challengeState(challenge, now);
          return <li key={challenge.id}><Link to={`/challenges/${challenge.id}`} className="flex min-h-24 items-center gap-4 p-4 transition-colors hover:bg-parchment sm:p-5">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-sage/20 text-olive">{state === "upcoming" ? <LockKeyhole size={19} aria-hidden="true" /> : <Target size={19} aria-hidden="true" />}</span>
            <div className="min-w-0 flex-1"><p className="text-xs text-muted">Week {String(challenge.week).padStart(2, "0")} · {formatChallengeDates(challenge)}</p><h3 className="mt-1 font-display text-xl">{challenge.title}</h3><p className="mt-1 text-xs text-olive">{state === "upcoming" ? "Locked · Preview mission" : "Past challenge · Catch up anytime"}</p></div>
            <ArrowRight className="shrink-0 text-olive" size={17} aria-hidden="true" />
          </Link></li>;
        })}
      </ol>
    </section>
  </div>;
}

export function ChallengeDetailPage() {
  const { challengeId } = useParams();
  const [params]=useSearchParams();
  const filterCircle=params.get("circle");
  const { context, loading: contextLoading, error: contextError, refresh } = useChallengeContext(challengeId);
  const { loading, error, enabled, challenges, now } = useChallengeSchedule();
  if (loading || error || !enabled) return <ScheduleState />;
  const challenge = challenges.find((item) => item.id === challengeId);
  if (!challenge) return <div className="paper-panel p-8 text-center"><h1 className="font-display text-3xl">Challenge unavailable</h1><p className="mt-3 text-sm text-muted">This mission may no longer be available to your organization.</p><Link className="secondary-button mt-5" to="/challenges">View challenges</Link></div>;
  const state = challengeState(challenge, now);
  const opens = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", month: "short", day: "numeric", year: "numeric" }).format(new Date(challenge.startsAt));
  return <article className="mx-auto max-w-2xl">
    <Link to="/challenges" className="mb-5 inline-flex min-h-11 items-center gap-3 text-sm font-medium text-olive hover:underline"><ArrowLeft size={18} aria-hidden="true" />Weekly challenges</Link>
    {context?.rejection && !context.completion && <div className="mb-4"><ChallengeRejectionNotice rejection={context.rejection} /></div>}
    <div className="paper-panel overflow-hidden shadow-sm">
      <header className="bg-parchment/50 p-5 sm:p-7">
        <div className="flex items-start justify-between gap-3"><div className="min-w-0"><ChallengeWeek challenge={challenge} /><h1 className="mt-4 font-display text-4xl leading-tight sm:text-5xl">{challenge.title}</h1><p className="mt-3 max-w-md text-sm leading-6">{challenge.mission}</p></div><ChallengeArtwork challenge={challenge} /></div>
        <div className="mt-6 flex items-start gap-3 rounded-2xl border border-line bg-paper p-4"><Target size={21} className="mt-0.5 shrink-0 text-olive" aria-hidden="true" /><div><p className="text-xs font-semibold">Your status</p><p className="mt-1 text-sm text-olive">{state === "upcoming" ? "Locked · Upcoming challenge" : context?.completion ? context.completion.suspended ? "Submission under review" : context.completion.late ? "Completed later" : "Completed" : context?.rejection ? "Needs another try" : "Not completed"}</p></div></div>
      </header>
      <div className="px-5 pb-6 sm:px-7">
        <ChallengeCircleProgress challengeId={challenge.id} circleId={filterCircle??undefined}/>
        <section className="flex gap-3 border-b border-line py-6" aria-labelledby="challenge-mission-title"><BookOpen size={21} className="mt-1 shrink-0 text-olive" aria-hidden="true" /><div className="min-w-0"><h2 id="challenge-mission-title" className="font-display text-2xl">Mission details</h2><ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6">{challenge.details.map((detail) => <li key={detail}>{detail}</li>)}</ul>{challenge.bibleReference && <Link className="secondary-button mt-4" to={`/bible?book=${challenge.bibleReference.book}&chapter=${challenge.bibleReference.chapter}`}><BookOpen size={16} aria-hidden="true" />Read {challenge.bibleReference.label}<ArrowRight size={15} aria-hidden="true" /></Link>}</div></section>
        <section className="flex items-center gap-3 pt-6" aria-labelledby="challenge-achievement-title"><Award size={21} className="shrink-0 self-start text-olive" aria-hidden="true" /><div className="min-w-0 flex-1"><h2 id="challenge-achievement-title" className="font-display text-2xl">Achievement</h2><p className="mt-2 font-display text-xl">{challenge.badgeTitle}</p><p className="mt-1 text-xs leading-5 text-muted">Awarded when you complete this challenge.</p></div><ChallengeBadge challenge={challenge} /></section>
      </div>
    </div>
    <div className="mt-5">
      <ChallengeSubmissionButton challengeId={challenge.id} completion={context?.completion} resubmit={Boolean(context?.rejection)} disabled={state === "upcoming" || contextLoading || Boolean(contextError) || Boolean(context?.completion?.suspended) || (!context?.completion && !context?.circles.length)} />
      {contextError && <div role="alert" className="mt-3 text-sm"><p>{contextError}</p><button className="secondary-button mt-2" onClick={refresh}>Try again</button></div>}
      <p id="challenge-availability" className="mt-3 flex items-center justify-center gap-2 text-center text-xs leading-5 text-muted"><CalendarDays size={14} className="shrink-0" aria-hidden="true" />{state === "upcoming" ? `Opens ${opens} · Manila time` : contextLoading ? "Loading participation…" : context?.completion?.suspended ? "A leader is reviewing your submission." : !context?.circles.length ? "Join an active Circle to share your challenge story." : context?.completion && !context.completion.feedItemId ? "This submission is no longer visible to your account." : context?.completion?.hiddenByMe ? "You hid this story. Open it to show it again." : context?.completion ? "Your story is part of this challenge." : "Share your story to complete this challenge."}</p>
      {state === "past" && <p className="mt-2 text-center text-xs text-olive">Past challenge · Catch up anytime</p>}
    </div>
    {Boolean(context?.submissions.length) && <section className="mt-8 space-y-5" aria-labelledby="challenge-stories-title"><div><h2 id="challenge-stories-title" className="font-display text-3xl">Recent challenge stories</h2><p className="mt-2 text-xs text-muted">The latest 50 stories shared with you.</p></div>{context!.submissions.filter(item=>!filterCircle||(item.challengeCircleId??item.groupId)===filterCircle).map((item) => <FeedCard key={item.id} item={item} onUpdate={refresh} onRemove={refresh} />)}</section>}
  </article>;
}

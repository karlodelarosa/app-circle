import { ArrowRight, Check, Gift, LockKeyhole } from "lucide-react";
import { Link } from "react-router-dom";
import { useChallengeProgress } from "../hooks/useChallengeProgress";
import { useChallengeSchedule } from "../hooks/useChallengeSchedule";
import { formatDate } from "../lib/format";
import { challengeState, challengeSummary, formatChallengeDates } from "../services/challenges";
import type { MemberGrowth } from "../services/memberGrowth";
import type { CommunityFeedItem } from "../types";
import { ChallengeBadge } from "./WeeklyChallengeCard";
import "./profile.css";

function LevelBadge() {
  return <svg className="profile-level-badge" viewBox="0 0 120 124" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="level-gold" x1="24" y1="10" x2="96" y2="104" gradientUnits="userSpaceOnUse"><stop stopColor="#f8dfae" /><stop offset=".5" stopColor="#dfb272" /><stop offset="1" stopColor="#c08d4c" /></linearGradient>
      <linearGradient id="level-green" x1="60" y1="20" x2="60" y2="94" gradientUnits="userSpaceOnUse"><stop stopColor="#66703f" /><stop offset="1" stopColor="#414b29" /></linearGradient>
    </defs>
    <path d="M34 76v42l13-7 13 7V84Zm52 0v42l-13-7-13 7V84Z" fill="#c4925a" />
    <path d="M34 84l26 16 26-16v8l-26 17-26-17Z" fill="#8a6336" opacity=".45" />
    <path d="M60 10 97 31v45L60 97 23 76V31Z" fill="url(#level-gold)" stroke="url(#level-gold)" strokeWidth="7" strokeLinejoin="round" />
    <path d="M60 19 89 35.5v36L60 88 31 71.5v-36Z" fill="url(#level-green)" stroke="#b98848" strokeWidth="2" strokeLinejoin="round" />
    <path d="M60 71V56" stroke="#efcf98" strokeWidth="3" strokeLinecap="round" />
    <path d="M59 58C46 59 41 52 41 41c12 0 19 6 18 17Zm2-3c-1-11 6-18 18-18 0 11-6 19-18 18Z" fill="#efcf98" />
    <path d="m14 27-8-5m13-6-5-7m92 18 8-5m-13-6 5-7" stroke="#dfb272" strokeWidth="2" strokeLinecap="round" />
  </svg>;
}

type OwnGrowth = NonNullable<MemberGrowth["own"]>;

export function ProfileLevelCard({ growth: { level, title, own } }: { growth: MemberGrowth }) {
  return <section className="profile-level-card" aria-labelledby="profile-level-title">
    <div className="min-w-0 flex-1">
      <h2 id="profile-level-title" className="font-display">Level {level}</h2>
      <p className="profile-level-name">{title}</p>
      {own && <>
        <div className="profile-level-scale"><span>{own.xp}{own.nextLevel ? ` / ${own.nextLevel.xpRequired}` : ""} XP</span><span>{own.nextLevel ? `Lv. ${own.nextLevel.level}` : "Highest level"}</span></div>
        <progress className="profile-progress profile-progress-gold" aria-label={own.nextLevel ? `Progress to level ${own.nextLevel.level}` : "Highest level reached"} max={own.nextLevel?.xpRequired ?? 1} value={own.nextLevel ? own.xp : 1} />
      </>}
    </div>
    <LevelBadge />
  </section>;
}

export function ProfileMilestoneCard({ level, own, onOpenTab }: { level: number; own: OwnGrowth; onOpenTab: () => void }) {
  const next = own.rewards.find((reward) => reward.level > level);
  if (!next) return null;
  return <section className="profile-milestone" aria-labelledby="profile-milestone-title">
    <h2 id="profile-milestone-title" className="font-display">Milestone Rewards</h2>
    <span className="profile-milestone-divider" aria-hidden="true" />
    <span className="profile-gift" aria-hidden="true"><Gift strokeWidth={1.75} /></span>
    <div className="min-w-0 flex-1">
      <p className="profile-small">Next Reward</p>
      <p className="profile-milestone-level font-display">{next.title}</p>
      <p className="profile-small">Keep going to unlock it.</p>
    </div>
    <Link to="?tab=rewards" className="profile-arrow" aria-label="View milestone rewards" onClick={onOpenTab}><ArrowRight aria-hidden="true" /></Link>
  </section>;
}

export function ProfileChallenges({ personId, onOpenTab }: { personId: string; onOpenTab: () => void }) {
  const { challenges, enabled, now } = useChallengeSchedule();
  const { progress, error } = useChallengeProgress(personId);
  const { featured } = challengeSummary(challenges, now);
  if (!enabled || !featured) return null;
  // Five badges around the current week, so later challenges are not left out.
  const first = Math.max(0, Math.min(challenges.indexOf(featured) - 2, challenges.length - 5));
  return <>
    <section aria-labelledby="profile-achievements-title">
      <div className="flex items-center justify-between gap-4 px-1 sm:px-3">
        <h2 id="profile-achievements-title" className="font-display text-2xl sm:text-4xl">Achievements</h2>
        <Link to="?tab=achievements" className="inline-flex min-h-11 items-center gap-2 text-sm font-medium hover:underline" aria-label="View all achievements" onClick={onOpenTab}>View all<ArrowRight size={17} aria-hidden="true" /></Link>
      </div>
      <ul className="profile-badges">{challenges.slice(first, first + 5).map((challenge) => {
        const earned = progress?.achievements.some((entry) => entry.challengeId === challenge.id);
        const locked = challengeState(challenge, now) === "upcoming";
        return <li key={challenge.id}><Link to={earned ? `?tab=achievements&achievement=${challenge.id}` : `/challenges/${challenge.id}`}>
          <span className={`profile-badge ${earned ? "profile-badge-earned" : ""}`}><ChallengeBadge challenge={challenge} />{earned && <span className="profile-badge-check" aria-hidden="true"><Check strokeWidth={2.5} /></span>}</span>
          <strong>{challenge.title}</strong>
          <span className="profile-badge-status">{earned ? "Completed" : locked ? <><LockKeyhole aria-hidden="true" />Locked</> : progress ? "Not earned" : ""}</span>
        </Link></li>;
      })}</ul>
    </section>
    <section className="profile-weekly" aria-labelledby="profile-weekly-title">
      <span className="profile-target" aria-hidden="true" />
      <div className="profile-weekly-body">
        <h2 id="profile-weekly-title" className="font-display">Weekly Challenge</h2>
        <p className="profile-small">Week {String(featured.week).padStart(2, "0")} · {formatChallengeDates(featured)}</p>
        <p className="profile-weekly-count font-display">{progress ? `${progress.earned} of ${progress.released} Completed` : error ? "Progress unavailable" : "Loading progress…"}</p>
        <progress className="profile-progress" aria-label="Weekly challenges completed" max={Math.max(progress?.released ?? 0, 1)} value={progress?.earned ?? 0} />
      </div>
      <div className="profile-weekly-art" aria-hidden="true" />
      <Link to={`/challenges/${featured.id}`} className="profile-arrow profile-arrow-light" aria-label="View weekly challenge"><ArrowRight aria-hidden="true" /></Link>
    </section>
  </>;
}

export function ProfileRewards({ level, own }: { level: number; own: OwnGrowth }) {
  return <section aria-labelledby="profile-rewards-title">
    <h2 id="profile-rewards-title" className="font-display text-2xl">Milestone rewards</h2>
    <ul className="mt-4 grid gap-3 sm:grid-cols-2">{own.rewards.map((reward) => {
      const unlocked = reward.level <= level;
      return <li key={reward.level} className="paper-panel flex items-center gap-4 p-4">
        <span className={`profile-gift ${unlocked ? "" : "grayscale"}`} aria-hidden="true"><Gift strokeWidth={1.75} /></span>
        <div className="min-w-0 flex-1"><h3 className="font-display text-xl">{reward.title}</h3><p className="text-xs text-muted">{reward.description}</p></div>
        <span className="inline-flex items-center gap-1 text-xs text-muted">{unlocked ? <Check size={14} aria-hidden="true" /> : <LockKeyhole size={14} aria-hidden="true" />}{unlocked ? "Unlocked" : "Locked"}</span>
      </li>;
    })}</ul>
  </section>;
}

export function ProfileActivityLog({ items }: { items: CommunityFeedItem[] }) {
  return <section aria-labelledby="profile-activity-title">
    <h2 id="profile-activity-title" className="font-display text-2xl">Activity log</h2>
    {items.length ? <ol className="paper-panel mt-4 divide-y divide-line px-5">{items.map((item) => <li key={item.id}>
      <Link to={`/feed/${item.id}`} className="flex min-h-14 flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 text-sm hover:text-olive">
        <span className="min-w-0 flex-1 truncate"><span className="font-medium capitalize">{item.type.replaceAll("_", " ")}</span>{(item.title || item.body) && <span className="text-muted"> · {item.title || item.body}</span>}</span>
        <time className="text-xs text-muted" dateTime={item.createdAt}>{formatDate(item.createdAt, { month: "short", day: "numeric", year: "numeric" })}</time>
      </Link>
    </li>)}</ol> : <p className="paper-panel mt-4 p-8 text-center text-sm text-muted">No recent activity is visible to you.</p>}
  </section>;
}

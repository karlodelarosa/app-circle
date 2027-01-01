import { Gift, Pencil, Plus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useCircles } from "../AppContext";
import {
  demoRewards,
  enjoyDemoReward,
  saveDemoReward,
} from "../lib/demoRewards";
import { getErrorMessage } from "../lib/errors";
import { GROWTH_EVENT } from "../lib/growthEvents";
import { supabase } from "../lib/supabase";
import {
  enjoyReward,
  loadRewards,
  savePersonalReward,
  type MemberRewards as Rewards,
  type RewardInput,
  type RewardRule,
} from "../services/rewards";
import { RewardSetup } from "./RewardSetup";

export function MemberRewards({ level }: { level: number }) {
  const { data, demoMode } = useCircles();
  const org = data?.organization.id;
  const person = data?.currentUser.personId;
  const [snapshot, setSnapshot] = useState<{
    org: string;
    person: string;
    data: Rewards;
  }>();
  const rewards =
    snapshot && snapshot.org === org && snapshot.person === person
      ? snapshot.data
      : undefined;
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<{ editing: RewardRule | null } | null>(
    null,
  );
  const load = useCallback(async () => {
    if (!org || !person) return;
    setLoading(true);
    try {
      const result =
        demoMode || !supabase
          ? demoRewards(org, person, level)
          : await loadRewards(supabase, org);
      setSnapshot({ org, person, data: result });
      setError("");
    } catch (cause) {
      setError(
        getErrorMessage(
          cause,
          "Could not load your rewards. Please try again.",
        ),
      );
    } finally {
      setLoading(false);
    }
  }, [org, person, level, demoMode]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    const refresh = () => {
      void load();
    };
    const events = ["focus", GROWTH_EVENT, "circles:challenge-change"];
    events.forEach((event) => window.addEventListener(event, refresh));
    return () =>
      events.forEach((event) => window.removeEventListener(event, refresh));
  }, [load]);
  const save = async (input: RewardInput, id?: string) => {
    if (!org || !person || !rewards)
      throw new Error("Sign in to set a reward.");
    if (demoMode || !supabase)
      saveDemoReward(org, person, rewards.level, input, id);
    else await savePersonalReward(supabase, org, input, id ?? null);
    await load();
  };
  const change = async (operation: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await operation();
      await load();
    } catch (cause) {
      setError(
        getErrorMessage(cause, "Could not update your reward. Try again."),
      );
    } finally {
      setBusy(false);
    }
  };
  const canCreate =
    rewards?.enabled &&
    rewards.personal_enabled &&
    rewards.levels.some((target) => target > rewards.level);
  const ready =
    rewards?.earned.filter((entry) => entry.personal && !entry.enjoyed_at) ??
    [];
  const enjoyed =
    rewards?.earned.filter((entry) => entry.personal && entry.enjoyed_at) ?? [];
  return (
    <section aria-labelledby="profile-rewards-title" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="profile-rewards-title" className="font-display text-2xl">
            Milestone rewards
          </h2>
          <p className="mt-1 text-sm text-muted">
            Your own treats and level milestones. Personal rewards do not spend
            shop points.
          </p>
        </div>
        <button
          type="button"
          className="primary-button"
          disabled={!canCreate || loading || busy || Boolean(error)}
          onClick={() => setDialog({ editing: null })}
        >
          <Plus size={16} aria-hidden="true" />
          Set a personal reward
        </button>
      </div>
      {loading && (
        <p role="status" className="text-sm text-muted">
          Loading your rewards…
        </p>
      )}
      {error && (
        <div className="paper-panel flex flex-wrap items-center gap-3 p-4">
          <p role="alert" className="form-error">
            {error}
          </p>
          <button className="text-button" onClick={() => void load()}>
            Try again
          </button>
        </div>
      )}
      {rewards && (
        <>
          {!rewards.enabled && (
            <p className="paper-panel p-4 text-sm text-muted">
              Levels and rewards are paused for your organization. Your earned
              rewards are still here.
            </p>
          )}
          {!rewards.personal_enabled && (
            <p className="text-sm text-muted">
              Personal reward setup is turned off by your organization. Your
              saved and earned rewards are kept.
            </p>
          )}
          {rewards.enabled &&
            !rewards.levels.some((target) => target > rewards.level) && (
              <p className="text-sm text-muted">
                You’ve reached the highest configured level. Enjoy what you’ve
                earned.
              </p>
            )}
          <div className="space-y-3">
            <h3 className="font-display text-xl">Ready to enjoy</h3>
            {ready.length ? (
              <ul
                aria-label="Ready rewards"
                className="grid gap-3 sm:grid-cols-2"
              >
                {ready.map((entry) => (
                  <li key={entry.id} className="paper-panel space-y-3 p-4">
                    <div className="flex items-start gap-3">
                      <Gift
                        className="shrink-0 text-olive"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <h4 className="break-words font-medium">
                          {entry.title}
                        </h4>
                        <p className="text-xs text-muted">
                          {entry.personal
                            ? "Just for you"
                            : "Level recognition"}{" "}
                          · Level {entry.level}
                        </p>
                        {entry.description && (
                          <p className="mt-1 break-words text-sm text-muted">
                            {entry.description}
                          </p>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={busy || loading}
                      aria-label={`Mark ${entry.title} as enjoyed`}
                      onClick={() =>
                        void change(async () => {
                          if (!org || !person) return;
                          if (demoMode || !supabase)
                            enjoyDemoReward(org, person, entry.id);
                          else await enjoyReward(supabase, org, entry.id);
                        })
                      }
                    >
                      Mark as enjoyed
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="paper-panel p-4 text-sm text-muted">
                Your next reward is something to work toward. Earned rewards
                will appear here.
              </p>
            )}
          </div>
          <div className="space-y-3">
            <h3 className="font-display text-xl">Upcoming</h3>
            {rewards.rules.length ? (
              <ul
                aria-label="Reward rules"
                className="grid gap-3 sm:grid-cols-2"
              >
                {rewards.rules.map((rule) => {
                  const next = rule.targets.find(
                    (target) =>
                      target >
                      Math.max(
                        rewards.level,
                        rule.highest_level ?? rule.start_level,
                      ),
                  );
                  return (
                    <li key={rule.id} className="paper-panel space-y-3 p-4">
                      <div>
                        <p className="text-xs text-muted">
                          {rule.personal ? "Just for you" : "Level recognition"}
                        </p>
                        <h4 className="mt-1 break-words font-medium">
                          {rule.title}
                        </h4>
                        {rule.description && (
                          <p className="mt-1 break-words text-sm text-muted">
                            {rule.description}
                          </p>
                        )}
                        <p className="mt-2 text-sm">
                          {rule.active
                            ? next
                              ? `Next: level ${next}`
                              : "All configured targets reached"
                            : "Paused"}
                        </p>
                        <p className="text-xs text-muted">
                          {rule.kind === "interval"
                            ? `Every ${rule.value} ${rule.value === 1 ? "level" : "levels"} gained`
                            : `Milestone: level ${rule.value}`}
                        </p>
                      </div>
                      {rule.active && next && (
                        <progress
                          className="profile-progress w-full"
                          aria-label={`Progress toward ${rule.title}`}
                          max={next - rule.start_level}
                          value={Math.max(0, rewards.level - rule.start_level)}
                        />
                      )}
                      {rule.personal &&
                        rewards.personal_enabled &&
                        rewards.enabled && (
                          <div className="flex flex-wrap gap-3">
                            <button
                              type="button"
                              className="text-button"
                              disabled={busy || loading || !canCreate}
                              aria-label={`Edit ${rule.title}`}
                              onClick={() => setDialog({ editing: rule })}
                            >
                              <Pencil size={14} aria-hidden="true" />
                              Edit
                            </button>
                            <button
                              type="button"
                              className="text-button"
                              disabled={
                                busy || loading || (!rule.active && !next)
                              }
                              aria-label={`${rule.active ? "Pause" : "Resume"} ${rule.title}`}
                              onClick={() =>
                                void change(() =>
                                  save(
                                    { ...rule, active: !rule.active },
                                    rule.id,
                                  ),
                                )
                              }
                            >
                              {rule.active ? "Pause" : "Resume"}
                            </button>
                          </div>
                        )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="paper-panel p-4 text-sm text-muted">
                Set a personal reward, such as buying a book or taking a break,
                for your next few levels.
              </p>
            )}
          </div>
          {enjoyed.length > 0 && (
            <details className="paper-panel p-4">
              <summary className="cursor-pointer text-sm font-medium">
                Enjoyed rewards · {enjoyed.length}
              </summary>
              <ul className="mt-3 divide-y divide-line">
                {enjoyed.map((entry) => (
                  <li key={entry.id} className="py-3">
                    <p className="break-words text-sm font-medium">
                      {entry.title}
                    </p>
                    <p className="text-xs text-muted">
                      Level {entry.level} · Enjoyed
                    </p>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
      {dialog && rewards && (
        <RewardSetup
          level={rewards.level}
          levels={rewards.levels}
          editing={dialog.editing}
          onClose={() => setDialog(null)}
          onSave={(input) => save(input, dialog.editing?.id)}
        />
      )}
    </section>
  );
}

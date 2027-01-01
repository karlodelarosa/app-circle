import { useState } from "react";
import { Modal } from "./Modal";
import {
  rewardPayload,
  rewardTargets,
  type RewardInput,
  type RewardRule,
} from "../services/rewards";

export function RewardSetup({
  level,
  levels,
  editing,
  onClose,
  onSave,
}: {
  level: number;
  levels: number[];
  editing: RewardRule | null;
  onClose: () => void;
  onSave: (input: RewardInput) => Promise<void>;
}) {
  const [input, setInput] = useState<RewardInput>(
    editing ?? {
      title: "",
      description: "",
      kind: "interval",
      value: 1,
      active: true,
    },
  );
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const targets = rewardTargets(input, level, levels);
  const update = <K extends keyof RewardInput>(key: K, value: RewardInput[K]) =>
    setInput((previous) => ({ ...previous, [key]: value }));
  const future = levels.filter((target) => target > level);
  return (
    <Modal
      title={editing ? "Edit your reward" : "Something to look forward to"}
      subtitle={`Step ${step + 1} of 3 · ${["Choose your treat", "Choose when it unlocks", "Review your reward"][step]}`}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form
        className="space-y-5"
        onSubmit={async (event) => {
          event.preventDefault();
          setError("");
          try {
            const parsed = rewardPayload(input);
            if (!targets.length && parsed.active)
              throw new Error(
                "Choose a future target within your current level ladder.",
              );
            if (step < 2) {
              setStep((previous) => previous + 1);
              return;
            }
            setBusy(true);
            await onSave(parsed);
            onClose();
          } catch (cause) {
            setError(
              (cause as { message?: string }).message ||
                "Could not save your reward. Try again.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <fieldset disabled={busy} className="space-y-4">
          {step === 0 && (
            <>
              <label className="field-label">
                What would you like to treat yourself to?
                <input
                  className="field"
                  required
                  maxLength={80}
                  placeholder="A new book, a gaming break…"
                  value={input.title}
                  onChange={(e) => update("title", e.target.value)}
                />
              </label>
              <label className="field-label">
                Notes (optional)
                <textarea
                  className="field"
                  maxLength={300}
                  rows={3}
                  value={input.description}
                  onChange={(e) => update("description", e.target.value)}
                />
              </label>
              <p className="text-sm text-muted">
                Just for you. Your reward and its history stay private.
              </p>
            </>
          )}
          {step === 1 && (
            <>
              <label className="field-label">
                When does it unlock?
                <select
                  className="field"
                  value={input.kind}
                  onChange={(e) => {
                    update("kind", e.target.value as RewardInput["kind"]);
                    update(
                      "value",
                      e.target.value === "milestone"
                        ? (future[0] ?? level + 1)
                        : 1,
                    );
                  }}
                >
                  <option value="interval">Repeat every N levels</option>
                  <option value="milestone">At a specific milestone</option>
                </select>
              </label>
              {input.kind === "interval" ? (
                <label className="field-label">
                  Levels between rewards
                  <input
                    className="field"
                    type="number"
                    min={1}
                    max={Math.max(...levels) - level}
                    required
                    value={Number.isNaN(input.value) ? "" : input.value}
                    onChange={(e) => update("value", e.target.valueAsNumber)}
                  />
                </label>
              ) : (
                <label className="field-label">
                  Milestone level
                  <select
                    className="field"
                    value={input.value}
                    onChange={(e) => update("value", Number(e.target.value))}
                  >
                    {future.map((target) => (
                      <option key={target} value={target}>
                        Level {target}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <p
                className="rounded-lg bg-parchment p-3 text-sm"
                aria-live="polite"
              >
                You’re at level {level}.{" "}
                {targets.length
                  ? `Your next rewards are at ${targets.map((target) => `level ${target}`).join(", ")}.`
                  : "No future levels match this rule."}
              </p>
            </>
          )}
          {step === 2 && (
            <div className="paper-panel space-y-3 p-4">
              <h3 className="font-display text-2xl">{input.title}</h3>
              {input.description && (
                <p className="text-sm text-muted">{input.description}</p>
              )}
              <p className="text-sm">
                {input.kind === "interval"
                  ? `Every ${input.value} ${input.value === 1 ? "level" : "levels"} gained from level ${level}`
                  : `When you reach level ${input.value}`}
              </p>
              <p className="text-sm text-muted">
                {targets.map((target) => `Level ${target}`).join(" · ")}
              </p>
              <p className="text-xs text-muted">
                Future progress only. Each earned reward stays yours, even if
                you edit this rule later.
              </p>
            </div>
          )}
          {editing && step === 2 && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={input.active}
                onChange={(e) => update("active", e.target.checked)}
              />
              Active reward
            </label>
          )}
        </fieldset>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-3">
          <button
            type="button"
            className="secondary-button"
            disabled={busy}
            onClick={() =>
              step ? setStep((previous) => previous - 1) : onClose()
            }
          >
            {step ? "Back" : "Cancel"}
          </button>
          <button type="submit" className="primary-button" disabled={busy}>
            {busy
              ? "Saving…"
              : step === 2
                ? editing
                  ? "Save changes"
                  : "Set reward"
                : "Continue"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

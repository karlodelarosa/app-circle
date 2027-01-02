import { useRef, useState, type FormEvent } from "react";
import { getErrorMessage } from "../lib/errors";
import type { VisitorCheck, VisitorDetails, VisitorMatch } from "../types";
import { Modal } from "./Modal";
import { emptyVisitor, VisitorFields, VisitorMatchQuestion, visitorReady } from "./VisitorFields";

export function WalkInVisitorModal({
  title = "Add a newcomer",
  intro = "Newcomers are saved to Outreach in SheepCount. Anyone already in People or Outreach is reused. This does not add a Circle member or create a login.",
  submitLabel = "Add newcomer",
  initial,
  allowAnother = true,
  busy,
  error,
  onCheck,
  onAdd,
  onClose,
}: {
  title?: string;
  intro?: string;
  submitLabel?: string;
  initial?: Partial<VisitorDetails>;
  allowAnother?: boolean;
  busy: boolean;
  error: string;
  /** Looks for the same person in People and Outreach before adding. */
  onCheck?: (input: VisitorDetails) => Promise<VisitorCheck>;
  onAdd: (input: VisitorDetails, match?: VisitorMatch) => Promise<boolean>;
  onClose: () => void;
}) {
  const [visitor, setVisitor] = useState<VisitorDetails>({ ...emptyVisitor, ...initial });
  const [pending, setPending] = useState<{ matches: VisitorMatch[]; keepOpen: boolean } | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);
  const working = busy || checking;
  const submitDisabled = working || !visitorReady(visitor);

  const add = async (keepOpen: boolean, match?: VisitorMatch) => {
    const added = await onAdd({
      ...visitor,
      firstName: visitor.firstName.trim(),
      lastName: visitor.lastName.trim(),
      phone: visitor.phone.trim(),
      socialContact: visitor.socialContact.trim(),
      followUp: visitor.followUp && Boolean(visitor.phone.trim() || visitor.socialContact.trim()),
    }, match);
    setPending(null);
    if (!added) return;
    setVisitor(emptyVisitor);
    if (keepOpen) requestAnimationFrame(() => nameRef.current?.focus());
    else onClose();
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const keepOpen = submitter?.value === "another";
    setCheckError("");
    if (!onCheck) return add(keepOpen);
    setChecking(true);
    try {
      const result = await onCheck(visitor);
      if (result.status === "possible") setPending({ matches: result.matches, keepOpen });
      else await add(keepOpen, result.matches[0]);
    } catch (cause) {
      setCheckError(getErrorMessage(cause, "People and Outreach could not be checked."));
    } finally {
      setChecking(false);
    }
  };

  return (
    <Modal title={title} onClose={onClose}>
      {pending ? (
        <VisitorMatchQuestion
          name={`${visitor.firstName} ${visitor.lastName}`.trim()}
          matches={pending.matches}
          busy={working}
          onSelect={(match) => void add(pending.keepOpen, match)}
          onDifferent={() => void add(pending.keepOpen)}
          onBack={() => setPending(null)}
        />
      ) : (
        <form onSubmit={(event) => void submit(event)} className="space-y-4">
          <p className="text-sm leading-6 text-muted">{intro}</p>
          <VisitorFields value={visitor} onChange={setVisitor} nameRef={nameRef} />
          {(checkError || error) && <p className="form-error" role="alert">{checkError || error}</p>}
          <div className="flex flex-col gap-3 sm:flex-row-reverse sm:justify-start">
            <button type="submit" name="walk-in-action" value="close"
              className="primary-button" disabled={submitDisabled}>
              {working ? "Checking…" : submitLabel}
            </button>
            {allowAnother && (
              <button type="submit" name="walk-in-action" value="another"
                className="secondary-button" disabled={submitDisabled}>Add another</button>
            )}
          </div>
        </form>
      )}
    </Modal>
  );
}

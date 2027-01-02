import type { RefObject } from "react";
import type { VisitorDetails, VisitorMatch } from "../types";

export const emptyVisitor: VisitorDetails = {
  firstName: "",
  lastName: "",
  birthdate: "",
  phone: "",
  socialContact: "",
  followUp: false,
};

export const visitorReady = (visitor: VisitorDetails) =>
  Boolean(visitor.firstName.trim() && visitor.lastName.trim() && visitor.birthdate);

export const visitorHasContact = (visitor: VisitorDetails) =>
  Boolean(visitor.phone.trim() || visitor.socialContact.trim());

/** Name and birthdate identify the person; contact details are for follow-up. */
export function VisitorFields({ value, onChange, nameRef, self = false }: {
  value: VisitorDetails;
  onChange: (value: VisitorDetails) => void;
  nameRef?: RefObject<HTMLInputElement>;
  /** Worded for the guest filling in their own details. */
  self?: boolean;
}) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="field-label">First name
          <input ref={nameRef} className="field" required maxLength={80} value={value.firstName}
            onChange={(event) => onChange({ ...value, firstName: event.target.value })} />
        </label>
        <label className="field-label">Last name
          <input className="field" required maxLength={80} value={value.lastName}
            onChange={(event) => onChange({ ...value, lastName: event.target.value })} />
        </label>
        <label className="field-label sm:col-span-2">Birthdate
          <input className="field" type="date" required min="1900-01-01"
            max={new Date().toISOString().slice(0, 10)} value={value.birthdate}
            onChange={(event) => onChange({ ...value, birthdate: event.target.value })} />
        </label>
        <label className="field-label">Mobile number
          <input className="field" type="tel" maxLength={40} value={value.phone}
            onChange={(event) => onChange({ ...value, phone: event.target.value })} />
        </label>
        <label className="field-label">Facebook link or username
          <input className="field" maxLength={300} value={value.socialContact}
            onChange={(event) => onChange({ ...value, socialContact: event.target.value })} />
        </label>
      </div>
      {visitorHasContact(value) ? (
        <label className="flex items-start gap-3 text-sm leading-6 text-muted">
          <input className="mt-1 h-4 w-4 shrink-0" type="checkbox" checked={value.followUp}
            onChange={(event) => onChange({ ...value, followUp: event.target.checked })} />
          {self ? "You may contact me to follow up." : "They agreed to be contacted for follow-up."}
        </label>
      ) : (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-800" role="note">
          {self
            ? "Add a mobile number or Facebook link so we can keep in touch."
            : "No contact details yet. Add a mobile number or Facebook link so someone can follow up."}
        </p>
      )}
    </div>
  );
}

const reasonLabels: Record<VisitorMatch["reasons"][number], string> = {
  phone: "Same phone",
  email: "Same email",
  social: "Same Facebook",
  name: "Same name",
};

/** A match is a question: relatives share phones and people share names. */
export function VisitorMatchQuestion({ name, matches, busy, onSelect, onDifferent, onBack }: {
  name: string;
  matches: VisitorMatch[];
  busy: boolean;
  onSelect: (match: VisitorMatch) => void;
  onDifferent: () => void;
  onBack: () => void;
}) {
  return (
    <div>
      <h3 className="font-medium">Is this the same person?</h3>
      <p className="mt-2 text-sm leading-6 text-muted">
        {name} may already be recorded. Choose the same person to avoid a duplicate.
      </p>
      <ul className="mt-4 divide-y divide-line border-y border-line">
        {matches.map((match) => (
          <li key={match.personId ?? match.contactId} className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="break-words text-sm font-medium">{match.name}</p>
              <p className="text-xs text-muted">
                {[match.personId ? "In People" : "In Outreach", ...match.reasons.map((reason) => reasonLabels[reason])].join(" · ")}
              </p>
            </div>
            <button type="button" className="secondary-button min-h-11 shrink-0" disabled={busy}
              aria-label={`Same person as ${match.name}`} onClick={() => onSelect(match)}>
              Same person
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-5 flex flex-col gap-3 sm:flex-row-reverse sm:justify-start">
        <button type="button" className="primary-button min-h-11" disabled={busy} onClick={onDifferent}>
          Different person, add new
        </button>
        <button type="button" className="secondary-button min-h-11" disabled={busy} onClick={onBack}>Back</button>
      </div>
    </div>
  );
}

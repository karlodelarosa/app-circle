import {
  ArrowLeft,
  Check,
  Clock3,
  Download,
  Mail,
  MessageCircle,
  Phone,
  Search,
  UserCheck,
  UserPlus,
  UsersRound,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { useCircles } from "../AppContext";
import { Modal } from "../components/Modal";
import { emptyVisitor, VisitorFields, VisitorMatchQuestion, visitorReady } from "../components/VisitorFields";
import { getErrorMessage } from "../lib/errors";
import { formatDate } from "../lib/format";
import { createCsv, downloadCsv } from "../lib/csv";
import { supabase } from "../lib/supabase";
import { reportSecurityEvent } from "../lib/telemetry";
import {
  checkVisitor,
  convertGuestConnectionToSignup,
  loadGuestConnection,
  loadGuestConnections,
  resolveGuestConnection,
  searchPeople,
  updateGuestConnection,
} from "../services/circles";
import type {
  ConnectionStatus,
  GuestConnection,
  PersonSearchResult,
  VisitorDetails,
  VisitorMatch,
} from "../types";

type QueueFilter = "attention" | "active" | "connected" | "closed";

const statusCopy: Record<ConnectionStatus, string> = {
  new: "New",
  contacted: "Contacted",
  visited: "Visited",
  connected: "Connected",
  closed: "Closed",
};

const demoConnections: GuestConnection[] = [
  {
    id: "demo-connection",
    organizationId: "demo-org",
    groupId: "demo-group",
    groupName: "Grace & Ground",
    name: "Elena Ramos",
    email: "elena@example.com",
    phone: "+63 917 555 0142",
    preferredContact: "email",
    followUpOptIn: true,
    consentedAt: new Date().toISOString(),
    status: "new",
    lastActivityAt: new Date().toISOString(),
    rsvpCount: 1,
    interestCount: 1,
    attended: false,
    rsvps: [
      {
        id: "demo-rsvp",
        gatheringId: "meeting-1",
        title: "Rooted in grace",
        startsAt: new Date().toISOString(),
        status: "attending",
      },
    ],
    interests: [
      {
        id: "demo-interest",
        message: "I would love to learn more before the next gathering.",
        status: "new",
        createdAt: new Date().toISOString(),
      },
    ],
    activities: [],
  },
];

function ConnectionStatusLabel({ status }: { status: ConnectionStatus }) {
  return (
    <span
      className={`rounded-full px-3 py-1 text-xs ${
        status === "connected"
          ? "bg-[#E4E5D8] text-olive"
          : status === "closed"
            ? "bg-parchment text-muted"
            : "bg-[#EEE8DA] text-ink"
      }`}
    >
      {statusCopy[status]}
    </span>
  );
}

export function ConnectionsPage() {
  const { data, demoMode, refresh } = useCircles();
  const { connectionId } = useParams();
  const [filter, setFilter] = useState<QueueFilter>("attention");
  const [groupId, setGroupId] = useState("");
  const [connections, setConnections] = useState<GuestConnection[]>([]);
  const [selected, setSelected] = useState<GuestConnection>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const canLead = Boolean(
    data &&
      (data.currentUser.role === "admin" ||
        data.currentUser.isApprovedLeader),
  );

  const loadQueue = async () => {
    if (!data || !canLead) return;
    setLoading(true);
    setError("");
    try {
      const client = supabase;
      if (demoMode || !client) {
        const visible = demoConnections.filter(
          (item) =>
            (!groupId || item.groupId === groupId) &&
            (filter === "attention"
              ? item.followUpOptIn && item.status === "new"
              : filter === "active"
                ? ["new", "contacted", "visited"].includes(item.status)
                : item.status === filter),
        );
        setConnections(visible);
      } else {
        setConnections(
          await loadGuestConnections(client, groupId || undefined, filter),
        );
      }
    } catch (cause) {
      setError(getErrorMessage(cause, "Guest connections could not be loaded."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadQueue();
  }, [filter, groupId, canLead, demoMode]);

  useEffect(() => {
    if (!connectionId || !canLead) {
      setSelected(undefined);
      return;
    }
    setLoading(true);
    setError("");
    const detail = demoMode || !supabase
      ? Promise.resolve(demoConnections.find((item) => item.id === connectionId))
      : loadGuestConnection(supabase, connectionId);
    void detail
      .then((value) => setSelected(value))
      .catch((cause) =>
        setError(getErrorMessage(cause, "This connection could not be loaded.")),
      )
      .finally(() => setLoading(false));
  }, [connectionId, canLead, demoMode]);

  if (!data) return null;
  if (!canLead) return <Navigate to="/" replace />;
  if (connectionId)
    return (
      <ConnectionDetail
        connection={selected}
        loading={loading}
        error={error}
        demoMode={demoMode}
        currentPersonId={data.currentUser.personId}
        organizationId={data.organization.id}
        manageableGroups={data.groups.filter((group) => data.currentUser.role === "admin" || group.role === "leader")}
        onChanged={async (next) => {
          setSelected(next);
          await refresh();
        }}
      />
    );

  const filters: { id: QueueFilter; label: string }[] = [
    { id: "attention", label: "Needs attention" },
    { id: "active", label: "Active" },
    { id: "connected", label: "Connected" },
    { id: "closed", label: "Closed" },
  ];
  const visibleConnections = connections.filter((connection) => {
    const needle = query.trim().toLowerCase();
    return !needle || [connection.name, connection.email, connection.phone, connection.groupName]
      .some((value) => value?.toLowerCase().includes(needle));
  });
  const exportVisible = () => {
    reportSecurityEvent("authorized_data_export");
    downloadCsv(`circle-connections-${new Date().toISOString().slice(0, 10)}.csv`, createCsv(
      ["Name", "Email", "Phone", "Circle", "Status", "Contact consent", "Last activity"],
      visibleConnections.map((connection) => [
        connection.name, connection.email, connection.phone, connection.groupName,
        connection.status, connection.followUpOptIn ? "Yes" : "No", connection.lastActivityAt,
      ]),
    ));
  };
  const markSelectedContacted = async () => {
    const eligible = connections.filter((connection) => selectedIds.includes(connection.id) && connection.status === "new" && connection.followUpOptIn);
    setBulkBusy(true);
    setError("");
    try {
      const client = supabase;
      if (demoMode || !client) {
        setConnections(connections.map((connection) => eligible.some((item) => item.id === connection.id)
          ? { ...connection, status: "contacted" as const }
          : connection));
      } else {
        await Promise.all(eligible.map((connection) => updateGuestConnection(client, connection.id, "contacted")));
        await loadQueue();
      }
      setSelectedIds([]);
    } catch (cause) {
      setError(getErrorMessage(cause, "Selected connections could not be updated."));
    } finally {
      setBulkBusy(false);
    }
  };
  return (
    <div>
      <div className="page-heading">
        <div>
          <p className="page-kicker">Care that continues</p>
          <h1>Guest connections</h1>
          <p>
            Keep one shared next step for each person who has asked to connect.
          </p>
        </div>
      </div>
      <div className="mt-8 flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex gap-1 overflow-x-auto pb-1" aria-label="Connection filters">
          {filters.map((item) => (
            <button
              key={item.id}
              onClick={() => setFilter(item.id)}
              aria-pressed={filter === item.id}
              className={`min-h-11 shrink-0 rounded-full px-4 text-sm ${filter === item.id ? "bg-olive text-paper" : "text-muted hover:bg-paper"}`}
            >
              {item.label}
            </button>
          ))}
        </div>
        {data.groups.length > 1 && (
          <label className="text-xs text-muted">
            Circle
            <select
              className="field mt-1 min-w-52"
              value={groupId}
              onChange={(event) => setGroupId(event.target.value)}
            >
              <option value="">All Circles</option>
              {data.groups
                .filter((group) => data.currentUser.role === "admin" || group.role === "leader")
                .map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
            </select>
          </label>
        )}
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_auto]">
        <label className="relative">
          <span className="sr-only">Search connections</span>
          <Search size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
          <input className="field pl-11" type="search" placeholder="Search name, contact, or Circle" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <button className="secondary-button min-h-11 justify-center" type="button" disabled={!visibleConnections.length} onClick={exportVisible}>
          <Download size={16} /> Export authorized results
        </button>
      </div>
      {selectedIds.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-paper p-4">
          <p className="text-sm">{selectedIds.length} selected</p>
          <button className="primary-button min-h-11" type="button" disabled={bulkBusy} onClick={() => void markSelectedContacted()}>
            {bulkBusy ? "Updating…" : "Mark selected contacted"}
          </button>
        </div>
      )}
      {error && <p className="form-error mt-6" role="alert">{error}</p>}
      {loading ? (
        <p className="mt-8 text-sm text-muted">Loading connections…</p>
      ) : visibleConnections.length ? (
        <div className="mt-4 divide-y divide-line">
          {visibleConnections.map((connection) => {
            const overdue = connection.followUpOptIn && connection.status === "new" &&
              Date.now() - new Date(connection.lastActivityAt).getTime() > 2 * 86_400_000;
            return <div
              key={connection.id}
              className="grid grid-cols-[auto_1fr] items-start gap-3 py-6"
            >
              <input
                className="mt-2 h-5 w-5 accent-olive"
                type="checkbox"
                aria-label={`Select ${connection.name}`}
                checked={selectedIds.includes(connection.id)}
                onChange={(event) => setSelectedIds(event.target.checked
                  ? [...selectedIds, connection.id]
                  : selectedIds.filter((id) => id !== connection.id))}
              />
              <Link to={`/connections/${connection.id}`} className="grid min-w-0 gap-4 sm:grid-cols-[1fr_auto] sm:items-center">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="font-display text-3xl">{connection.name}</h2>
                  <ConnectionStatusLabel status={connection.status} />
                  {overdue && <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-3 py-1 text-xs text-red-800"><Clock3 size={13} /> Follow-up overdue</span>}
                </div>
                <p className="mt-2 text-sm text-muted">
                  {connection.groupName} · {connection.preferredContact === "either" ? "Email or phone" : connection.preferredContact}
                </p>
                <p className="mt-2 text-xs text-muted">
                  {connection.interestCount > 0 ? "Asked to connect" : "Gathering guest"}
                  {connection.attended ? " · Attended" : ""}
                  {connection.claimedByName ? ` · With ${connection.claimedByName}` : ""}
                </p>
              </div>
              <span className="text-link min-h-11 self-start sm:self-auto">Open connection</span>
              </Link>
            </div>;
          })}
        </div>
      ) : (
        <div className="empty-state mt-6 border-y border-line">
          <UsersRound />
          <h2>No connections here</h2>
          <p>New guest requests and staged walk-ins will appear here.</p>
        </div>
      )}
    </div>
  );
}

function ConnectionDetail({
  connection,
  loading,
  error,
  demoMode,
  currentPersonId,
  organizationId,
  manageableGroups,
  onChanged,
}: {
  connection?: GuestConnection;
  loading: boolean;
  error: string;
  demoMode: boolean;
  currentPersonId?: string;
  organizationId: string;
  manageableGroups: { id: string; name: string }[];
  onChanged: (connection: GuestConnection) => Promise<void>;
}) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [note, setNote] = useState("");
  const [convertOpen, setConvertOpen] = useState(false);
  const [signupConvertOpen, setSignupConvertOpen] = useState(false);
  const [assignmentGroupId, setAssignmentGroupId] = useState(
    manageableGroups.length === 1 ? manageableGroups[0].id : "",
  );
  const change = async (
    action: "claim" | "unclaim" | "contacted" | "close" | "reopen" | "note",
    body = "",
  ) => {
    if (!connection) return;
    setBusy(true);
    setActionError("");
    try {
      let next: GuestConnection;
      if (demoMode || !supabase) {
        const status =
          action === "contacted"
            ? "contacted"
            : action === "close"
              ? "closed"
              : action === "reopen"
                ? connection.attended
                  ? "visited"
                  : "new"
                : connection.status;
        next = {
          ...connection,
          status,
          claimedByPersonId:
            action === "claim"
              ? currentPersonId
              : action === "unclaim"
                ? undefined
                : connection.claimedByPersonId,
          claimedByName:
            action === "claim"
              ? "Karlo de la Rosa"
              : action === "unclaim"
                ? undefined
                : connection.claimedByName,
          activities: [
            {
              id: crypto.randomUUID(),
              type: action === "note" ? "note" : action === "contacted" ? "contacted" : action === "claim" ? "claimed" : action === "unclaim" ? "unclaimed" : "status_changed",
              body,
              createdAt: new Date().toISOString(),
            },
            ...(connection.activities ?? []),
          ],
        };
      } else next = await updateGuestConnection(
        supabase,
        connection.id,
        action,
        body,
        action === "claim" ? assignmentGroupId || undefined : undefined,
      );
      setNote("");
      await onChanged(next);
    } catch (cause) {
      setActionError(getErrorMessage(cause, "The connection could not be updated."));
    } finally {
      setBusy(false);
    }
  };
  const joinCircle = async () => {
    if (!connection?.outreachPersonId || !supabase) return;
    setBusy(true);
    setActionError("");
    try {
      await resolveGuestConnection(supabase, connection.id, { personId: connection.outreachPersonId });
      await onChanged(await loadGuestConnection(supabase, connection.id));
    } catch (cause) {
      setActionError(getErrorMessage(cause, "This guest could not be added to the Circle."));
    } finally {
      setBusy(false);
    }
  };
  if (loading) return <p className="text-sm text-muted">Loading connection…</p>;
  if (error || !connection)
    return (
      <div className="empty-state">
        <UsersRound />
        <h2>Connection unavailable</h2>
        <p>{error || "This guest connection could not be found."}</p>
        <button className="secondary-button" onClick={() => navigate("/connections")}>Back to connections</button>
      </div>
    );
  return (
    <div className="mx-auto max-w-5xl">
      <Link to="/connections" className="mb-7 inline-flex min-h-11 items-center gap-2 text-sm text-muted hover:text-olive">
        <ArrowLeft size={16} /> Guest connections
      </Link>
      <header className="border-b border-line pb-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="page-kicker">{connection.groupName}</p>
            <h1 className="mt-2 break-words font-display text-5xl sm:text-6xl">{connection.name}</h1>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <ConnectionStatusLabel status={connection.status} />
              <span className="text-sm text-muted">
                {connection.followUpOptIn ? "Asked to be contacted" : "Event contact only"}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {connection.email && <a className="secondary-button min-h-11" href={`mailto:${connection.email}`}><Mail size={16} /> Email</a>}
            {connection.phone && <a className="secondary-button min-h-11" href={`tel:${connection.phone}`}><Phone size={16} /> Call</a>}
          </div>
        </div>
      </header>
      <div className="grid gap-10 py-8 lg:grid-cols-[1fr_.72fr]">
        <section>
          <div className="flex flex-wrap gap-2">
            {!connection.groupId && !connection.claimedByPersonId && (
              <label className="field-label w-full max-w-sm">
                Assign this guest to a Circle before claiming
                <select className="field" value={assignmentGroupId} onChange={(event) => setAssignmentGroupId(event.target.value)}>
                  <option value="">Choose a Circle</option>
                  {manageableGroups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
                </select>
              </label>
            )}
            {connection.claimedByPersonId ? (
              <button className="secondary-button min-h-11" disabled={busy} onClick={() => void change("unclaim")}>
                With {connection.claimedByName || "a leader"} · Unclaim
              </button>
            ) : currentPersonId ? (
              <button className="secondary-button min-h-11" disabled={busy || (!connection.groupId && !assignmentGroupId)} onClick={() => void change("claim")}><UserCheck size={16} /> Claim follow-up</button>
            ) : null}
            {connection.status === "new" && connection.followUpOptIn && (
              <button className="primary-button min-h-11" disabled={busy} onClick={() => void change("contacted")}><Check size={16} /> Mark contacted</button>
            )}
            {connection.status === "closed" ? (
              <button className="secondary-button min-h-11" disabled={busy} onClick={() => void change("reopen")}>Reopen</button>
            ) : connection.status !== "connected" ? (
              <button className="secondary-button min-h-11" disabled={busy} onClick={() => void change("close")}>Close</button>
            ) : null}
            {connection.status !== "connected" && connection.groupId && (connection.outreachPersonId ? (
              <button className="primary-button min-h-11" disabled={busy} onClick={() => void joinCircle()}><UserPlus size={16} /> Add to Circle</button>
            ) : !connection.outreachContactId && (
              <button className="primary-button min-h-11" onClick={() => setConvertOpen(true)}><UserPlus size={16} /> Connect to SheepCount</button>
            ))}
            {connection.status !== "connected" && (
              <button className="secondary-button min-h-11" onClick={() => setSignupConvertOpen(true)}><UsersRound size={16} /> Convert to Cell Group signup</button>
            )}
          </div>
          {connection.status !== "connected" && connection.outreachContactId && (
            <p className="mt-5 text-sm leading-6 text-muted" role="note">
              {connection.outreachPersonId
                ? "SheepCount moved this guest to People. They can now join the Circle."
                : "Saved in Outreach. Once SheepCount moves them to People, you can add them to the Circle."}
            </p>
          )}
          {actionError && <p className="form-error mt-5" role="alert">{actionError}</p>}
          <form
            className="mt-8 border-y border-line py-6"
            onSubmit={(event) => {
              event.preventDefault();
              void change("note", note);
            }}
          >
            <label className="field-label">
              Private follow-up note
              <textarea className="field min-h-24" maxLength={2000} required value={note} onChange={(event) => setNote(event.target.value)} />
            </label>
            <button className="secondary-button mt-3 min-h-11" disabled={busy || !note.trim()}><MessageCircle size={16} /> Add note</button>
          </form>
          <h2 className="mt-8 font-display text-3xl">Activity</h2>
          <div className="mt-4 border-l border-line pl-5">
            {(connection.activities ?? []).map((activity) => (
              <article key={activity.id} className="relative pb-6">
                <span className="absolute -left-[1.45rem] top-1 h-2 w-2 rounded-full bg-olive" />
                <p className="text-sm font-medium capitalize">{activity.type.replace("_", " ")}</p>
                {activity.body && <p className="mt-1 text-sm leading-6 text-muted">{activity.body}</p>}
                <p className="mt-1 text-xs text-muted">{formatDate(activity.createdAt)}</p>
              </article>
            ))}
            {!(connection.activities ?? []).length && <p className="pb-6 text-sm text-muted">No follow-up notes yet.</p>}
          </div>
        </section>
        <aside className="space-y-7">
          <section className="paper-panel p-6">
            <h2 className="font-display text-2xl">Contact</h2>
            <dl className="mt-5 space-y-4 text-sm">
              <div><dt className="text-xs text-muted">Preferred</dt><dd className="mt-1 capitalize">{connection.preferredContact}</dd></div>
              {connection.email && <div><dt className="text-xs text-muted">Email</dt><dd className="mt-1 break-all">{connection.email}</dd></div>}
              {connection.phone && <div><dt className="text-xs text-muted">Phone</dt><dd className="mt-1">{connection.phone}</dd></div>}
            </dl>
          </section>
          {!!connection.rsvps?.length && (
            <section>
              <h2 className="font-display text-2xl">Gatherings</h2>
              <div className="mt-3 divide-y divide-line border-y border-line">
                {connection.rsvps.map((rsvp) => (
                  <div key={rsvp.id} className="py-4">
                    <p className="font-medium">{rsvp.title}</p>
                    <p className="mt-1 text-xs text-muted">{formatDate(rsvp.startsAt)} · {rsvp.attendedAt ? "Attended" : rsvp.status}</p>
                  </div>
                ))}
              </div>
            </section>
          )}
          {connection.interests?.map((interest) => interest.message && (
            <blockquote key={interest.id} className="border-l-2 border-sage pl-5 text-sm leading-7 text-muted">“{interest.message}”</blockquote>
          ))}
        </aside>
      </div>
      {convertOpen && (
        <ConvertConnectionModal
          connection={connection}
          organizationId={organizationId}
          demoMode={demoMode}
          onClose={() => setConvertOpen(false)}
          onConverted={async () => {
            const next = demoMode || !supabase
              ? { ...connection, outreachContactId: "demo-contact" }
              : await loadGuestConnection(supabase, connection.id);
            setConvertOpen(false);
            await onChanged(next);
          }}
        />
      )}
      {signupConvertOpen && (
        <ConvertToSignupModal
          connection={connection}
          demoMode={demoMode}
          onClose={() => setSignupConvertOpen(false)}
          onConverted={async () => {
            setSignupConvertOpen(false);
            await onChanged(connection);
          }}
        />
      )}
    </div>
  );
}

function ConvertToSignupModal({ connection, demoMode, onClose, onConverted }: {
  connection: GuestConnection;
  demoMode: boolean;
  onClose: () => void;
  onConverted: () => Promise<void>;
}) {
  const nameParts = connection.name.trim().split(/\s+/);
  const [form, setForm] = useState({
    firstName: nameParts[0] || "",
    lastName: nameParts.slice(1).join(" "),
    birthdate: "",
    phone: connection.phone,
    facebookContact: "",
    consentConfirmed: false,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const today = new Date().toISOString().slice(0, 10);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.phone.trim() && !form.facebookContact.trim()) {
      setError("Add a mobile number or Facebook contact.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (!demoMode && supabase) await convertGuestConnectionToSignup(supabase, connection.id, form);
      await onConverted();
    } catch (cause) {
      setError(getErrorMessage(cause, "This guest could not be converted to a Cell Group signup."));
    } finally {
      setBusy(false);
    }
  };
  return <Modal title="Convert to Cell Group signup" onClose={onClose}>
    <p className="text-sm leading-6 text-muted">This adds them to the signup list and, if they are new, to Outreach in SheepCount. They can be placed in a Circle once SheepCount moves them to People.</p>
    <form className="mt-5 space-y-4" onSubmit={(event) => void submit(event)}>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="field-label">First name<input className="field" required maxLength={80} value={form.firstName} onChange={(event) => setForm({ ...form, firstName: event.target.value })} /></label>
        <label className="field-label">Last name<input className="field" required maxLength={80} value={form.lastName} onChange={(event) => setForm({ ...form, lastName: event.target.value })} /></label>
      </div>
      <label className="field-label">Birthday<input className="field" type="date" required min="1900-01-01" max={today} value={form.birthdate} onChange={(event) => setForm({ ...form, birthdate: event.target.value })} /></label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="field-label">Mobile number<input className="field" type="tel" maxLength={40} value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label>
        <label className="field-label">Facebook link or username<input className="field" maxLength={300} value={form.facebookContact} onChange={(event) => setForm({ ...form, facebookContact: event.target.value })} /></label>
      </div>
      <label className="flex items-start gap-3 text-sm leading-6 text-muted"><input className="mt-1 h-4 w-4 shrink-0" type="checkbox" required checked={form.consentConfirmed} onChange={(event) => setForm({ ...form, consentConfirmed: event.target.checked })} />I have confirmed their consent to store these details and contact them about Cell Group placement.</label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="primary-button min-h-11 w-full" disabled={busy || !form.consentConfirmed}>{busy ? "Converting…" : "Create official signup"}</button>
    </form>
  </Modal>;
}

function ConvertConnectionModal({ connection, organizationId, demoMode, onClose, onConverted }: {
  connection: GuestConnection;
  organizationId: string;
  demoMode: boolean;
  onClose: () => void;
  onConverted: () => Promise<void>;
}) {
  const nameParts = connection.name.trim().split(/\s+/);
  const [query, setQuery] = useState(connection.email || connection.phone || connection.name);
  const [results, setResults] = useState<PersonSearchResult[]>([]);
  const [form, setForm] = useState<VisitorDetails>({ ...emptyVisitor, firstName: nameParts[0] || "", lastName: nameParts.slice(1).join(" "), phone: connection.phone, followUp: connection.followUpOptIn });
  const [matches, setMatches] = useState<VisitorMatch[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const findMatches = async (event?: FormEvent) => {
    event?.preventDefault();
    setBusy(true); setError("");
    try {
      if (!connection.groupId) throw new Error("Assign this guest to a Circle before searching People.");
      setResults(demoMode || !supabase ? [] : await searchPeople(supabase, organizationId, connection.groupId, query));
    } catch (cause) { setError(getErrorMessage(cause, "People search failed.")); }
    finally { setBusy(false); }
  };
  const resolve = async (match?: { personId?: string | null; contactId?: string | null }, checked = false) => {
    setBusy(true); setError("");
    try {
      if (!demoMode && supabase) {
        if (!match && !checked) {
          const result = await checkVisitor(supabase, organizationId, form, connection.email);
          if (result.status === "possible") { setMatches(result.matches); return; }
        }
        await resolveGuestConnection(supabase, connection.id, match?.personId ? { personId: match.personId } : { contactId: match?.contactId, details: form, email: connection.email });
      }
      await onConverted();
    } catch (cause) { setError(getErrorMessage(cause, "This guest could not be connected.")); }
    finally { setBusy(false); }
  };
  if (matches.length) return (
    <Modal title="Connect to SheepCount" onClose={onClose}>
      <VisitorMatchQuestion name={`${form.firstName} ${form.lastName}`.trim()} matches={matches} busy={busy} onSelect={(match) => void resolve(match)} onDifferent={() => void resolve(undefined, true)} onBack={() => setMatches([])} />
      {error && <p className="form-error mt-4" role="alert">{error}</p>}
    </Modal>
  );
  return (
    <Modal title="Connect to SheepCount" onClose={onClose}>
      <p className="text-sm leading-6 text-muted">Search People first. Someone already in People joins this Circle; anyone new is saved to Outreach.</p>
      <form className="mt-5 flex gap-2" onSubmit={(event) => void findMatches(event)}>
        <input className="field mt-0" aria-label="Search SheepCount People" value={query} onChange={(event) => setQuery(event.target.value)} />
        <button className="secondary-button min-h-12" disabled={busy || query.trim().length < 2}><Search size={16} /><span className="sr-only">Search</span></button>
      </form>
      {!!results.length && <div className="mt-4 space-y-2">{results.map((person) => (
        <button key={person.id} type="button" className="flex min-h-14 w-full items-center justify-between rounded-xl border border-line p-3 text-left" disabled={busy} onClick={() => void resolve({ personId: person.id })}>
          <span><strong className="block text-sm">{person.fullName}</strong><span className="text-xs text-muted">{person.email || person.phone}</span></span>
          <span className="text-xs text-olive">{person.alreadyInGroup ? "Already in Circle" : "Use person"}</span>
        </button>
      ))}</div>}
      <div className="my-6 flex items-center gap-3 text-xs text-muted"><span className="h-px flex-1 bg-line" />No match found<span className="h-px flex-1 bg-line" /></div>
      <VisitorFields value={form} onChange={setForm} />
      {error && <p className="form-error mt-4" role="alert">{error}</p>}
      <button className="primary-button mt-5 min-h-11 w-full" disabled={busy || !visitorReady(form)} onClick={() => void resolve()}>
        <UserPlus size={16} /> {busy ? "Checking…" : "Save to Outreach"}
      </button>
    </Modal>
  );
}

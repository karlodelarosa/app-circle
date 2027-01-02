import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  ArrowLeft,
  CalendarDays,
  Check,
  Copy,
  MapPin,
  QrCode,
  Share2,
  Trash2,
  UserPlus,
  UsersRound,
} from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useCircles } from "../AppContext";
import { GatheringChallenge } from "../components/GatheringChallenge";
import { Avatar } from "../components/Avatar";
import { AttendancePersonPickerModal } from "../components/AttendancePersonPickerModal";
import { CheckinQrModal } from "../components/CheckinQrModal";
import { GatheringReflections } from "../components/GatheringReflections";
import { Modal } from "../components/Modal";
import { DeleteGatheringModal } from "../components/DeleteGatheringModal";
import { WalkInVisitorModal } from "../components/WalkInVisitorModal";
import { getErrorMessage } from "../lib/errors";
import {
  formatGatheringDateTime,
  gatheringLifecycle,
  gatheringRelativeStatus,
  rsvpLabel,
} from "../lib/gatheringLifecycle";
import { gatheringCoverImage } from "../lib/images";
import { gatheringShareUrl } from "../lib/publicLinks";
import { copyText, shareLink } from "../lib/share";
import { useStandalone } from "../hooks/useStandalone";
import { growthChanged } from "../lib/growthEvents";
import { supabase } from "../lib/supabase";
import {
  checkVisitor,
  loadGatheringAttendance,
  saveGatheringCloseout,
} from "../services/circles";
import type {
  AttendancePersonSummary,
  CloseoutNewcomerInput,
  GatheringCloseout,
  GatheringVisitor,
  RsvpStatus,
  VisitorDetails,
  VisitorMatch,
} from "../types";

const rsvpOptions: { value: RsvpStatus; label: string }[] = [
  { value: "attending", label: "I’m going" },
  { value: "tentative", label: "Maybe" },
  { value: "declined", label: "Can’t go" },
];

type GatheringDetailTab = "notes" | "attendance";

type GuestRsvp = {
  id: string;
  guest_name: string;
  status: RsvpStatus;
  email: string;
  phone: string;
  entry_source?: "rsvp" | "walk_in";
  converted_person_id?: string | null;
  outreach_contact_id?: string | null;
  attended_at?: string;
};

const unique = (ids: string[]) => Array.from(new Set(ids));
const toggled = (ids: string[], id: string, on: boolean) =>
  on ? unique([...ids, id]) : ids.filter((item) => item !== id);

export function GatheringDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, demoMode, refresh, setRsvp } = useCircles();
  const standalone = useStandalone();
  const [guests, setGuests] = useState<GuestRsvp[]>([]);
  const [visitors, setVisitors] = useState<GatheringVisitor[]>([]);
  const [visitorSelected, setVisitorSelected] = useState<string[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [guestSelected, setGuestSelected] = useState<string[]>([]);
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [walkInGuest, setWalkInGuest] = useState<GuestRsvp | null>(null);
  const [checkinOpen, setCheckinOpen] = useState(false);
  const [memberPickerOpen, setMemberPickerOpen] = useState(false);
  const [additionalPeople, setAdditionalPeople] = useState<
    AttendancePersonSummary[]
  >([]);
  const [walkInNotice, setWalkInNotice] = useState("");
  const [newcomers, setNewcomers] = useState<CloseoutNewcomerInput[]>([]);
  const [closeoutNotes, setCloseoutNotes] = useState("");
  const [closeout, setCloseout] = useState<GatheringCloseout | null>(null);
  const [saved, setSaved] = useState(false);
  const [rsvpBusy, setRsvpBusy] = useState(false);
  const [rsvpError, setRsvpError] = useState("");
  const [attendanceBusy, setAttendanceBusy] = useState(false);
  const [attendanceError, setAttendanceError] = useState("");
  const [guestLoadError, setGuestLoadError] = useState("");
  const [completionBusy, setCompletionBusy] = useState(false);
  const [completionError, setCompletionError] = useState("");
  const [completionConfirmOpen, setCompletionConfirmOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [shareStatus, setShareStatus] = useState("");
  const [detailTab, setDetailTab] = useState<GatheringDetailTab>("notes");
  const notesTabRef = useRef<HTMLButtonElement>(null);
  const attendanceTabRef = useRef<HTMLButtonElement>(null);
  const attendanceInitializedFor = useRef<string>();
  /** Attendance this page has already shown, to notice later QR check-ins. */
  const knownAttendance = useRef<Set<string>>(new Set());
  const meeting = (data?.accessibleMeetings ?? data?.meetings)?.find((item) => item.id === id);
  const accessLevel = meeting?.accessLevel ??
    ((meeting?.canManage ?? data?.currentUser.role !== "member")
      ? "manage"
      : "participate");
  const canLead = accessLevel === "manage";
  const canParticipate = accessLevel !== "view";
  const attendanceMembers = meeting?.scope === "organization" || accessLevel === "view"
    ? data?.organizationMembers ?? []
    : data?.members ?? [];
  const attending =
    data && meeting
      ? attendanceMembers.filter(
          (member) => meeting.rsvps[member.id] === "attending",
        )
      : [];
  useEffect(() => {
    if (!meeting) return;
    if (attendanceInitializedFor.current === meeting.id) return;
    attendanceInitializedFor.current = meeting.id;
    setSelected([]);
    setGuestSelected([]);
    setVisitors([]);
    setVisitorSelected([]);
    knownAttendance.current = new Set();
    setNewcomers([]);
    setAdditionalPeople([]);
    setCloseoutNotes("");
    setCloseout(null);
    setSaved(false);
    setDetailTab("notes");
  }, [meeting]);
  const applyAttendance = (attendance: GatheringCloseout) => {
    // Responses from before Outreach visitors carry no visitors list.
    const attended = attendance.visitors ?? [];
    const visitorIds = attended.map((visitor) => visitor.contactId);
    knownAttendance.current = new Set([...attendance.personIds, ...visitorIds]);
    setCloseout(attendance);
    setSelected(attendance.personIds);
    setGuestSelected(attendance.guestRsvpIds);
    setVisitorSelected(visitorIds);
    setVisitors((items) => [
      ...items.filter((item) => !visitorIds.includes(item.contactId)),
      ...attended,
    ]);
    setAdditionalPeople((items) => {
      const attendeeIds = attendance.attendees.map((person) => person.personId);
      return [
        ...items.filter((item) => !attendeeIds.includes(item.id)),
        ...attendance.attendees.map((person) => ({
          id: person.personId,
          fullName: person.fullName,
          email: "",
        })),
      ];
    });
  };
  const loadGuests = async (meetingId: string) => {
    const { data: rows, error } = await supabase!
      .from("circle_guest_rsvps")
      .select("id,guest_name,status,email,phone,entry_source,converted_person_id,outreach_contact_id,attended_at")
      .eq("gathering_id", meetingId);
    if (error) throw error;
    return (rows ?? []) as GuestRsvp[];
  };
  const meetingId = meeting?.id;
  useEffect(() => {
    if (!meetingId || demoMode || !supabase || !canLead) return;
    let active = true;
    setGuestLoadError("");
    void Promise.all([
      loadGatheringAttendance(supabase, meetingId),
      loadGuests(meetingId),
    ])
        .then(([attendance, rows]) => {
          if (!active) return;
          setGuests(rows);
          setCloseoutNotes(attendance.notes);
          // QR check-ins exist before a leader saves for the first time.
          applyAttendance(attendance);
          setSaved(attendance.saved);
        })
        .catch((cause) => {
          if (active)
            setGuestLoadError(
              getErrorMessage(cause, "Attendance and guest RSVPs could not be loaded."),
            );
        });
    return () => {
      active = false;
    };
  }, [meetingId, canLead, demoMode]);
  if (!data) return null;
  const base = "";
  if (!meeting)
    return (
      <div className="empty-state">
        <CalendarDays />
        <h2>Gathering not found</h2>
        <Link to={`${base}/gatherings`} className="text-link">
          Return to gatherings
        </Link>
      </div>
    );
  const lifecycle = gatheringLifecycle(meeting);
  const showDetailTabs = canLead && meeting.status === "completed";
  const changeDetailTab = (tab: GatheringDetailTab) => {
    setDetailTab(tab);
  };
  const moveDetailTabFocus = (
    event: KeyboardEvent<HTMLButtonElement>,
    current: GatheringDetailTab,
  ) => {
    const next = event.key === "Home"
      ? "notes"
      : event.key === "End"
        ? "attendance"
        : event.key === "ArrowLeft" || event.key === "ArrowRight"
          ? current === "notes" ? "attendance" : "notes"
          : null;
    if (!next) return;
    event.preventDefault();
    changeDetailTab(next);
    (next === "notes" ? notesTabRef : attendanceTabRef).current?.focus();
  };
  const attendanceEditable =
    (meeting.status === "scheduled" && lifecycle !== "upcoming") ||
    (meeting.status === "completed" && Boolean(closeout?.canEdit));
  const persistCloseout = async (complete: boolean) => {
    setAttendanceBusy(true);
    setAttendanceError("");
    setSaved(false);
    try {
      let personIds = selected;
      let contactIds = visitorSelected;
      if (!demoMode && supabase) {
        // Keep guests who checked in by QR after this page was loaded.
        const latest = await loadGatheringAttendance(supabase, meeting.id);
        const arrived = (attendeeId: string) => !knownAttendance.current.has(attendeeId);
        personIds = unique([...selected, ...latest.personIds.filter(arrived)]);
        contactIds = unique([
          ...visitorSelected,
          ...(latest.visitors ?? []).map((visitor) => visitor.contactId).filter(arrived),
        ]);
      }
      const result = !demoMode && supabase
        ? await saveGatheringCloseout(supabase, meeting.id, {
            personIds,
            guestRsvpIds: guestSelected,
            contactIds,
            newcomers,
            notes: closeoutNotes,
            complete,
          })
        : {
            saved: true,
            status: complete ? "completed" : meeting.status,
            personIds: selected,
            guestRsvpIds: guestSelected,
            attendees: [],
            visitors: [
              ...visitors.filter((visitor) => visitorSelected.includes(visitor.contactId)),
              ...newcomers.map((person) => ({
                contactId: crypto.randomUUID(),
                fullName: `${person.firstName} ${person.lastName}`,
              })),
            ],
            notes: closeoutNotes,
            finalizedAt: complete ? new Date().toISOString() : undefined,
            editableUntil: complete
              ? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
              : undefined,
            canEdit: true,
          } satisfies GatheringCloseout;
      const completedGuests = newcomers.some((person) => person.guestRsvpId);
      applyAttendance(result);
      setNewcomers([]);
      setWalkInNotice("");
      if (completedGuests && !demoMode && supabase) setGuests(await loadGuests(meeting.id));
      setSaved(true);
      growthChanged();
      if (complete) {
        setCompletionConfirmOpen(false);
        await refresh();
      }
    } catch (cause) {
      setAttendanceError(
        getErrorMessage(cause, "The gathering closeout could not be saved."),
      );
    } finally {
      setAttendanceBusy(false);
    }
  };
  const chooseRsvp = async (status: RsvpStatus) => {
    if (!canParticipate) {
      setRsvpError("Only members of this gathering’s Circle can change an RSVP.");
      return;
    }
    setRsvpBusy(true);
    setRsvpError("");
    try {
      await setRsvp(meeting.id, status);
    } catch (cause) {
      setRsvpError(getErrorMessage(cause, "Your RSVP could not be saved."));
    } finally {
      setRsvpBusy(false);
    }
  };
  const completeGathering = async () => {
    setCompletionBusy(true);
    setCompletionError("");
    try {
      await persistCloseout(true);
    } catch (cause) {
      setCompletionError(
        getErrorMessage(cause, "The gathering status could not be changed."),
      );
    } finally {
      setCompletionBusy(false);
    }
  };
  const addExisting = (person: AttendancePersonSummary) => {
    setSaved(false);
    if (person.kind === "visitor") {
      setVisitors((items) =>
        items.some((item) => item.contactId === person.id)
          ? items
          : [...items, { contactId: person.id, fullName: person.fullName }],
      );
      setVisitorSelected((ids) => unique([...ids, person.id]));
      return;
    }
    setAdditionalPeople((people) =>
      people.some((item) => item.id === person.id) ? people : [...people, person],
    );
    setSelected((ids) => unique([...ids, person.id]));
  };
  const addWalkIn = async (input: VisitorDetails, match?: VisitorMatch) => {
    const fullName = `${input.firstName} ${input.lastName}`;
    setSaved(false);
    if (match?.personId && !walkInGuest) {
      addExisting({ id: match.personId, fullName: match.name, email: "" });
      setWalkInNotice(`${match.name} is already in People and was added to attendance. Save to record it.`);
      return true;
    }
    setNewcomers((items) => [
      // Entering the same recorded visitor twice keeps one row.
      ...items.filter((item) => !match?.contactId || item.contactId !== match.contactId),
      {
        ...input,
        personId: match?.personId ?? undefined,
        contactId: match?.personId ? undefined : match?.contactId ?? undefined,
        guestRsvpId: walkInGuest?.id,
        email: walkInGuest?.email || undefined,
      },
    ]);
    setWalkInNotice(
      match?.personId
        ? `${match.name} is already in People. Save to record their attendance.`
        : match
          ? `${match.name} is already in Outreach. Save to record their attendance.`
          : `${fullName} is ready. Save to add them to Outreach and record their attendance.`,
    );
    return true;
  };
  const openWalkIn = (guest: GuestRsvp | null) => {
    setWalkInGuest(guest);
    setWalkInOpen(true);
  };
  const rosterIds = new Set(attendanceMembers.map((member) => member.id));
  const otherPeople = additionalPeople.filter((person) => !rosterIds.has(person.id));
  const guestContactIds = new Set(guests.map((guest) => guest.outreach_contact_id));
  const otherVisitors = visitors.filter((visitor) => !guestContactIds.has(visitor.contactId));
  const stagedContactIds = new Set(newcomers.map((person) => person.contactId));
  const stagedGuestIds = new Set(newcomers.map((person) => person.guestRsvpId));
  // Guests arrive early, so check-in can open up to two hours before the start.
  const canOpenCheckin = meeting.status === "scheduled" && meeting.scope !== "organization" &&
    new Date(meeting.meetingDate).getTime() - Date.now() < 2 * 60 * 60 * 1000;
  const invitationUrl = meeting.slug
    ? gatheringShareUrl(data.organization.slug, meeting.slug)
    : "";
  const copyInvitation = async () => {
    setShareStatus("");
    try {
      await copyText(invitationUrl);
      setShareStatus("RSVP link copied.");
    } catch {
      setShareStatus("The RSVP link could not be copied.");
    }
  };
  const shareInvitation = async () => {
    setShareStatus("");
    try {
      const result = await shareLink(meeting.title, invitationUrl);
      if (result === "copied") setShareStatus("RSVP link copied.");
    } catch {
      setShareStatus("The invitation could not be shared.");
    }
  };
  const canShare = Boolean(
    lifecycle === "upcoming" &&
      meeting.visibility === "public" &&
      meeting.guestRsvpEnabled &&
      meeting.slug,
  );
  const destinationName = meeting.scope === "organization"
    ? "Entire organization"
    : meeting.destinationName ||
      data.groups.find((group) => group.id === meeting.groupId)?.name ||
      "Circle gathering";
  const lifecycleLabel = meeting.status === "cancelled"
    ? "Cancelled"
    : meeting.status === "completed"
      ? "Completed"
      : lifecycle === "live"
        ? "Happening now"
        : lifecycle === "attendance_pending"
          ? "Ended"
          : "Upcoming";
  return (
    <div className="mx-auto max-w-4xl">
      {(!standalone || canLead) && (
        <div
          className={`mb-7 flex items-center gap-3 ${standalone ? "justify-end" : "justify-between"}`}
        >
          {!standalone && (
            <Link
              to={
                meeting.groupId
                  ? `${base}/circles/${meeting.groupId}`
                  : `${base}/gatherings`
              }
              className="inline-flex items-center gap-2 text-sm text-muted hover:text-olive"
            >
              <ArrowLeft size={16} />{" "}
              {meeting.groupId
                ? `Back to ${destinationName}`
                : "All gatherings"}
            </Link>
          )}
          {canLead && (
            <button
              className="inline-flex items-center gap-2 text-sm text-red-700 hover:underline"
              onClick={() => setDeleteConfirmOpen(true)}
            >
              <Trash2 size={15} /> Delete gathering
            </button>
          )}
        </div>
      )}
      <article className="overflow-hidden rounded-[1.75rem] border border-line bg-paper">
        <header className="relative flex min-h-[20rem] items-end overflow-hidden border-b border-line p-6 sm:min-h-[24rem] sm:p-10">
          <img
            src={gatheringCoverImage(meeting.slug || meeting.id, meeting.coverUrl)}
            alt=""
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-[#30362A]/75" />
          <div className="relative max-w-4xl text-paper">
            <p className="flex flex-wrap items-center gap-1 text-sm text-[#D9DDCE]">
              <span>{lifecycleLabel}</span>
              <span aria-hidden="true">·</span>
              {meeting.scope === "circle" && meeting.groupId ? (
                <Link
                  to={`${base}/circles/${meeting.groupId}`}
                  className="underline decoration-current/40 underline-offset-4 hover:decoration-current"
                >
                  {destinationName}
                </Link>
              ) : (
                <span>{destinationName}</span>
              )}
            </p>
            <h1 className="mt-2 max-w-4xl font-display text-4xl leading-[1.02] sm:text-6xl lg:text-7xl">
              {meeting.title}
            </h1>
            <p className="mt-4 font-display text-2xl text-[#D9DDCE] sm:text-3xl">
              {meeting.studyTopic}
            </p>
          </div>
        </header>
        <div className="grid gap-8 p-6 sm:p-10 md:grid-cols-[1fr_.75fr]">
          <div>
            <div className="space-y-3 text-sm">
              <p className="flex items-start gap-3">
                <CalendarDays size={18} className="mt-0.5 text-olive" />
                <span>
                  {formatGatheringDateTime(meeting.meetingDate, meeting.endsAt)}
                  {lifecycle === "attendance_pending" && (
                    <><br /><span className="text-muted">{gatheringRelativeStatus(meeting.endsAt)}</span></>
                  )}
                </span>
              </p>
              <p className="flex items-start gap-3">
                <MapPin size={18} className="mt-0.5 text-olive" />
                <span>{meeting.location}</span>
              </p>
            </div>
            <div className="mt-6"><GatheringChallenge meeting={meeting}/></div>
            <div className="mt-8 border-l-2 border-sage pl-5">
              <h2 className="font-display text-2xl">A note for the evening</h2>
              <p className="mt-2 leading-7 text-muted">{meeting.notes}</p>
            </div>
            {canShare && (
              <div className="mt-8 border-t border-line pt-6">
                <p className="text-xs text-muted">Guest invitation</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    className="secondary-button"
                    onClick={() => void shareInvitation()}
                  >
                    <Share2 size={16} /> Share invitation
                  </button>
                  <button
                    className="secondary-button"
                    onClick={() => void copyInvitation()}
                  >
                    <Copy size={16} /> Copy RSVP link
                  </button>
                </div>
                {shareStatus && (
                  <p className="mt-3 text-sm text-muted" role="status">
                    {shareStatus}
                  </p>
                )}
              </div>
            )}
          </div>
          <div className="border-t border-line pt-7 md:border-l md:border-t-0 md:pl-8 md:pt-0">
            <h2 className="flex items-center gap-2 font-display text-2xl">
              <UsersRound size={20} /> Who’s coming
            </h2>
            <div className="mt-4 space-y-3">
              {attending.length ? (
                attending.map((member) => (
                  <div key={member.id} className="flex items-center gap-3">
                    <Avatar person={member} />
                    <span className="text-sm">{member.fullName}</span>
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted">
                  No members have said they’re going yet.
                </p>
              )}
            </div>
            <p className="mt-5 text-xs leading-5 text-muted">
              This list shows confirmed Circle members. {canLead
                ? "Guest RSVPs appear in the leader attendance list below."
                : "Guest RSVPs are visible to gathering leaders."}
            </p>
          </div>
        </div>
        {canParticipate && lifecycle === "upcoming" && data.currentUser.personId && (
          <footer className="border-t border-line px-6 py-5 sm:px-10">
            <p className="mb-3 text-xs text-muted">Can you make it?</p>
            <div className="flex flex-wrap gap-2">
              {rsvpOptions.map((option) => (
                <button
                  key={option.value}
                  onClick={() => void chooseRsvp(option.value)}
                  disabled={rsvpBusy}
                  aria-pressed={meeting.rsvps[data.currentUser.personId!] === option.value}
                  className={`rsvp-button ${meeting.rsvps[data.currentUser.personId!] === option.value ? "rsvp-button-active" : ""}`}
                >
                  {option.label}
                </button>
              ))}
            </div>
            {rsvpError && (
              <p className="form-error mt-3" role="alert">
                {rsvpError}
              </p>
            )}
          </footer>
        )}
        {canParticipate && (lifecycle === "live" || lifecycle === "attendance_pending") &&
          data.currentUser.personId && (
            <footer className="border-t border-line px-6 py-5 sm:px-10">
              <p className="text-sm font-medium">
                {lifecycle === "live" ? "Happening now" : "This gathering has ended"}
              </p>
              <p className="mt-1 text-sm text-muted">RSVPs are closed.</p>
            </footer>
          )}
      </article>
      {showDetailTabs && (
        <div
          className="mt-7 flex border-b border-line"
          role="tablist"
          aria-label="Completed gathering details"
        >
          <button
            ref={notesTabRef}
            type="button"
            id="gathering-notes-tab"
            role="tab"
            aria-selected={detailTab === "notes"}
            aria-controls="gathering-notes-panel"
            tabIndex={detailTab === "notes" ? 0 : -1}
            className={`tab-button ${detailTab === "notes" ? "tab-button-active" : ""}`}
            onClick={() => changeDetailTab("notes")}
            onKeyDown={(event) => moveDetailTabFocus(event, "notes")}
          >
            Notes
          </button>
          <button
            ref={attendanceTabRef}
            type="button"
            id="gathering-attendance-tab"
            role="tab"
            aria-selected={detailTab === "attendance"}
            aria-controls="gathering-attendance-panel"
            tabIndex={detailTab === "attendance" ? 0 : -1}
            className={`tab-button ${detailTab === "attendance" ? "tab-button-active" : ""}`}
            onClick={() => changeDetailTab("attendance")}
            onKeyDown={(event) => moveDetailTabFocus(event, "attendance")}
          >
            Attendance
          </button>
        </div>
      )}
      {meeting.status === "completed" && (
        showDetailTabs ? (
          <div
            id="gathering-notes-panel"
            role="tabpanel"
            aria-labelledby="gathering-notes-tab"
            hidden={detailTab !== "notes"}
          >
            <GatheringReflections meeting={meeting} canModerate={canLead} />
          </div>
        ) : (
          <GatheringReflections meeting={meeting} canModerate={canLead} />
        )
      )}
      {canLead && (
        <section
          id={showDetailTabs ? "gathering-attendance-panel" : undefined}
          role={showDetailTabs ? "tabpanel" : undefined}
          aria-labelledby={showDetailTabs ? "gathering-attendance-tab" : undefined}
          hidden={showDetailTabs && detailTab !== "attendance"}
          className="paper-panel mt-7 p-6 sm:p-8"
        >
          {lifecycle === "attendance_pending" && (
            <div className="mb-7 rounded-xl border border-olive/25 bg-parchment p-4" role="status">
              <p className="font-medium text-olive">Attendance needs review</p>
              <p className="mt-1 text-sm text-muted">Save the final roster, then complete this gathering.</p>
            </div>
          )}
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="page-kicker">Leader view</p>
              <h2 className="mt-1 font-display text-3xl">
                RSVPs and attendance
              </h2>
              <p className="mt-2 text-sm text-muted">
                People are recorded in SheepCount attendance. New visitors are
                saved to Outreach until SheepCount moves them to People.
              </p>
            </div>
            {saved && meeting.status !== "completed" && (
              <span className="flex items-center gap-2 text-sm text-olive">
                <Check size={16} />
                Saved
              </span>
            )}
          </div>
          <div className="mt-7 grid gap-8 md:grid-cols-2">
            <div>
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-medium">People</h3>
                {(attendanceEditable || canOpenCheckin) && (
                  <div className="flex flex-wrap justify-end gap-x-4 gap-y-2">
                    {attendanceEditable && (
                      <>
                        <button
                          className="text-link"
                          onClick={() => setMemberPickerOpen(true)}
                        >
                          <UserPlus size={15} /> Add existing person
                        </button>
                        <button className="text-link" onClick={() => openWalkIn(null)}>
                          <UserPlus size={15} /> Add newcomer
                        </button>
                      </>
                    )}
                    {canOpenCheckin && (
                      <button className="text-link" onClick={() => setCheckinOpen(true)}>
                        <QrCode size={15} /> QR check-in
                      </button>
                    )}
                  </div>
                )}
              </div>
              <div className="mt-3 space-y-2">
                {attendanceMembers.map((member) => (
                  <label
                    key={member.id}
                    className="flex items-center gap-3 rounded-xl border border-line p-3 text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={selected.includes(member.id)}
                      disabled={!attendanceEditable}
                      onChange={(event) => {
                        setSaved(false);
                        setSelected(
                          event.target.checked
                            ? [...selected, member.id]
                            : selected.filter((id) => id !== member.id),
                        );
                      }}
                    />
                    <Avatar person={member} size="sm" />
                    {member.fullName}
                    <span className="ml-auto text-xs text-muted">
                      {rsvpLabel(meeting.rsvps[member.id])}
                    </span>
                  </label>
                ))}
                {otherPeople.map((person) => (
                  <label
                    key={person.id}
                    className="flex items-center gap-3 rounded-xl border border-line p-3 text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={selected.includes(person.id)}
                      disabled={!attendanceEditable}
                      onChange={(event) => {
                        setSaved(false);
                        setSelected(
                          event.target.checked
                            ? Array.from(new Set([...selected, person.id]))
                            : selected.filter((id) => id !== person.id),
                        );
                      }}
                    />
                    <span>{person.fullName}</span>
                    <span className="ml-auto text-xs text-muted">
                      Organization member
                    </span>
                  </label>
                ))}
              </div>
            </div>
            <div>
              <h3 className="font-medium">Visitors and guest RSVPs</h3>
              <div className="mt-3 space-y-2">
                {newcomers.map((person, index) => (
                  <div
                    key={`${person.firstName}-${person.lastName}-${person.birthdate}-${index}`}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-line p-3 text-sm"
                  >
                    <span className="min-w-0 basis-full break-words sm:basis-auto sm:flex-1">{person.firstName} {person.lastName}</span>
                    <span className="mr-auto shrink-0 sm:mr-0 text-xs text-muted">
                      {person.personId ? "In People" : person.contactId ? "In Outreach" : "New visitor"} · not saved
                    </span>
                    <button
                      type="button"
                      className="text-link shrink-0"
                      aria-label={`Remove ${person.firstName} ${person.lastName}`}
                      onClick={() => {
                        setNewcomers((items) => items.filter((item) => item !== person));
                        setWalkInNotice("");
                      }}
                    >
                      Remove
                    </button>
                  </div>
                ))}
                {otherVisitors.filter((visitor) => !stagedContactIds.has(visitor.contactId)).map((visitor) => (
                  <label
                    key={visitor.contactId}
                    className="flex items-center gap-3 rounded-xl border border-line p-3 text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={visitorSelected.includes(visitor.contactId)}
                      disabled={!attendanceEditable}
                      onChange={(event) => {
                        setSaved(false);
                        setVisitorSelected(toggled(visitorSelected, visitor.contactId, event.target.checked));
                      }}
                    />
                    <span className="min-w-0 break-words">{visitor.fullName}</span>
                    <span className="ml-auto shrink-0 text-xs text-muted">In Outreach</span>
                  </label>
                ))}
                {guestLoadError ? (
                  <p className="form-error" role="alert">{guestLoadError}</p>
                ) : guests.length ? (
                  guests.filter((guest) => !stagedGuestIds.has(guest.id)).map((guest) => (
                    <div
                      key={guest.id}
                      className="flex items-center gap-3 rounded-xl border border-line p-3 text-sm"
                    >
                      <label className="flex min-w-0 flex-1 items-center gap-3">
                        <input
                          type="checkbox"
                          checked={guestSelected.includes(guest.id)}
                          disabled={!attendanceEditable}
                          onChange={(event) => {
                            setSaved(false);
                            setGuestSelected(toggled(guestSelected, guest.id, event.target.checked));
                            if (guest.outreach_contact_id)
                              setVisitorSelected(toggled(visitorSelected, guest.outreach_contact_id, event.target.checked));
                          }}
                        />
                        <span className="min-w-0 break-words">{guest.guest_name}</span>
                        <span className="ml-auto shrink-0 text-xs text-muted">
                          {guest.converted_person_id
                            ? "Matched"
                            : guest.outreach_contact_id
                              ? "In Outreach"
                              : guest.entry_source === "walk_in"
                                ? "Visitor"
                                : rsvpLabel(guest.status)}
                        </span>
                      </label>
                      {attendanceEditable && !guest.converted_person_id && !guest.outreach_contact_id && (
                        <button
                          type="button"
                          className="text-link shrink-0"
                          aria-label={`Add details for ${guest.guest_name}`}
                          onClick={() => openWalkIn(guest)}
                        >
                          Add details
                        </button>
                      )}
                    </div>
                  ))
                ) : newcomers.length || otherVisitors.length ? null : (
                  <p className="text-sm text-muted">No guest RSVPs yet.</p>
                )}
              </div>
            </div>
          </div>
          {walkInNotice && (
            <p
              role="status"
              className="mt-5 rounded-xl bg-parchment p-4 text-sm text-muted"
            >
              {walkInNotice}
            </p>
          )}
          <div className="mt-7 border-t border-line pt-6">
            <label className="field-label">
              Private leader notes
              <textarea
                className="field min-h-28"
                maxLength={2000}
                disabled={!attendanceEditable}
                value={closeoutNotes}
                onChange={(event) => {
                  setSaved(false);
                  setCloseoutNotes(event.target.value);
                }}
              />
            </label>
            <p className="mt-2 text-xs text-muted">
              Visible only to gathering leaders and organization administrators.
            </p>
          </div>
          <div className="mt-7 border-t border-line pt-6">
            <div className="flex flex-wrap items-center gap-3">
              {attendanceEditable && (
                <button
                  className={meeting.status === "completed" ? "secondary-button" : "primary-button"}
                  onClick={() => void persistCloseout(false)}
                  disabled={attendanceBusy || !attendanceEditable}
                >
                  {attendanceBusy
                    ? "Saving…"
                    : meeting.status === "completed"
                      ? "Save corrections"
                      : "Save draft"}
                </button>
              )}
              {meeting.status !== "completed" && lifecycle === "attendance_pending" ? (
                <button
                  className="primary-button"
                  onClick={() => setCompletionConfirmOpen(true)}
                  disabled={completionBusy}
                >
                  {completionBusy ? "Completing…" : "Complete gathering"}
                </button>
              ) : null}
            </div>
            {lifecycle === "upcoming" && (
              <p className="mt-3 text-xs leading-5 text-muted">
                Attendance becomes available when the gathering begins.
              </p>
            )}
            {lifecycle === "live" && (
              <p className="mt-3 text-xs leading-5 text-muted">
                Record attendance now. Completion becomes available after the gathering ends.
              </p>
            )}
            {meeting.status === "completed" && closeout?.editableUntil && (
              <p className="mt-3 text-xs leading-5 text-muted">
                {closeout.canEdit
                  ? `Attendance and private notes can be corrected until ${new Date(closeout.editableUntil).toLocaleString()}.`
                  : `This closeout was permanently locked on ${new Date(closeout.editableUntil).toLocaleString()}.`}
              </p>
            )}
            {saved && (
              <p className="mt-3 text-sm text-olive" role="status">
                Closeout saved. This gathering is still {meeting.status}.
              </p>
            )}
            {attendanceError && (
              <p className="form-error mt-3" role="alert">
                {attendanceError}
              </p>
            )}
            {completionError && (
              <p className="form-error mt-3" role="alert">
                {completionError}
              </p>
            )}
          </div>
        </section>
      )}
      {deleteConfirmOpen && (
        <DeleteGatheringModal
          meeting={meeting}
          onClose={() => setDeleteConfirmOpen(false)}
          onDeleted={() => navigate("/gatherings")}
        />
      )}
      {completionConfirmOpen && (
        <Modal title="Complete this gathering?" onClose={() => setCompletionConfirmOpen(false)}>
          <p className="leading-7 text-muted">
            Attendance, newcomers, and private leader notes will be saved together. Corrections are allowed for seven days, then the closeout is permanently locked.
          </p>
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <button className="secondary-button" onClick={() => setCompletionConfirmOpen(false)}>Cancel</button>
            <button className="primary-button" disabled={completionBusy} onClick={() => void completeGathering()}>
              {completionBusy ? "Completing…" : "Complete gathering"}
            </button>
          </div>
        </Modal>
      )}
      {walkInOpen && (
        <WalkInVisitorModal
          {...(walkInGuest && {
            title: "Complete guest details",
            submitLabel: "Save details",
            allowAnother: false,
            initial: {
              firstName: walkInGuest.guest_name.trim().split(/\s+/)[0],
              lastName: walkInGuest.guest_name.trim().split(/\s+/).slice(1).join(" "),
              phone: walkInGuest.phone,
            },
          })}
          busy={false}
          error=""
          onCheck={demoMode || !supabase
            ? undefined
            : (input) => checkVisitor(supabase!, data.organization.id, input, walkInGuest?.email)}
          onAdd={addWalkIn}
          onClose={() => setWalkInOpen(false)}
        />
      )}
      {memberPickerOpen && (
        <AttendancePersonPickerModal
          gatheringId={meeting.id}
          existingIds={[
            ...attendanceMembers.map((member) => member.id),
            ...additionalPeople.map((person) => person.id),
            ...visitors.map((visitor) => visitor.contactId),
          ]}
          fallbackPeople={(data.organizationMembers ?? data.members).map(
            (member) => ({
              id: member.id,
              fullName: member.fullName,
              email: member.email,
            }),
          )}
          onAdd={addExisting}
          onClose={() => setMemberPickerOpen(false)}
        />
      )}
      {checkinOpen && (
        <CheckinQrModal meeting={meeting} onClose={() => setCheckinOpen(false)} />
      )}
    </div>
  );
}

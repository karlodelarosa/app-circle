import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  ArrowLeft,
  CalendarDays,
  Check,
  Copy,
  MapPin,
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
import { GatheringReflections } from "../components/GatheringReflections";
import { Modal } from "../components/Modal";
import { DeleteGatheringModal } from "../components/DeleteGatheringModal";
import {
  WalkInVisitorModal,
  type WalkInVisitorInput,
} from "../components/WalkInVisitorModal";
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
  loadGatheringAttendance,
  saveGatheringCloseout,
} from "../services/circles";
import type {
  AttendancePersonSummary,
  GatheringCloseout,
  RsvpStatus,
} from "../types";

const rsvpOptions: { value: RsvpStatus; label: string }[] = [
  { value: "attending", label: "I’m going" },
  { value: "tentative", label: "Maybe" },
  { value: "declined", label: "Can’t go" },
];

type GatheringDetailTab = "notes" | "attendance";

export function GatheringDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, demoMode, refresh, setRsvp } = useCircles();
  const standalone = useStandalone();
  const [guests, setGuests] = useState<
    {
      id: string;
      guest_name: string;
      status: RsvpStatus;
      email: string;
      phone: string;
      entry_source?: "rsvp" | "walk_in";
      converted_person_id?: string;
      attended_at?: string;
    }[]
  >([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [guestSelected, setGuestSelected] = useState<string[]>([]);
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [memberPickerOpen, setMemberPickerOpen] = useState(false);
  const [additionalPeople, setAdditionalPeople] = useState<
    AttendancePersonSummary[]
  >([]);
  const [walkInBusy, setWalkInBusy] = useState(false);
  const [walkInError, setWalkInError] = useState("");
  const [walkInNotice, setWalkInNotice] = useState("");
  const [newcomers, setNewcomers] = useState<WalkInVisitorInput[]>([]);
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
    setNewcomers([]);
    setAdditionalPeople([]);
    setCloseoutNotes("");
    setCloseout(null);
    setSaved(false);
    setDetailTab("notes");
  }, [meeting]);
  useEffect(() => {
    if (!meeting || demoMode || !supabase || !canLead) return;
    let active = true;
    setGuestLoadError("");
    void Promise.all([
      loadGatheringAttendance(supabase, meeting.id),
      supabase
        .from("circle_guest_rsvps")
        .select("id,guest_name,status,email,phone,entry_source,converted_person_id,attended_at")
        .eq("gathering_id", meeting.id),
    ])
        .then(([attendance, { data: rows, error }]) => {
          if (!active) return;
          if (error) {
            setGuestLoadError(getErrorMessage(error, "Guest RSVPs could not be loaded."));
            return;
          }
          setGuests(rows ?? []);
          setCloseout(attendance);
          setCloseoutNotes(attendance.notes);
          if (attendance.saved) {
            setSelected(attendance.personIds);
            setGuestSelected(attendance.guestRsvpIds);
            const rosterIds = new Set(
              (meeting.scope === "organization"
                ? data?.organizationMembers ?? []
                : data?.members ?? []
              ).map((member) => member.id),
            );
            setAdditionalPeople(
              attendance.attendees
                .filter((person) => !rosterIds.has(person.personId))
                .map((person) => ({
                  id: person.personId,
                  fullName: person.fullName,
                  email: "",
                })),
            );
            setSaved(true);
          }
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
  }, [meeting, canLead, demoMode, data?.members, data?.organizationMembers]);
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
      const result = !demoMode && supabase
        ? await saveGatheringCloseout(supabase, meeting.id, {
            personIds: selected,
            guestRsvpIds: guestSelected,
            newcomers,
            notes: closeoutNotes,
            complete,
          })
        : {
            saved: true,
            status: complete ? "completed" : meeting.status,
            personIds: selected,
            guestRsvpIds: guestSelected,
            attendees: newcomers.map((person) => ({
              personId: crypto.randomUUID(),
              fullName: `${person.firstName} ${person.lastName}`,
              isProspect: true,
            })),
            notes: closeoutNotes,
            finalizedAt: complete ? new Date().toISOString() : undefined,
            editableUntil: complete
              ? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
              : undefined,
            canEdit: true,
          } satisfies GatheringCloseout;
      setCloseout(result);
      setSelected(result.personIds);
      setGuestSelected(result.guestRsvpIds);
      setNewcomers([]);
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
  const addWalkIn = async (input: WalkInVisitorInput) => {
    setWalkInBusy(true);
    setWalkInError("");
    try {
      const fullName = `${input.firstName} ${input.lastName}`;
      setNewcomers((items) => [...items, input]);
      setSaved(false);
      setWalkInNotice(
        `${fullName} is staged. Save the closeout to match or create their Prospect record.`,
      );
      return true;
    } catch (cause) {
      setWalkInError(
        getErrorMessage(cause, "The newcomer could not be staged."),
      );
      return false;
    } finally {
      setWalkInBusy(false);
    }
  };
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
                Known people are recorded in SheepCount attendance. Unconverted
                guests remain staged in Circles.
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
                {attendanceEditable && (
                  <div className="flex flex-wrap justify-end gap-x-4 gap-y-2">
                    <button
                      className="text-link"
                      onClick={() => setMemberPickerOpen(true)}
                    >
                      <UserPlus size={15} /> Add existing member
                    </button>
                    <button
                      className="text-link"
                      onClick={() => {
                        setWalkInError("");
                        setWalkInOpen(true);
                      }}
                    >
                      <UserPlus size={15} /> Add newcomer
                    </button>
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
                {additionalPeople.map((person) => (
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
                {newcomers.map((person, index) => (
                  <div
                    key={`${person.firstName}-${person.lastName}-${person.birthdate}-${index}`}
                    className="flex items-center gap-3 rounded-xl border border-line p-3 text-sm"
                  >
                    <span>{person.firstName} {person.lastName}</span>
                    <span className="ml-auto text-xs text-muted">Staged newcomer</span>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h3 className="font-medium">Visitors and guest RSVPs</h3>
              <div className="mt-3 space-y-2">
                {guestLoadError ? (
                  <p className="form-error" role="alert">{guestLoadError}</p>
                ) : guests.length ? (
                  guests.map((guest) => (
                    <label
                      key={guest.id}
                      className="flex items-center gap-3 rounded-xl border border-line p-3 text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={guestSelected.includes(guest.id)}
                        disabled={!attendanceEditable}
                        onChange={(event) => {
                          setSaved(false);
                          setGuestSelected(
                            event.target.checked
                              ? [...guestSelected, guest.id]
                              : guestSelected.filter((id) => id !== guest.id),
                          );
                        }}
                      />
                      <span>{guest.guest_name}</span>
                      <span className="ml-auto text-xs text-muted">
                        {guest.entry_source === "walk_in"
                          ? "Visitor"
                          : guest.converted_person_id
                            ? "Matched"
                            : rsvpLabel(guest.status)}
                      </span>
                    </label>
                  ))
                ) : (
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
          scope={meeting.scope}
          busy={walkInBusy}
          error={walkInError}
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
          ]}
          fallbackPeople={(data.organizationMembers ?? data.members).map(
            (member) => ({
              id: member.id,
              fullName: member.fullName,
              email: member.email,
            }),
          )}
          onAdd={(person) => {
            setAdditionalPeople((people) =>
              people.some((item) => item.id === person.id)
                ? people
                : [...people, person],
            );
            setSelected((ids) => Array.from(new Set([...ids, person.id])));
            setSaved(false);
          }}
          onClose={() => setMemberPickerOpen(false)}
        />
      )}
    </div>
  );
}

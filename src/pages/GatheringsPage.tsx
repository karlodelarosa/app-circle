import {
  BookOpen,
  ClipboardCheck,
  CalendarDays,
  CalendarX2,
  ChevronRight,
  Copy,
  MapPin,
  MoreHorizontal,
  Pencil,
  Plus,
  QrCode,
  Share2,
  Trash2,
  Users,
} from "lucide-react";
import { useState } from "react";
import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useCircles } from "../AppContext";
import { DeleteGatheringModal } from "../components/DeleteGatheringModal";
import { MeetingForm } from "../components/MeetingForm";
import { Modal } from "../components/Modal";
import { formatDate, formatTime } from "../lib/format";
import { gatheringLifecycle, gatheringRelativeStatus } from "../lib/gatheringLifecycle";
import { gatheringCoverImage } from "../lib/images";
import { gatheringShareUrl } from "../lib/publicLinks";
import { copyText, shareLink } from "../lib/share";
import type { Meeting } from "../types";

function GuestInvitationShare({
  meeting,
  organizationSlug,
}: {
  meeting: Meeting;
  organizationSlug: string;
}) {
  const [qr, setQr] = useState("");
  const [status, setStatus] = useState("");
  const link = gatheringShareUrl(organizationSlug, meeting.slug || "");
  useEffect(() => {
    void import("qrcode")
      .then(({ default: QRCode }) =>
        QRCode.toDataURL(link, {
          width: 320,
          margin: 2,
          color: { dark: "#292B24", light: "#FCFAF5" },
        }),
      )
      .then(setQr);
  }, [link]);
  return (
    <div className="text-center">
      {qr && (
        <img
          src={qr}
          alt={`QR code for the ${meeting.title} guest invitation`}
          className="mx-auto w-full max-w-72 rounded-xl border border-line"
        />
      )}
      <p className="mt-5 text-sm leading-6 text-muted">
        Guests can view this gathering and RSVP without creating a SheepCount
        People record.
      </p>
      <button
        className="primary-button mt-5 w-full"
        onClick={() => {
          setStatus("");
          void copyText(link)
            .then(() => setStatus("RSVP link copied."))
            .catch(() => setStatus("The RSVP link could not be copied."));
        }}
      >
        <Copy size={16} /> Copy RSVP link
      </button>
      {status && (
        <p className="mt-3 text-sm text-muted" role="status">
          {status}
        </p>
      )}
    </div>
  );
}

export function GatheringsPage() {
  const { data, cancelMeeting } = useCircles();
  const [editing, setEditing] = useState<Meeting | "new" | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [sharing, setSharing] = useState<Meeting | null>(null);
  const [deleting, setDeleting] = useState<Meeting | null>(null);
  const [shareStatus, setShareStatus] = useState("");
  if (!data) return null;
  const isLeader =
    data.currentUser.role === "admin" || data.group?.role === "leader";
  const base = "";
  const meetings = data.accessibleMeetings ?? data.meetings;
  const canManageMeeting = (meeting: Meeting) =>
    meeting.accessLevel
      ? meeting.accessLevel === "manage"
      : (meeting.canManage ?? data.currentUser.role !== "member");
  const upcoming = meetings
    .filter((item) => {
      const lifecycle = gatheringLifecycle(item);
      return lifecycle === "upcoming" || lifecycle === "live";
    })
    .sort((a, b) => a.meetingDate.localeCompare(b.meetingDate));
  const needsAttention = meetings
    .filter(
      (item) =>
        gatheringLifecycle(item) === "attendance_pending" &&
        canManageMeeting(item),
    )
    .sort((a, b) => b.meetingDate.localeCompare(a.meetingDate));
  const previous = meetings
    .filter((item) => {
      const lifecycle = gatheringLifecycle(item);
      if (lifecycle === "completed" || lifecycle === "cancelled") return true;
      return lifecycle === "attendance_pending" && !canManageMeeting(item);
    })
    .sort((a, b) => b.meetingDate.localeCompare(a.meetingDate));
  const copyInvitation = async (meeting: Meeting) => {
    setShareStatus("");
    try {
      await copyText(
        gatheringShareUrl(data.organization.slug, meeting.slug || ""),
      );
      setShareStatus(`RSVP link for ${meeting.title} copied.`);
    } catch {
      setShareStatus("The RSVP link could not be copied.");
    }
  };
  const shareInvitation = async (meeting: Meeting) => {
    setShareStatus("");
    try {
      const result = await shareLink(
        meeting.title,
        gatheringShareUrl(data.organization.slug, meeting.slug || ""),
      );
      if (result === "copied")
        setShareStatus(`RSVP link for ${meeting.title} copied.`);
    } catch {
      setShareStatus("The invitation could not be shared.");
    }
  };
  const destinationLabel = (meeting: Meeting) =>
    meeting.scope === "organization"
      ? "Entire organization"
      : meeting.destinationName ||
        data.groups.find((group) => group.id === meeting.groupId)?.name ||
        "Circle gathering";
  const actionMenu = (meeting: Meeting, allowEdit = false) => {
    const canManage = canManageMeeting(meeting);
    if (!canManage) return null;
    return (
      <div className="relative">
        <button
          className="icon-button"
          onClick={() => setMenu(menu === meeting.id ? null : meeting.id)}
          aria-label={`Actions for ${meeting.title}`}
          aria-haspopup="menu"
          aria-expanded={menu === meeting.id}
        >
          <MoreHorizontal size={19} />
        </button>
        {menu === meeting.id && (
          <div className="action-menu" role="menu">
            {allowEdit && meeting.status !== "cancelled" && (
              <button
                role="menuitem"
                onClick={() => {
                  setEditing(meeting);
                  setMenu(null);
                }}
              >
                <Pencil size={15} /> Edit gathering
              </button>
            )}
            {allowEdit && meeting.status !== "cancelled" && (
              <button
                role="menuitem"
                onClick={() => {
                  if (
                    window.confirm(
                      "Cancel this gathering? Members will continue to see it as cancelled.",
                    )
                  )
                    void cancelMeeting(meeting.id);
                  setMenu(null);
                }}
              >
                <CalendarX2 size={15} /> Cancel gathering
              </button>
            )}
            <button
              role="menuitem"
              className="text-red-700"
              onClick={() => {
                setDeleting(meeting);
                setMenu(null);
              }}
            >
              <Trash2 size={15} /> Delete gathering
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="gatherings-page">
      <div className="page-heading gatherings-heading">
        <svg className="gatherings-landscape" viewBox="0 0 900 130" preserveAspectRatio="none" aria-hidden="true"><path d="M0 130C140 110 180 130 290 85S420 130 520 70 650 5 730 30 850 50 900 90V130Z" fill="#A8AD91" opacity=".22"/><path d="M0 130C130 110 140 125 220 95S310 80 380 100 460 70 530 70 650 110 720 95 830 100 900 120V130Z" fill="#969F7E" opacity=".3"/></svg>
        <div>
          <p className="page-kicker">Time around the table</p>
          <h1>Gatherings</h1>
          <p>Come as you are. Leave a little more rooted.</p>
        </div>
        {isLeader && (
          <button className="primary-button" onClick={() => setEditing("new")}>
            <Plus size={17} /> Plan a gathering
          </button>
        )}
      </div>
      {shareStatus && (
        <p className="mt-5 rounded-xl bg-paper px-4 py-3 text-sm text-muted" role="status">
          {shareStatus}
        </p>
      )}
      <section className="mt-8">
        <h2 className="subheading gatherings-section-title"><CalendarDays aria-hidden="true" /> Upcoming gatherings</h2>
        {upcoming.length ? (
          <div className="gatherings-upcoming mt-5">
            {upcoming.map((meeting, index) => {
              const lifecycle = gatheringLifecycle(meeting);
              const attending = Object.values(meeting.rsvps).filter(
                (status) => status === "attending",
              ).length + (meeting.guestRsvpCounts?.attending ?? 0);
              const canManage = canManageMeeting(meeting);
              return (
                <article
                  key={meeting.id}
                  className={`gathering-card ${meeting.status === "cancelled" ? "opacity-60" : ""}`}
                >
                  <Link className="gathering-cover" to={`${base}/gatherings/${meeting.id}`} aria-label={`View ${meeting.title}`}>
                    <img src={gatheringCoverImage(meeting.id, meeting.coverUrl)} alt="" />
                  </Link>
                  <div className="gathering-card-heading">
                      <div className="min-w-0">
                        {index === 0 && <span className="next-gathering-badge">Next gathering</span>}
                        <div className="flex items-center gap-2">
                          <h3><Link to={`${base}/gatherings/${meeting.id}`}>{meeting.title}</Link></h3>
                          {meeting.status === "cancelled" && (
                            <span className="status-badge">Cancelled</span>
                          )}
                          {lifecycle === "live" && (
                            <span className="status-badge">Happening now</span>
                          )}
                        </div>

                      </div>
                      {actionMenu(meeting, true)}
                  </div>
                  <div className="gathering-card-body">
                    <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted">
                      <span>
                        <CalendarDays size={15} /> {formatDate(meeting.meetingDate, { month: "short", day: "numeric", year: "numeric" })} · {formatTime(meeting.meetingDate)}
                      </span>
                      <span>
                        <MapPin size={15} /> {meeting.location}
                      </span>
                      <span>
                        <Users size={15} /> {attending} going
                      </span>
                    </div>
                    <div className="gathering-tags"><span className="status-badge">{destinationLabel(meeting)}</span>{meeting.studyTopic && <span className="gathering-topic">{meeting.studyTopic}</span>}</div>
                    {canManage &&
                      meeting.status === "scheduled" &&
                      meeting.visibility === "public" &&
                      meeting.guestRsvpEnabled &&
                      meeting.slug && (
                        <div className="gathering-share-actions">
                          <button
                            className="primary-button gathering-share-primary"
                            onClick={() => void shareInvitation(meeting)}
                          >
                            <Share2 size={15} /> Share invitation
                          </button>
                          <button
                            className="secondary-button"
                            onClick={() => setSharing(meeting)}
                          >
                            <QrCode size={15} /> QR code
                          </button>
                          <button
                            className="secondary-button"
                            onClick={() => void copyInvitation(meeting)}
                          >
                            <Copy size={15} /> Copy link
                          </button>
                        </div>
                      )}
                    <Link
                      to={`${base}/gatherings/${meeting.id}`}
                      className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-olive"
                    >
                      View gathering <ChevronRight size={15} />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="empty-state mt-4">
            <CalendarDays />
            <h2>No gathering planned</h2>
            <p>
              {isLeader
                ? "Plan the next time your circle will meet."
                : "Your leader will share the next gathering here."}
            </p>
          </div>
        )}
      </section>
      {needsAttention.length > 0 && (
        <section className="gatherings-attention" aria-labelledby="needs-attention-heading">
          <div className="section-heading">
            <ClipboardCheck aria-hidden="true" />
            <div>
              <h2 id="needs-attention-heading">Needs attention</h2>
              <p>Review attendance and close out these gatherings.</p>
            </div>
          </div>
          <div className="space-y-3">
            {needsAttention.map((meeting) => (
              <article key={meeting.id} className="flex flex-col gap-4 rounded-2xl border border-olive/20 bg-paper p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-2xl">{meeting.title}</h3>
                    <span className="status-badge">Attendance pending</span>
                    <span className="status-badge">
                      {destinationLabel(meeting)}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-muted">{gatheringRelativeStatus(meeting.endsAt)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    to={`${base}/gatherings/${meeting.id}`}
                    className="primary-button justify-center"
                    aria-label={`Review attendance for ${meeting.title}`}
                  >
                    Review attendance <ChevronRight size={15} />
                  </Link>
                  {actionMenu(meeting)}
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
      <section className="gatherings-history mt-7" id="study-table">
        <div className="section-heading">
          <div>
            <h2 className="gatherings-section-title"><BookOpen aria-hidden="true" /> From our study table</h2>
            <p>Notes and passages from previous gatherings.</p>
          </div>
        </div>
        <div className="divide-y divide-line">
          {previous.map((meeting) => (
            <div key={meeting.id} className="study-row">
              <Link
                to={`${base}/gatherings/${meeting.id}`}
                className="min-w-0 flex-1"
              >
                <img className="study-cover" src={gatheringCoverImage(meeting.id, meeting.coverUrl)} alt="" loading="lazy" />
                <div className="study-copy">
                <div className="text-xs text-muted">
                  {formatDate(meeting.meetingDate, {
                    month: "long",
                    day: "numeric",
                    year: "numeric",
                  })}
                </div>
                <h3>{meeting.title}</h3>
                <p>{meeting.studyTopic}</p>
                <span className="status-badge mt-2 inline-flex">
                  {destinationLabel(meeting)}
                </span>
                </div>
              </Link>
              <div className="flex items-center gap-2">
                {actionMenu(meeting)}
                <ChevronRight size={18} aria-hidden="true" />
              </div>
            </div>
          ))}
        </div>
      </section>
      {editing && (
        <Modal
          title={editing === "new" ? "Plan a gathering" : "Edit gathering"}
          onClose={() => setEditing(null)}
        >
          <MeetingForm
            meeting={editing === "new" ? undefined : editing}
            onDone={() => setEditing(null)}
          />
        </Modal>
      )}
      {sharing && (
        <Modal title="Guest invitation" onClose={() => setSharing(null)}>
          <GuestInvitationShare
            meeting={sharing}
            organizationSlug={data.organization.slug}
          />
        </Modal>
      )}
      {deleting && (
        <DeleteGatheringModal
          meeting={deleting}
          onClose={() => setDeleting(null)}
        />
      )}
    </div>
  );
}

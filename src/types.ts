export type Role = "admin" | "leader" | "member";
export type RsvpStatus = "attending" | "tentative" | "declined";
export type MeetingStatus = "scheduled" | "completed" | "cancelled";
export type ConnectionStatus =
  "new" | "contacted" | "visited" | "connected" | "closed";
export type ContactPreference = "email" | "phone" | "either";
export type CellGroupSignupStatus = "unassigned" | "placed";
export type CellGroupSignupSource =
  "public" | "guest_self" | "leader_conversion";
export type PrayerCategory =
  "Family" | "Work or School" | "Health" | "Spiritual Growth" | "Other";
export type PrayerScope = "circle" | "organization";

export interface Profile {
  id: string;
  personId?: string;
  fullName: string;
  email: string;
  avatarUrl?: string;
}

export interface Member extends Profile {
  membershipId: string;
  role: Role;
  account?: MemberAccountStatus;
  discipleshipBadge: boolean;
  badgeSource?: "manual" | "system_grandfathered";
  badgeAwardedAt?: string;
  leadershipStatus?: "approved" | "revoked";
}

export interface AccountTransition {
  action:
    | "generated_to_sheepcount"
    | "leadership_approved"
    | "badge_awarded"
    | "badge_revoked"
    | "login_replaced";
  note: string;
  createdAt: string;
}

export interface MemberAccountStatus {
  status: "none" | "active" | "inactive";
  kind?: "existing" | "generated";
  loginId?: string;
  mustChangePassword: boolean;
  transitions: AccountTransition[];
}

export interface ApprovedLeader {
  personId: string;
  fullName: string;
  email: string;
  accountStatus?: "none" | "active" | "inactive";
  accountKind?: "existing" | "generated";
  activeGroupCount?: number;
}

export interface Group {
  id: string;
  organizationId: string;
  name: string;
  description: string;
  regularSchedule: string;
  location: string;
  leaderId?: string;
  role: Role;
  slug?: string;
  coverUrl?: string;
  isPublic?: boolean;
}

export interface CircleDetailsInput {
  name: string;
  description: string;
  location: string;
}

export interface AttendancePersonSummary {
  id: string;
  fullName: string;
  email: string;
  /** A visitor is an Outreach contact who is not in People yet. */
  kind?: "person" | "visitor";
}

export interface CirclePublicListing {
  id: string;
  organizationId: string;
  groupId: string;
  slug: string;
  description: string;
  coverUrl?: string;
  isPublished: boolean;
}

export interface GuestConnectionActivity {
  id: string;
  type:
    | "note"
    | "contacted"
    | "claimed"
    | "unclaimed"
    | "status_changed"
    | "converted";
  body: string;
  createdAt: string;
}

export interface GuestConnection {
  id: string;
  organizationId: string;
  groupId?: string;
  groupName: string;
  name: string;
  email: string;
  phone: string;
  preferredContact: ContactPreference;
  followUpOptIn: boolean;
  consentedAt?: string;
  status: ConnectionStatus;
  claimedByPersonId?: string;
  claimedByName?: string;
  convertedPersonId?: string;
  outreachContactId?: string | null;
  /** Set once the Outreach contact was moved to People. */
  outreachPersonId?: string | null;
  lastActivityAt: string;
  rsvpCount: number;
  interestCount: number;
  attended: boolean;
  rsvps?: {
    id: string;
    gatheringId: string;
    title: string;
    startsAt: string;
    status: RsvpStatus;
    attendedAt?: string;
  }[];
  interests?: {
    id: string;
    message: string;
    status: string;
    createdAt: string;
  }[];
  activities?: GuestConnectionActivity[];
}

export interface CellGroupSignup {
  id: string;
  organizationId: string;
  /** Empty while the person is still in Outreach. */
  personId: string | null;
  firstName: string;
  lastName: string;
  fullName: string;
  birthdate: string;
  birthdateDiscrepancy?: string | null;
  phone: string;
  facebookContact: string;
  status: CellGroupSignupStatus;
  source: CellGroupSignupSource;
  sourceGuestConnectionId?: string;
  consentedAt: string;
  placedGroupId?: string;
  placedGroupName?: string;
  placedByPersonId?: string;
  placedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CellGroupSignupInput {
  firstName: string;
  lastName: string;
  birthdate: string;
  phone: string;
  facebookContact: string;
  consent: boolean;
  guestRsvpId?: string;
}

export interface CellGroupSignupResult {
  ok: boolean;
}

export interface Organization {
  id: string;
  name: string;
  imageUrl?: string;
  subscriptionStatus: string;
  circlesEnabled: boolean;
  slug: string;
  timezone?: string;
  publicDescription?: string;
}

export interface Meeting {
  id: string;
  accessLevel?: "manage" | "participate" | "view";
  groupId?: string;
  scope?: "circle" | "organization";
  destinationName?: string;
  canManage?: boolean;
  title: string;
  meetingDate: string;
  endsAt: string;
  location: string;
  studyTopic: string;
  notes: string;
  status: MeetingStatus;
  createdBy: string;
  assignedLeaderId?: string;
  checkinCode?: string;
  checkinClosesAt?: string;
  rsvps: Record<string, RsvpStatus>;
  guestRsvpCounts?: Partial<Record<RsvpStatus, number>>;
  organizationId?: string;
  slug?: string;
  summary?: string;
  coverUrl?: string;
  visibility?: "private" | "public";
  publishedAt?: string;
  guestRsvpEnabled?: boolean;
  assignmentConfirmedAt?: string;
}

export type DeleteMeetingResult =
  | { deleted: true }
  | { deleted: false; reason: "has_activity" };

export interface GatheringReflection {
  id: string;
  gatheringId: string;
  organizationId: string;
  authorPersonId: string;
  authorName: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  scope?: FeedAudience;
  groupId?: string;
}

export type FeedAudience = "organization" | "circle";
export type FeedReactionType = "like" | "amen" | "celebrate" | "support";
export type CommunityProfileVisibility = "organization" | "shared_circle" | "hidden";
export type PrayerUpdateType = "progress" | "praise" | "answered" | "reopened";
export type FeedReportReason = "spam" | "harassment" | "privacy" | "inappropriate" | "other";
export type FeedItemType =
  | "post"
  | "reflection"
  | "prayer"
  | "gathering"
  | "announcement";

export interface FeedPhoto {
  id: string;
  url: string;
  altText: string;
  displayOrder: number;
}

export interface FeedComment {
  id: string;
  authorPersonId: string;
  authorName: string;
  authorAvatarUrl?: string;
  body: string;
  createdAt: string;
  updatedAt?: string;
  canEdit?: boolean;
  canModerate?: boolean;
}

export interface FeedCommentPage {
  comments: FeedComment[];
  nextCursor?: FeedCursor;
}

export interface FeedReactionSummary {
  like: number;
  amen: number;
  celebrate: number;
  support: number;
}

export interface PrayerUpdate {
  id: string;
  prayerId: string;
  authorPersonId: string;
  authorName: string;
  type: PrayerUpdateType;
  body: string;
  createdAt: string;
  updatedAt?: string;
  canEdit?: boolean;
  canModerate?: boolean;
}

export interface FeedReport {
  id: string;
  feedItemId: string;
  reporterPersonId: string;
  reason: FeedReportReason;
  note?: string;
  status: "open" | "resolved" | "dismissed";
  createdAt: string;
}

export interface FeedModerationReport extends FeedReport {
  reporterName: string;
  updatedAt: string;
  item?: CommunityFeedItem;
}

export interface PersonallyHiddenFeedItem {
  id: string;
  type: FeedItemType;
  authorName: string;
  title?: string;
  body?: string;
  hiddenAt: string;
}

export interface FeedSubscription {
  feedItemId: string;
  personId: string;
  createdAt: string;
}

export interface CommunityMemberProfile {
  personId: string;
  fullName: string;
  avatarUrl?: string;
  bio?: string;
  bioVisibility: CommunityProfileVisibility;
  joinDate?: string;
  joinDateVisibility: CommunityProfileVisibility;
  circles: Array<{ id: string; name: string; role?: string }>;
  recentItems: CommunityFeedItem[];
  canEdit: boolean;
}

export interface BibleReadingHighlight {
  translation: "niv" | "asd" | "bsb" | "asv";
  book: string;
  chapter: number;
  verse: number;
  reference: string;
  text: string;
  copyright: string;
}

export interface CommunityFeedItem {
  challengeCircleId?: string;
  challenge?: { id: string; week: number; title: string; requiresPhoto: boolean; late: boolean };
  bibleReading?: BibleReadingHighlight;
  id: string;
  type: FeedItemType;
  sourceId?: string;
  audience: FeedAudience;
  groupId?: string;
  destinationName: string;
  authorPersonId?: string;
  authorName: string;
  authorAvatarUrl?: string;
  title?: string;
  body?: string;
  createdAt: string;
  activityAt?: string;
  updatedAt?: string;
  gatheringId?: string;
  gatheringTitle?: string;
  gatheringDate?: string;
  prayer?: PrayerRequest;
  meeting?: Meeting;
  photos: FeedPhoto[];
  comments: FeedComment[];
  commentCount: number;
  commentsEnabled?: boolean;
  likeCount: number;
  likedByMe: boolean;
  reactionSummary?: FeedReactionSummary;
  myReaction?: FeedReactionType;
  savedByMe?: boolean;
  followedByMe?: boolean;
  isPinned?: boolean;
  isNew?: boolean;
  latestPrayerUpdate?: PrayerUpdate;
  canEdit: boolean;
  canModerate: boolean;
  canPin?: boolean;
  isHidden?: boolean;
}

export interface FeedCursor {
  createdAt?: string;
  activityAt?: string;
  snapshotAt?: string;
  id: string;
}

export interface CommunityFeedPage {
  items: CommunityFeedItem[];
  pinnedItems?: CommunityFeedItem[];
  nextCursor?: FeedCursor;
  snapshotAt?: string;
}

export interface FeedNotification {
  id: string;
  feedItemId: string;
  kind: "comment" | "like" | "pray" | "reaction" | "prayer_update" | "report_resolved" | "challenge_rejected" | "challenge_restored";
  actorCount: number;
  actorName: string;
  readAt?: string;
  createdAt: string;
  targetCommentId?: string;
  prayerUpdateId?: string;
  challengeId?: string;
  challengeTitle?: string;
}

export interface FeedNotificationPage {
  notifications: FeedNotification[];
  nextCursor?: FeedCursor;
}

export interface VisitorDetails {
  firstName: string;
  lastName: string;
  birthdate: string;
  phone: string;
  socialContact: string;
  followUp: boolean;
}

export interface VisitorMatch {
  personId: string | null;
  contactId: string | null;
  name: string;
  reasons: ("phone" | "email" | "social" | "name")[];
}

/** "match" is certainly the same person; "possible" needs the leader's answer. */
export interface VisitorCheck {
  status: "match" | "possible" | "new";
  matches: VisitorMatch[];
}

export interface CloseoutNewcomerInput extends VisitorDetails {
  /** Set when the newcomer was recognized as someone already recorded. */
  personId?: string;
  contactId?: string;
  /** The guest RSVP these details complete, and the email it was sent with. */
  guestRsvpId?: string;
  email?: string;
}

export interface GatheringVisitor {
  contactId: string;
  fullName: string;
}

export interface GatheringCloseoutAttendee {
  personId: string;
  fullName: string;
  isProspect: boolean;
}

export interface GatheringCloseout {
  saved: boolean;
  status: MeetingStatus;
  personIds: string[];
  guestRsvpIds: string[];
  attendees: GatheringCloseoutAttendee[];
  /** Attended, but still in Outreach rather than People. */
  visitors: GatheringVisitor[];
  notes: string;
  finalizedAt?: string;
  editableUntil?: string;
  canEdit: boolean;
}

export interface Announcement {
  id: string;
  organizationId: string;
  groupId?: string;
  title: string;
  body: string;
  publishedAt: string;
  expiresAt?: string;
  isPublic: boolean;
  assignmentConfirmedAt?: string;
  destinationName?: string;
}

export interface Testimony {
  id: string;
  organizationId: string;
  groupId?: string;
  slug: string;
  title: string;
  body: string;
  authorName: string;
  authorPersonId?: string;
  imageUrl?: string;
  publishedAt: string;
  status?: "draft" | "published";
  assignmentConfirmedAt?: string;
}

export interface GalleryPhoto {
  id: string;
  imageUrl: string;
  caption?: string;
  altText: string;
}
export interface Gallery {
  id: string;
  organizationId: string;
  gatheringId?: string;
  groupId?: string;
  slug: string;
  title: string;
  description: string;
  coverUrl?: string;
  publishedAt: string;
  photos: GalleryPhoto[];
  assignmentConfirmedAt?: string;
  destinationName?: string;
  isOrganizationHighlight?: boolean;
  highlightedAt?: string;
}

export type ContentAssignmentType =
  "gathering" | "gallery" | "testimony" | "announcement";

export interface ContentAssignment {
  id: string;
  type: ContentAssignmentType;
  title: string;
  groupId?: string;
  groupName?: string;
  confirmedAt?: string;
  publishedAt?: string;
  hasParticipation: boolean;
}

export interface PublicSpace {
  organization: Organization;
  introduction: string;
  heroTitle: string;
  heroImageUrl?: string;
  gatherings: Meeting[];
  testimonies: Testimony[];
  galleries: Gallery[];
  circles: Group[];
  announcements: Announcement[];
}

export interface GuestRsvpInput {
  name: string;
  email: string;
  phone: string;
  status: RsvpStatus;
}

export interface PersonSearchResult {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  membershipType: string;
  alreadyInGroup: boolean;
}

export interface PrayerRequest {
  id: string;
  groupId?: string;
  scope: PrayerScope;
  userId: string;
  authorName: string;
  title: string;
  description: string;
  category: PrayerCategory;
  isAnswered: boolean;
  answeredNotes?: string;
  createdAt: string;
  prayerCount: number;
  prayedByMe: boolean;
  destinationName?: string;
}

export interface AppData {
  organization: Organization;
  groups: Group[];
  group: Group | null;
  members: Member[];
  meetings: Meeting[];
  accessibleMeetings?: Meeting[];
  organizationMembers?: Member[];
  dashboard?: {
    meetings: Meeting[];
    prayers: PrayerRequest[];
    announcements: Announcement[];
    galleries: Gallery[];
    highlights?: Gallery[];
  };
  prayers: PrayerRequest[];
  announcements: Announcement[];
  testimonies: Testimony[];
  galleries: Gallery[];
  publicCircleListings: CirclePublicListing[];
  approvedLeaders: ApprovedLeader[];
  contentAssignments: ContentAssignment[];
  communityFeed?: CommunityFeedItem[];
  currentUser: Profile & { role: Role; isApprovedLeader: boolean };
  connectionAttentionCount: number;
  signupAttentionCount: number;
  account: {
    kind?: "existing" | "generated";
    loginId?: string;
    mustChangePassword: boolean;
    status?: string;
  };
}

export interface MeetingInput {
  scope: "circle" | "organization";
  groupId?: string;
  title: string;
  meetingDate: string;
  endsAt: string;
  location: string;
  studyTopic: string;
  notes: string;
  summary?: string;
  visibility?: "private" | "public";
  guestRsvpEnabled?: boolean;
  coverUrl?: string;
  coverFile?: File;
  removeCover?: boolean;
}

export interface PrayerInput {
  title: string;
  description: string;
  category: PrayerCategory;
  scope: PrayerScope;
  groupId?: string;
}

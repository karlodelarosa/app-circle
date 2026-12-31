import {
  CalendarDays,
  BookOpen,
  ChevronDown,
  CircleUserRound,
  ClipboardList,
  FileText,
  Globe2,
  Home,
  HeartHandshake,
  Heart,
  KeyRound,
  LogIn,
  LogOut,
  MoreHorizontal,
  Settings,
  SlidersHorizontal,
  Sprout,
  Target,
  Users,
  WifiOff,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useCircles } from "../AppContext";
import { Avatar } from "./Avatar";
import { RouteOutlet, StandaloneRouteBar } from "./RouteExperience";
import { PwaRefreshController } from "./PwaRefreshController";
import { FeedNotifications } from "./FeedNotifications";
import { useChallengeSchedule } from "../hooks/useChallengeSchedule";

const GrowthNotices = lazy(() => import("./GrowthNotices").then((module) => ({ default: module.GrowthNotices })));

export function Brand() {
  return (
    <div className="app-brand flex items-center gap-3">
      <img
        src="/circles-logo.png"
        alt=""
        className="h-11 w-11 object-contain"
      />
      <div>
        <div className="font-display text-[1.7rem] leading-none">Circles</div>
        <div className="mt-1 text-[10px] tracking-[0.12em] text-muted">
          Grow together
        </div>
      </div>
    </div>
  );
}

const menuItemClass = "flex min-h-11 w-full items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2.5 text-left text-sm hover:bg-parchment focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive";

function MenuBadge({ count }: { count?: number }) {
  return count ? <span className="rounded-full bg-parchment px-2 py-0.5 text-[10px] text-olive">{count}</span> : null;
}

function AccountMenu({
  person,
  demoMode,
  signOut,
  canLead,
  connectionAttentionCount,
  signupAttentionCount,
}: {
  person: { id: string; personId?: string; fullName: string; avatarUrl?: string; role: string };
  demoMode: boolean;
  signOut: () => Promise<void>;
  canLead: boolean;
  connectionAttentionCount?: number;
  signupAttentionCount?: number;
}) {
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const closeMenu = () => setOpen(false);
  const { enabled: challengesEnabled } = useChallengeSchedule();
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const group = menuRef.current?.parentElement;
    if (!preview || !group) return;
    const collapse = () => setPreview(false);
    group.addEventListener("pointerleave", collapse);
    return () => group.removeEventListener("pointerleave", collapse);
  }, [preview]);

  useEffect(() => {
    if (!open) return;
    const closeOnOutside = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  const menuLink = ({ to, label, icon: Icon, badge }: { to: string; label: string; icon: LucideIcon; badge?: number }) => (
    <Link to={to} role="menuitem" className={menuItemClass} onClick={closeMenu}>
      <Icon size={16} aria-hidden="true" />
      {label}
      <span className="ml-auto"><MenuBadge count={badge} /></span>
    </Link>
  );

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        className="profile-control desktop-glass-control flex min-h-11 items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
        data-preview={preview || undefined}
        onPointerEnter={() => setPreview(true)}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => { setManageOpen(false); setOpen((value) => !value); }}
      >
        <Avatar person={person} />
        <span className="sr-only">Open account menu</span>
        <span className="profile-info hidden min-w-0 sm:block">
          <span className="block max-w-44 truncate text-sm font-medium">
            {person.fullName}
          </span>
          <span className="block text-xs capitalize text-muted">
            {person.role}
          </span>
        </span>
        <ChevronDown
          size={15}
          className={`account-chevron hidden text-muted transition-transform sm:block ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <div
          role="menu"
          className="desktop-glass-panel absolute right-0 top-[calc(100%+.5rem)] z-50 max-h-[calc(100dvh-11rem-env(safe-area-inset-bottom))] min-w-64 lg:max-h-[calc(100dvh-6rem)] overflow-y-auto rounded-2xl border border-line bg-paper p-2 shadow-quiet"
        >
          <div className="border-b border-line px-3 py-2 sm:hidden">
            <p className="truncate text-sm font-medium">{person.fullName}</p>
            <p className="mt-0.5 text-xs capitalize text-muted">
              {person.role}
            </p>
          </div>
          <div className="mb-2 border-b border-line pb-2">
            {person.personId && menuLink({ to: `/members/${person.personId}`, label: "Profile", icon: CircleUserRound })}
            {menuLink({ to: "/members", label: "Browse Members", icon: Users })}
            {/* The desktop sidebar already lists these; the mobile bar has no room for them. */}
            <div className="lg:hidden">
              {menuLink({ to: "/prayer", label: "Prayer", icon: Heart })}
              {menuLink({ to: "/devotionals", label: "Devotionals", icon: BookOpen })}
              {challengesEnabled && menuLink({ to: "/challenges", label: "Challenges", icon: Target })}
            </div>
            {canLead ? (
              <>
                <button
                  type="button"
                  role="menuitem"
                  aria-expanded={manageOpen}
                  aria-controls="account-manage-menu"
                  className={menuItemClass}
                  onClick={() => setManageOpen((value) => !value)}
                >
                  <SlidersHorizontal size={16} aria-hidden="true" />
                  Manage
                  <span className="ml-auto flex items-center gap-2">
                    {!manageOpen && <MenuBadge count={(connectionAttentionCount ?? 0) + (signupAttentionCount ?? 0)} />}
                    <ChevronDown size={15} aria-hidden="true" className={`text-muted transition-transform motion-reduce:transition-none ${manageOpen ? "rotate-180" : ""}`} />
                  </span>
                </button>
                {manageOpen && (
                  <div id="account-manage-menu" role="group" aria-label="Manage" className="ml-5 border-l border-line pl-2">
                    {menuLink({ to: "/connections", label: "Guest connections", icon: HeartHandshake, badge: connectionAttentionCount })}
                    {menuLink({ to: "/signups", label: "Cell Group signups", icon: ClipboardList, badge: signupAttentionCount })}
                    {menuLink({ to: "/content", label: "Publish", icon: FileText })}
                    {menuLink({ to: "/community-settings", label: "Community settings", icon: Settings })}
                  </div>
                )}
              </>
            ) : menuLink({ to: "/community-settings", label: "Community settings", icon: Settings })}
          </div>
          {demoMode ? (
            <>
              <p className="px-3 py-2 text-xs text-muted">Demo session</p>
              <Link
                to="/sign-in?next=/"
                role="menuitem"
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm hover:bg-parchment focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
                onClick={closeMenu}
              >
                <LogIn size={16} />
                Sign in with SheepCount
              </Link>
            </>
          ) : (
            <>
            {/* Without a linked person there is no Profile page to hold this. */}
            {!person.personId && menuLink({ to: "/change-password", label: "Change password", icon: KeyRound })}
            <button
              type="button"
              role="menuitem"
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm hover:bg-parchment focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
              onClick={() => void signOut()}
            >
              <LogOut size={16} />
              Sign out
            </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function AppShell() {
  const { data, demoMode, refresh, signOut, toast, dismissToast } = useCircles();
  const { enabled: challengesEnabled } = useChallengeSchedule();
  const { pathname } = useLocation();
  const shellRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const [headerCompact, setHeaderCompact] = useState(() => window.scrollY > 96);
  useEffect(() => {
    const onScroll = () => setHeaderCompact((compact) => window.scrollY > (compact ? 32 : 96));
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const hasData = Boolean(data);
  useLayoutEffect(() => {
    const header = headerRef.current;
    const shell = shellRef.current;
    if (!header || !shell) return;
    const measure = () => shell.style.setProperty("--app-controls-clearance", `${header.offsetWidth + 16}px`);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => observer.disconnect();
  }, [hasData]);
  if (!data) return null;
  const base = "/";
  const canLead =
    data.currentUser.role === "admin" ||
    data.currentUser.isApprovedLeader;
  const isMember = !canLead;
  const memberHome = data.group ? `/circles/${data.group.id}` : "/circles";
  type NavigationItem = {
    to: string;
    label: string;
    mobileLabel: string;
    icon: LucideIcon;
    badge?: number | "NEW";
  };
  const sharedLinks: NavigationItem[] = [
    { to: "/gatherings", label: "Gatherings", mobileLabel: "Gatherings", icon: CalendarDays },
    { to: "/prayer", label: "Prayer", mobileLabel: "Prayer", icon: Heart },
    { to: "/bible", label: "Bible", mobileLabel: "Bible", icon: BookOpen, badge: "NEW" },
    { to: "/devotionals", label: "Devotionals", mobileLabel: "Devotionals", icon: BookOpen },
  ];
  const leaderLinks: NavigationItem[] = [
    { to: base, label: "Dashboard", mobileLabel: "Home", icon: Home },
    { to: "/circles", label: "My Circles", mobileLabel: "Circles", icon: CircleUserRound },
    ...sharedLinks,
  ];
  const memberLinks: NavigationItem[] = [
    { to: base, label: "Home", mobileLabel: "Home", icon: Home },
    { to: memberHome, label: "My Circle", mobileLabel: "My Circle", icon: CircleUserRound },
    ...sharedLinks,
    { to: "/community", label: "Community", mobileLabel: "Community", icon: Globe2 },
  ];
  const links = [...(isMember ? memberLinks : leaderLinks), ...(challengesEnabled ? [{ to: "/challenges", label: "Challenges", mobileLabel: "Challenges", icon: Target }] : [])];
  const mobileLinks: NavigationItem[] = isMember
    ? memberLinks.filter((item) => item.to !== "/prayer" && item.to !== "/devotionals")
    : leaderLinks.filter((item) => item.to !== "/prayer" && item.to !== "/devotionals").concat([{ to: "/more", label: "More", mobileLabel: "More", icon: MoreHorizontal }]);
  const topLevel = ["/devotionals", "/", "/circles", "/gatherings", "/prayer", "/bible", "/challenges", "/members", "/share-testimony", "/connections", "/signups", "/content", "/more", "/community", "/community-settings", "/moderation"];
  const standaloneFallback = pathname === "/change-password" && data.currentUser.personId
    ? `/members/${data.currentUser.personId}`
    : pathname.startsWith("/devotionals/")
    ? "/devotionals"
    : pathname.startsWith("/challenges/")
    ? "/challenges"
    : pathname.startsWith("/gatherings/")
    ? "/gatherings"
    : pathname.startsWith("/circles/")
      ? "/circles"
      : pathname.startsWith("/connections/")
        ? "/connections"
        : pathname.startsWith("/community/")
          ? "/community"
        : pathname.startsWith("/members/")
          ? "/members"
          : pathname.startsWith("/feed/")
            ? "/"
            : "/";
  const gatheringId = pathname.match(/^\/gatherings\/([^/]+)/)?.[1];
  const gathering = gatheringId
    ? (data.accessibleMeetings ?? data.meetings).find(
        (meeting) => meeting.id === gatheringId,
      )
    : undefined;
  const gatheringGroup = gathering?.groupId
    ? data.groups.find((group) => group.id === gathering.groupId)
    : undefined;
  const communityDetail = pathname.match(
    /^\/community\/(circles|testimonies|galleries)\/[^/]+$/,
  );
  const communityBack = communityDetail
    ? {
        to: `/community/${communityDetail[1]}`,
        label: `Back to ${
          communityDetail[1] === "galleries"
            ? "Gallery"
            : communityDetail[1][0].toUpperCase() + communityDetail[1].slice(1)
        }`,
      }
    : { to: "/community", label: "Back to Community" };
  const standaloneBack = pathname.startsWith("/community/")
    ? communityBack
    : gathering
    ? gathering.groupId
      ? {
          to: `/circles/${gathering.groupId}`,
          label: `Back to ${gathering.destinationName || gatheringGroup?.name || "Circle"}`,
        }
      : { to: "/gatherings", label: "Back to Gatherings" }
    : pathname.startsWith("/circles/")
      ? { to: "/circles", label: "Back to Circles" }
      : pathname.startsWith("/connections/")
        ? { to: "/connections", label: "Back to Guests" }
        : { to: standaloneFallback, label: "Back" };
  const ContentContainer = pathname.startsWith("/community") ? "div" : "main";
  return (
    <div ref={shellRef} className="app-shell min-h-screen bg-parchment text-ink">
      <PwaRefreshController refresh={refresh} />
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 border-r border-line bg-paper/95 px-6 py-7 lg:flex lg:flex-col">
        <Link to="/">
          <Brand />
        </Link>
        <div className="mt-10 border-t border-line pt-5">
          <div className="text-xs text-muted">{data.organization.name}</div>
          <div className="mt-2 font-display text-xl">Your community</div>
        </div>
        <nav className="mt-5 space-y-1" aria-label="Main navigation">
          {links.map(({ to, label, icon: Icon, ...item }) => (
            <NavLink
              key={to}
              to={to}
              end={to === base}
              className={({ isActive }) =>
                `nav-link ${to === "/bible" ? "bible-nav-link" : ""} ${isActive ? "nav-link-active" : ""}`
              }
            >
              <Icon size={18} />
              {label}{" "}
              {"badge" in item && item.badge ? (
                <span className="ml-auto rounded-full bg-olive px-2.5 py-1 text-[10px] font-bold tracking-wide text-paper">
                  {item.badge}
                </span>
              ) : null}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="lg:pl-64">
        <header ref={headerRef} data-compact={headerCompact} className="app-global-header sticky top-0 z-10 flex h-[72px] items-center justify-between border-b border-line/80 bg-parchment/90 px-5 backdrop-blur-md">
          <div className="lg:hidden">
            <Brand />
          </div>
          <div className="flex items-center gap-3">
            {demoMode && (
              <span className="demo hidden items-center gap-1.5 rounded-full bg-paper px-3 py-1.5 text-xs text-muted ring-1 ring-line sm:flex">
                <WifiOff size={13} /> Demo mode
              </span>
            )}
            <FeedNotifications />
            <AccountMenu
              person={data.currentUser}
              demoMode={demoMode}
              signOut={signOut}
              canLead={Boolean(canLead)}
              connectionAttentionCount={data.connectionAttentionCount}
              signupAttentionCount={data.signupAttentionCount}
            />
          </div>
        </header>
        <StandaloneRouteBar
          homeTo={isMember ? memberHome : "/"}
          homeLabel={isMember ? "My Circle" : "Dashboard"}
          backTo={standaloneBack.to}
          backLabel={standaloneBack.label}
          hidden={pathname === "/devotion/today" || pathname.startsWith("/devotionals/") || topLevel.includes(pathname) || (isMember && pathname === memberHome)}
        />
        <ContentContainer className={`app-content ${pathname === "/" ? "app-home-content" : ""} mx-auto ${pathname === "/gatherings" || pathname === "/devotionals" || pathname.startsWith("/devotionals/") ? "max-w-[1480px]" : "max-w-6xl"} px-4 pb-28 pt-5 sm:px-6 lg:px-10 lg:pb-12 lg:pt-8`}>
          <RouteOutlet />
        </ContentContainer>
      </div>
      <Suspense fallback={null}><GrowthNotices /></Suspense>
      <nav
        className="app-mobile-nav fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-paper/95 px-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur-md lg:hidden"
        aria-label="Main navigation"
      >
        {mobileLinks.map(({ to, mobileLabel, icon: Icon, ...item }) => (
          <NavLink
            key={to}
            to={to}
            end={to === base}
            className={({ isActive }) =>
              `mobile-nav-link relative ${to === "/bible" ? "bible-mobile-nav-link" : ""} ${isActive ? "text-olive" : "text-muted"}`
            }
          >
            <Icon size={20} />
            <span>{mobileLabel}</span>{" "}
            {"badge" in item && item.badge ? (
              <span className="absolute right-1 top-0 rounded-full bg-olive px-1.5 py-0.5 text-[8px] font-bold tracking-wide text-paper">
                {item.badge}
              </span>
            ) : null}
          </NavLink>
        ))}
      </nav>
      {toast && (
        <div
          key={toast.id}
          role="status"
          style={{ animationDuration: `${toast.duration}ms` }}
          className="app-toast fixed bottom-24 left-1/2 z-[60] w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-full bg-ink text-sm text-paper shadow-quiet"
        >
          {toast.to
            ? <Link to={toast.to} className="flex min-h-11 items-center gap-2 rounded-full px-5 py-2.5" onClick={() => dismissToast(toast.id)}><Sprout size={16} className="shrink-0 text-[#e9bf80]" aria-hidden="true" /><strong className="shrink-0 font-semibold">{toast.message}</strong><span className="min-w-0 truncate text-paper/80"><span aria-hidden="true">· </span>{toast.detail}</span></Link>
            : <p className="px-5 py-3">{toast.message}</p>}
        </div>
      )}
    </div>
  );
}

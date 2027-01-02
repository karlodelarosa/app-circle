import { Link, Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { lazy, Suspense, type ReactNode } from "react";
import { useCircles } from "./AppContext";
import { ChallengeScheduleProvider } from "./hooks/useChallengeSchedule";
import { AppShell, Brand } from "./components/AppShell";
import { CirclePage } from "./pages/CirclePage";
import { ContentPage } from "./pages/ContentPage";
import { GatheringDetailPage } from "./pages/GatheringDetailPage";
import { GatheringsPage } from "./pages/GatheringsPage";
import { SignInPage } from "./pages/SignInPage";
import { PrayerPage } from "./pages/PrayerPage";
import { MemberTestimonyPage } from "./pages/MemberTestimonyPage";
import { ChangePasswordPage } from "./pages/ChangePasswordPage";
import { MorePage } from "./pages/MorePage";
import { CellGroupSignupPage } from "./pages/CellGroupSignupPage";
import { PrivacyPage } from "./pages/PrivacyPage";
import { ForgotPasswordPage, ResetPasswordPage } from "./pages/AccountRecoveryPages";
import { PwaUpdatePrompt, RouteScrollManager } from "./components/RouteExperience";
import {
  GalleriesPage,
  GalleryPage,
  PublicCirclePage,
  PublicCirclesPage,
  PublicGatheringPage,
  PublicGatheringsPage,
  PublicHomePage,
  PublicUpdatesPage,
  CommunityShell,
  PublicShell,
  TestimoniesPage,
  TestimonyPage,
} from "./pages/PublicPages";

const GuestCheckinPage = lazy(() => import("./pages/GuestCheckinPage").then((module) => ({ default: module.GuestCheckinPage })));
const ConnectionsPage = lazy(() => import("./pages/ConnectionsPage").then((module) => ({ default: module.ConnectionsPage })));
const SignupsPage = lazy(() => import("./pages/SignupsPage").then((module) => ({ default: module.SignupsPage })));
const MembersPage = lazy(() => import("./pages/CommunityPages").then((module) => ({ default: module.MembersPage })));
const HomePage = lazy(() => import("./pages/HomePage").then((module) => ({ default: module.HomePage })));
const DevotionalsPage = lazy(() => import("./pages/DevotionalsPage").then((module) => ({ default: module.DevotionalsPage })));
const BiblePage = lazy(() => import("./pages/BiblePage").then((module) => ({ default: module.BiblePage })));
const ChallengeComposePage = lazy(() => import("./pages/ChallengeComposePage").then((module) => ({ default: module.ChallengeComposePage })));
const ChallengesPage = lazy(() => import("./pages/ChallengesPage").then((module) => ({ default: module.ChallengesPage })));
const ChallengeDetailPage = lazy(() => import("./pages/ChallengesPage").then((module) => ({ default: module.ChallengeDetailPage })));
const MemberProfilePage = lazy(() => import("./pages/CommunityPages").then((module) => ({ default: module.MemberProfilePage })));
const FeedItemPage = lazy(() => import("./pages/CommunityPages").then((module) => ({ default: module.FeedItemPage })));
const CommunitySettingsPage = lazy(() => import("./pages/CommunityPages").then((module) => ({ default: module.CommunitySettingsPage })));
const ModerationPage = lazy(() => import("./pages/CommunityPages").then((module) => ({ default: module.ModerationPage })));

function LoadingScreen() {
  return (
    <div className="grid min-h-screen place-items-center bg-parchment">
      <div className="h-9 w-9 animate-spin rounded-full border-2 border-line border-t-olive" />
    </div>
  );
}
function ErrorScreen({
  message,
  retry,
  signInAgain,
}: {
  message: string;
  retry: () => void;
  signInAgain?: () => void;
}) {
  return (
    <div className="grid min-h-screen place-items-center bg-parchment p-6">
      <div className="max-w-md text-center">
        <h1 className="font-display text-4xl">Circles could not open.</h1>
        <p className="mt-3 leading-6 text-muted">{message}</p>
        <div className="mt-6 flex justify-center gap-3">
          <button onClick={retry} className="primary-button">
            Try again
          </button>
          {signInAgain && (
            <button onClick={signInAgain} className="secondary-button">
              Sign in again
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
function RootEntry() {
  const { session, loading } = useCircles();
  if (loading) return <LoadingScreen />;
  if (session) return <Navigate to="/" replace />;
  return <SignInPage />;
}
function ProtectedApp() {
  const { data, session, loading, error, refresh, signOut } = useCircles();
  const location = useLocation();
  if (loading) return <LoadingScreen />;
  if (!session) {
    const next = `${location.pathname}${location.search}`;
    return (
      <Navigate
        to={`/sign-in?next=${encodeURIComponent(next)}`}
        replace
      />
    );
  }
  if (data?.account.mustChangePassword && location.pathname !== "/change-password")
    return <Navigate to="/change-password" replace />;
  if (error && !data)
    return (
      <ErrorScreen
        message={error}
        retry={() => void refresh()}
        signInAgain={() => void signOut()}
      />
    );
  if (!data) return <LoadingScreen />;
  return <ChallengeScheduleProvider><AppShell /></ChallengeScheduleProvider>;
}
function DevotionalAccess() {
  const { session } = useCircles();
  if (session) return <ProtectedApp />;
  return <div className="min-h-screen bg-parchment">
    <header className="border-b border-line bg-paper"><div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-8">
      <Link to="/devotionals"><Brand /></Link>
      <Link to="/sign-in" className="secondary-button">Sign in</Link>
    </div></header>
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-8"><Outlet /></main>
  </div>;
}
function HomeEntry() {
  return <DeferredPage><HomePage /></DeferredPage>;
}
function LeaderOnly({ children }: { children: ReactNode }) {
  const { data } = useCircles();
  if (!data) return null;
  const canLead = data.currentUser.role === "admin" || data.currentUser.isApprovedLeader;
  return canLead ? children : <Navigate to="/circles" replace />;
}
function DeferredPage({ children }: { children: ReactNode }) {
  return <Suspense fallback={<div className="paper-panel p-8 text-center text-sm text-muted" role="status">Loading…</div>}>{children}</Suspense>;
}

export default function App() {
  return (
    <>
      <RouteScrollManager />
      <PwaUpdatePrompt />
      <Routes>
      <Route path="/sign-in" element={<RootEntry />} />
      <Route path="/check-in" element={<DeferredPage><GuestCheckinPage /></DeferredPage>} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route element={<DevotionalAccess />}>
        {["/devotion/today", "/devotionals", "/devotionals/:slug"].map((path) => (
          <Route key={path} path={path} element={<DeferredPage><DevotionalsPage today={path === "/devotion/today"} /></DeferredPage>} />
        ))}
      </Route>
      <Route element={<ProtectedApp />}>
        <Route path="/" element={<HomeEntry />} />
        <Route path="/circles" element={<CirclePage />} />
        <Route path="/circles/:circleId" element={<CirclePage />} />
        <Route path="/gatherings" element={<GatheringsPage />} />
        <Route path="/gatherings/new" element={<GatheringsPage />} />
        <Route path="/gatherings/:id" element={<GatheringDetailPage />} />
        <Route path="/gatherings/:id/:mode" element={<GatheringDetailPage />} />
        <Route path="/people" element={<Navigate to="/circles" replace />} />
        <Route path="/prayer" element={<PrayerPage />} />
        <Route path="/bible" element={<DeferredPage><BiblePage /></DeferredPage>} />
        <Route path="/challenges" element={<DeferredPage><ChallengesPage /></DeferredPage>} />
        <Route path="/challenges/:challengeId/complete" element={<DeferredPage><ChallengeComposePage /></DeferredPage>} />
        <Route path="/challenges/:challengeId" element={<DeferredPage><ChallengeDetailPage /></DeferredPage>} />
        <Route path="/members" element={<DeferredPage><MembersPage /></DeferredPage>} />
        <Route path="/members/:personId" element={<DeferredPage><MemberProfilePage /></DeferredPage>} />
        <Route path="/feed/:feedItemId" element={<DeferredPage><FeedItemPage /></DeferredPage>} />
        <Route path="/community-settings" element={<DeferredPage><CommunitySettingsPage /></DeferredPage>} />
        <Route path="/moderation" element={<LeaderOnly><DeferredPage><ModerationPage /></DeferredPage></LeaderOnly>} />
        <Route path="/share-testimony" element={<MemberTestimonyPage />} />
        <Route path="/change-password" element={<ChangePasswordPage />} />
        <Route path="/more" element={<LeaderOnly><MorePage /></LeaderOnly>} />
        <Route path="/content" element={<LeaderOnly><ContentPage /></LeaderOnly>} />
        <Route path="/connections" element={<LeaderOnly><DeferredPage><ConnectionsPage /></DeferredPage></LeaderOnly>} />
        <Route path="/connections/:connectionId" element={<LeaderOnly><DeferredPage><ConnectionsPage /></DeferredPage></LeaderOnly>} />
        <Route path="/signups" element={<LeaderOnly><DeferredPage><SignupsPage /></DeferredPage></LeaderOnly>} />
        <Route path="/community" element={<CommunityShell />}>
          <Route index element={<PublicHomePage />} />
          <Route path="updates" element={<PublicUpdatesPage />} />
          <Route path="testimonies" element={<TestimoniesPage />} />
          <Route path="testimonies/:testimonySlug" element={<TestimonyPage />} />
          <Route path="galleries" element={<GalleriesPage />} />
          <Route path="galleries/:gallerySlug" element={<GalleryPage />} />
          <Route path="circles" element={<PublicCirclesPage />} />
          <Route path="circles/:circleSlug" element={<PublicCirclePage />} />
        </Route>
      </Route>
      <Route path="/app/*" element={<Navigate to="/" replace />} />
      <Route path="/:orgSlug" element={<PublicShell />}>
        <Route index element={<PublicHomePage />} />
        <Route path="gatherings" element={<PublicGatheringsPage />} />
        <Route path="updates" element={<PublicUpdatesPage />} />
        <Route
          path="gatherings/:gatheringSlug"
          element={<PublicGatheringPage />}
        />
        <Route path="testimonies" element={<TestimoniesPage />} />
        <Route path="testimonies/:testimonySlug" element={<TestimonyPage />} />
        <Route path="galleries" element={<GalleriesPage />} />
        <Route path="galleries/:gallerySlug" element={<GalleryPage />} />
        <Route path="circles" element={<PublicCirclesPage />} />
        <Route path="circles/:circleSlug" element={<PublicCirclePage />} />
        <Route path="cell-group-signup" element={<CellGroupSignupPage />} />
        <Route path="privacy" element={<PrivacyPage />} />
      </Route>
      </Routes>
    </>
  );
}

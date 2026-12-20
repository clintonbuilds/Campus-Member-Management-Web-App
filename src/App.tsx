import { ComponentType, ReactNode, Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppSection, AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PortalLayout } from './components/PortalLayout';
import { LoginPage } from './pages/admin/LoginPage';

function lazyNamed<
  TKey extends string,
  TModule extends Record<TKey, ComponentType>
>(loader: () => Promise<TModule>, exportName: TKey) {
  return lazy(async () => {
    try {
      const mod = await loader();
      try {
        window.sessionStorage.removeItem('apocasa_chunk_reload_once');
      } catch {
        // Ignore storage restrictions
      }
      return { default: mod[exportName] };
    } catch (err) {
      const reloadKey = 'apocasa_chunk_reload_once';
      if (typeof window !== 'undefined') {
        try {
          const alreadyRetried = Boolean(window.sessionStorage.getItem(reloadKey));
          if (!alreadyRetried) {
            window.sessionStorage.setItem(reloadKey, '1');
            window.location.reload();
            return new Promise<{ default: TModule[TKey] }>(() => {});
          }
        } catch {
          // Ignore storage restrictions
        }
      }
      throw err;
    }
  });
}

const HomePage = lazyNamed(() => import('./pages/public/HomePage'), 'HomePage');
const AboutPage = lazyNamed(() => import('./pages/public/AboutPage'), 'AboutPage');
const PublicEventsPage = lazyNamed(
  () => import('./pages/public/PublicEventsPage'),
  'PublicEventsPage'
);
const QrCheckInLandingPage = lazyNamed(
  () => import('./pages/public/QrCheckInLandingPage'),
  'QrCheckInLandingPage'
);
const QrCheckInPage = lazyNamed(
  () => import('./pages/public/QrCheckInPage'),
  'QrCheckInPage'
);

const DashboardPage = lazyNamed(() => import('./pages/admin/DashboardPage'), 'DashboardPage');
const EventsPage = lazyNamed(() => import('./pages/admin/EventsPage'), 'EventsPage');
const MembersPage = lazyNamed(() => import('./pages/admin/MembersPage'), 'MembersPage');
const AttendancePage = lazyNamed(() => import('./pages/admin/AttendancePage'), 'AttendancePage');
const FinancePage = lazyNamed(() => import('./pages/admin/FinancePage'), 'FinancePage');
const BulkSmsPage = lazyNamed(() => import('./pages/admin/BulkSmsPage'), 'BulkSmsPage');
const DevotionsPage = lazyNamed(() => import('./pages/admin/DevotionsPage'), 'DevotionsPage');
const SettingsPage = lazyNamed(() => import('./pages/admin/SettingsPage'), 'SettingsPage');

function RouteLoadingFallback() {
  return (
    <div className="flex min-h-[55dvh] flex-col items-center justify-center gap-3 p-6 text-center">
      <div className="h-8 w-8 animate-spin rounded-full border-3 border-slate-200 border-t-[#1545b5] dark:border-slate-700 dark:border-t-amber-400" />
      <p className="text-xs font-semibold tracking-wide text-slate-500 dark:text-slate-400">
        Loading APOCASA view...
      </p>
    </div>
  );
}

function ProtectedAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="flex min-h-[60dvh] items-center justify-center text-sm font-semibold text-slate-600 dark:text-slate-300">
        Loading APOCASA Portal...
      </div>
    );
  }
  if (!user) {
    const redirectTo = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to={`/login?redirect=${encodeURIComponent(redirectTo)}`} replace />;
  }
  return <>{children}</>;
}

function RequireSection({
  section,
  children,
}: {
  section: AppSection;
  children: ReactNode;
}) {
  const { user, canAccessSection } = useAuth();
  if (!canAccessSection(section)) {
    return <Navigate to={user?.role === 'member' ? '/home' : '/admin'} replace />;
  }
  return <>{children}</>;
}

function RequireStaffDashboard({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (user?.role === 'member') {
    return <Navigate to="/home" replace />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <ThemeProvider>
      <ErrorBoundary>
        <AuthProvider>
          <BrowserRouter>
          <Suspense fallback={<RouteLoadingFallback />}>
            <Routes>
              {/* Default Entry: Auth Screen when logged out, Dashboard when signed in */}
              <Route path="/" element={<LoginPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/first-timer" element={<Navigate to="/login?mode=signup" replace />} />
              <Route
                path="/check-in/:eventId"
                element={
                  <ProtectedAuth>
                    <QrCheckInPage />
                  </ProtectedAuth>
                }
              />

              {/* Public Home Route inside Portal Layout (Option A: No Login Required for /home) */}
              <Route element={<PortalLayout />}>
                <Route path="/home" element={<HomePage />} />
              </Route>

              {/* Unified Persistent Sidebar Portal Layout (Strict Login Required) */}
              <Route
                element={
                  <ProtectedAuth>
                    <PortalLayout />
                  </ProtectedAuth>
                }
              >
                <Route path="/about" element={<AboutPage />} />
                <Route path="/events" element={<PublicEventsPage />} />
                <Route path="/register" element={<Navigate to="/home" replace />} />
                <Route path="/checkin" element={<QrCheckInLandingPage />} />

                {/* Protected Admin Routes */}
                <Route
                  path="/admin"
                  element={
                    <RequireStaffDashboard>
                      <DashboardPage />
                    </RequireStaffDashboard>
                  }
                />
                <Route
                  path="/admin/events"
                  element={
                    <RequireSection section="events">
                      <EventsPage />
                    </RequireSection>
                  }
                />
                <Route
                  path="/admin/members"
                  element={
                    <RequireSection section="members">
                      <MembersPage />
                    </RequireSection>
                  }
                />
                <Route
                  path="/admin/attendance"
                  element={
                    <RequireSection section="attendance">
                      <AttendancePage />
                    </RequireSection>
                  }
                />
                <Route
                  path="/admin/finance"
                  element={
                    <RequireSection section="finance">
                      <FinancePage />
                    </RequireSection>
                  }
                />
                <Route
                  path="/admin/sms"
                  element={
                    <RequireSection section="sms">
                      <BulkSmsPage />
                    </RequireSection>
                  }
                />
                <Route
                  path="/admin/devotions"
                  element={
                    <RequireSection section="devotions">
                      <DevotionsPage />
                    </RequireSection>
                  }
                />
                <Route
                  path="/admin/settings"
                  element={
                    <RequireSection section="settings">
                      <SettingsPage />
                    </RequireSection>
                  }
                />
              </Route>

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </ErrorBoundary>
    </ThemeProvider>
  );
}

export default App;

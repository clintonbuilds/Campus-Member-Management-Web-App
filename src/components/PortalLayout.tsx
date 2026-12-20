import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  CheckSquare,
  GraduationCap,
  Home,
  Info,
  LayoutDashboard,
  Lock,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  QrCode,
  ShieldCheck,
  UserCog,
  Users,
  Wallet,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { AppSection, ROLE_LABELS, useAuth } from '../contexts/AuthContext';
import {
  AutoPromotionRunResult,
  checkAndRunAutoPromotion,
  getOfflineAttendanceQueue,
} from '../lib/dataService';
import { getHallNameByNumber } from '../lib/seedData';
import { ErrorBoundary } from './ErrorBoundary';
import { TacLogo } from './TacLogo';
import { ThemeToggle } from './ThemeToggle';

const EditProfileModal = lazy(() =>
  import('./EditProfileModal').then((m) => ({ default: m.EditProfileModal }))
);

interface SidebarItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  requiredSection?: AppSection;
  superAdminOnly?: boolean;
  match: (pathname: string, search: string) => boolean;
}

function getInitials(name: string): string {
  const parts = name
    .replace(/\([^)]*\)/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'AP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getPageTitle(pathname: string): string {
  if (pathname === '/home') return 'Home';
  if (pathname === '/about') return 'About';
  if (pathname === '/events' || pathname === '/admin/events') return 'Events';
  if (pathname === '/checkin' || pathname.startsWith('/check-in')) return 'QR Check-In';
  if (pathname === '/admin') return 'Dashboard';
  if (pathname === '/admin/members') return 'Members';
  if (pathname === '/admin/attendance') return 'Attendance';
  if (pathname === '/admin/finance') return 'Finance';
  if (pathname === '/admin/sms') return 'Bulk SMS';
  if (pathname === '/admin/devotions') return 'Devotions';
  if (pathname === '/admin/settings') return 'Settings & RBAC';
  return 'APOCASA Portal';
}

export function PortalLayout() {
  const { user, logout, canAccessSection } = useAuth();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const currentPageTitle = getPageTitle(pathname);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pendingCount, setPendingCount] = useState(0);
  const [autoPromoteNotice, setAutoPromoteNotice] = useState<AutoPromotionRunResult | null>(null);

  useEffect(() => {
    if (!user || user.role !== 'super_admin') return;
    let active = true;
    checkAndRunAutoPromotion(user.uid)
      .then((res) => {
        if (active && res.ran) {
          setAutoPromoteNotice(res);
        }
      })
      .catch(() => {
        // Silent background check
      });
    return () => {
      active = false;
    };
  }, [user?.uid, user?.role]);

  useEffect(() => {
    const refreshStatus = () => {
      setIsOnline(navigator.onLine);
      setPendingCount(getOfflineAttendanceQueue().length);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshStatus();
      }
    };
    refreshStatus();
    window.addEventListener('online', refreshStatus);
    window.addEventListener('offline', refreshStatus);
    window.addEventListener('apocasa:offline-queue-changed', refreshStatus);
    window.addEventListener('storage', refreshStatus);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('online', refreshStatus);
      window.removeEventListener('offline', refreshStatus);
      window.removeEventListener('apocasa:offline-queue-changed', refreshStatus);
      window.removeEventListener('storage', refreshStatus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname, search]);

  useEffect(() => {
    if (!sidebarOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSidebarOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sidebarOpen]);

  const handleLogout = async () => {
    setSidebarOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  const publicPortalItems: SidebarItem[] = [
    {
      to: '/home',
      label: 'Home',
      icon: Home,
      match: (p) => p === '/home',
    },
    {
      to: '/about',
      label: 'About',
      icon: Info,
      match: (p) => p === '/about',
    },
    ...(canAccessSection('events')
      ? []
      : [
          {
            to: '/events',
            label: 'Events',
            icon: CalendarDays,
            match: (p: string) => p === '/events' || p === '/admin/events',
          },
        ]),
  ];

  const adminConsoleItems: SidebarItem[] = [
    {
      to: '/admin',
      label: 'Dashboard',
      icon: LayoutDashboard,
      requiredSection: 'dashboard',
      match: (p) => p === '/admin',
    },
    {
      to: '/admin/events',
      label: 'Events Manager',
      icon: CalendarDays,
      requiredSection: 'events',
      match: (p) => p === '/events' || p === '/admin/events',
    },
    {
      to: '/admin/members',
      label: 'Members',
      icon: Users,
      requiredSection: 'members',
      match: (p) => p === '/admin/members',
    },
    {
      to: '/admin/finance',
      label: 'Finance',
      icon: Wallet,
      requiredSection: 'finance',
      match: (p) => p === '/admin/finance',
    },
    {
      to: '/admin/attendance',
      label: 'Attendance',
      icon: CheckSquare,
      requiredSection: 'attendance',
      match: (p) => p === '/admin/attendance',
    },
    {
      to: '/admin/sms',
      label: 'Bulk SMS',
      icon: MessageSquare,
      requiredSection: 'sms',
      match: (p) => p === '/admin/sms',
    },
    {
      to: '/admin/devotions',
      label: 'Devotions',
      icon: BookOpen,
      requiredSection: 'devotions',
      match: (p) => p === '/admin/devotions',
    },
    ...(user?.role === 'super_admin'
      ? [
          {
            to: '/admin/settings?section=staff',
            label: 'Staff & RBAC',
            icon: UserCog,
            requiredSection: 'settings' as AppSection,
            superAdminOnly: true,
            match: (p: string) => p === '/admin/settings',
          },
        ]
      : []),
  ];

  const visibleAdminItems = adminConsoleItems.filter((item) => {
    if (!user) return false;
    if (item.superAdminOnly && user.role !== 'super_admin') return false;
    if (item.requiredSection && !canAccessSection(item.requiredSection)) return false;
    return true;
  });

  const eventsItem = useMemo(() => {
    const to = canAccessSection('events') ? '/admin/events' : '/events';
    return {
      to,
      label: 'Events',
      icon: CalendarDays,
      match: (p: string) => p === '/events' || p === '/admin/events',
    };
  }, [canAccessSection]);

  const fourthItem = useMemo(() => {
    if (!user || user.role === 'member') {
      return { to: '/about', label: 'About', icon: Info, match: (p: string) => p === '/about' };
    }
    if (canAccessSection('members')) {
      return {
        to: '/admin/members',
        label: 'Members',
        icon: Users,
        match: (p: string) => p === '/admin/members',
      };
    }
    if (canAccessSection('attendance')) {
      return {
        to: '/admin/attendance',
        label: 'Attendance',
        icon: CheckSquare,
        match: (p: string) => p === '/admin/attendance',
      };
    }
    return {
      to: '/admin',
      label: 'Dashboard',
      icon: LayoutDashboard,
      match: (p: string) => p === '/admin',
    };
  }, [user, canAccessSection]);

  const selfServiceItems: SidebarItem[] = [
    {
      to: '/checkin',
      label: 'Meeting QR Check-In',
      icon: QrCode,
      match: (p) => p === '/checkin' || p.startsWith('/check-in'),
    },
  ];

  const renderNavLink = (item: SidebarItem, variant: 'default' | 'admin' = 'default') => {
    const Icon = item.icon;
    const isActive = item.match(pathname, search);
    return (
      <Link
        key={item.label}
        to={item.to}
        onClick={() => setSidebarOpen(false)}
        className={`group relative flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13px] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
          isActive
            ? variant === 'admin'
              ? 'bg-[#0b1c48] font-semibold text-white shadow-sm shadow-[#0b1c48]/20 dark:bg-[#1e3a8a] dark:shadow-blue-950/50'
              : 'bg-gradient-to-r from-[#0b1c48] to-[#1e3a8a] font-semibold text-white shadow-sm shadow-[#1e3a8a]/20 dark:from-[#1e3a8a] dark:to-[#2563eb]'
            : 'font-medium text-slate-600 hover:bg-slate-100/90 hover:text-[#0b1c48] dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white'
        }`}
      >
        {isActive && (
          <span
            className="absolute left-1 top-2.5 bottom-2.5 w-1 rounded-full bg-amber-400"
            aria-hidden="true"
          />
        )}
        <Icon
          className={`h-4 w-4 shrink-0 transition-colors ${
            isActive ? 'text-amber-300' : 'text-slate-400 group-hover:text-[#1e3a8a]'
          }`}
        />
        <span className="truncate">{item.label}</span>
      </Link>
    );
  };

  const sidebarContent = (
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200/85 bg-white/92 text-slate-700 shadow-[0_24px_60px_-15px_rgba(11,28,72,0.28)] ring-1 ring-[#0b1c48]/8 backdrop-blur-xl dark:border-slate-700/75 dark:bg-[#0d172e]/95 dark:text-slate-200 dark:shadow-[0_24px_60px_-15px_rgba(0,0,0,0.85)] dark:ring-amber-400/10">
      {/* Compact Royal Navy APOSA Header Strip */}
      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-gradient-to-r from-[#16296b] via-[#0b1c48] to-[#06112e] px-4 py-3.5 text-white">
        <div className="min-w-0">
          <Link
            to="/home"
            onClick={() => setSidebarOpen(false)}
            className="inline-block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            <TacLogo compact />
          </Link>
          <div className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-medium text-blue-100 ring-1 ring-amber-400/25">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" aria-hidden="true" />
            <span className="truncate">APOCASA · Campus Fellowship</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-blue-200 transition hover:bg-white/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          aria-label="Close floating navigation panel"
        >
          <X className="h-4.5 w-4.5" />
        </button>
      </div>

      {/* Grouped Navigation Body */}
      <nav aria-label="Floating Panel Navigation" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {/* Group 1: Public Fellowship Links */}
        <div>
          <div className="px-3 pb-1.5 text-[10px] font-bold tracking-widest text-slate-400 uppercase">
            Fellowship Portal
          </div>
          <div className="space-y-1">{publicPortalItems.map((item) => renderNavLink(item))}</div>
        </div>

        {/* Group 2: Public Self-Service */}
        <div className="border-t border-slate-100 pt-4 dark:border-slate-800/80">
          <div className="px-3 pb-1.5 text-[10px] font-bold tracking-widest text-slate-400 uppercase dark:text-slate-500">
            Member Self-Service
          </div>
          <div className="space-y-1">
            {selfServiceItems.map((item) => renderNavLink(item))}
            {user ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setSidebarOpen(false);
                    setProfileModalOpen(true);
                  }}
                  className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[13px] font-medium text-slate-600 transition hover:bg-slate-100/90 hover:text-[#0b1c48] active:scale-[0.99] dark:text-slate-300 dark:hover:bg-slate-800/80 dark:hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  <UserCog className="h-4 w-4 shrink-0 text-slate-400" />
                  <span>Edit My Profile</span>
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[13px] font-medium text-rose-600 transition hover:bg-rose-50 hover:text-rose-700 dark:text-rose-400 dark:hover:bg-rose-500/15 dark:hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                >
                  <LogOut className="h-4 w-4 shrink-0" />
                  <span>Logout</span>
                </button>
              </>
            ) : (
              <Link
                to="/login"
                onClick={() => setSidebarOpen(false)}
                className="flex min-h-[44px] w-full items-center gap-3 rounded-xl bg-blue-50/70 px-3.5 py-2.5 text-left text-[13px] font-semibold text-[#1e3a8a] ring-1 ring-blue-100 transition hover:bg-blue-100/70 dark:bg-blue-500/15 dark:text-blue-300 dark:ring-blue-400/25 dark:hover:bg-blue-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <LogIn className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                <span>Sign In / Self-Register</span>
              </Link>
            )}
          </div>
        </div>

        {/* Group 3: Role-Locked Executive Admin Modules */}
        {visibleAdminItems.length > 0 && (
          <div className="rounded-2xl border border-slate-200/80 bg-slate-50/85 p-2.5 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex items-center justify-between gap-2 px-2 pb-2">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-bold tracking-widest text-[#0b1c48] uppercase dark:text-slate-200">
                <ShieldCheck className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                Executive Admin
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-amber-700 ring-1 ring-amber-200/80 dark:bg-amber-400/15 dark:text-amber-300 dark:ring-amber-400/30">
                <Lock className="h-2.5 w-2.5" />
                Role-Gated
              </span>
            </div>
            <div className="space-y-1">
              {visibleAdminItems.map((item) => renderNavLink(item, 'admin'))}
            </div>
          </div>
        )}

        {/* Quick Theme Switcher */}
        <div className="border-t border-slate-100 pt-3 dark:border-slate-800/80">
          <ThemeToggle variant="sidebar" />
        </div>
      </nav>

      {user && (
        <div className="flex items-center justify-between gap-3 border-t border-slate-200/80 bg-slate-50/90 px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-950/75">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#0b1c48] to-[#1e3a8a] text-xs font-extrabold text-amber-300 shadow-xs ring-2 ring-amber-400/30">
              {getInitials(user.fullName)}
            </div>
            <div className="min-w-0">
              <div className="truncate font-semibold text-slate-800 dark:text-slate-100">{user.fullName}</div>
              <div className="mt-0.5 inline-flex max-w-full items-center rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-[#1e3a8a] ring-1 ring-blue-200/80 dark:bg-blue-500/15 dark:text-blue-300 dark:ring-blue-400/25">
                <span className="truncate">
                  {ROLE_LABELS[user.role]}
                  {user.role === 'hall_executive' && user.hallId
                    ? ` (${getHallNameByNumber(user.hallId)})`
                    : ''}
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(false);
              setProfileModalOpen(true);
            }}
            title="Edit My Profile"
            aria-label="Edit My Profile"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-[#0b1c48] active:scale-95 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <UserCog className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex min-h-[100dvh] w-full flex-col overflow-x-clip bg-[#f8fafc] transition-colors duration-200 dark:bg-[#070d1b]">
      {/* Top Bar Header (z-50 stays accessible above dimmed backdrop) */}
      <header className="safe-top sticky top-0 z-50 flex items-center justify-between gap-2 border-b border-slate-200/80 bg-white/92 px-3 pb-2.5 backdrop-blur-md transition-colors duration-200 dark:border-slate-800/85 dark:bg-[#0b1427]/92 sm:gap-3 sm:px-6 sm:py-3">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          {/* Menu Toggle Button (Hamburger <-> Back Arrow) */}
          <button
            type="button"
            onClick={() => setSidebarOpen((prev) => !prev)}
            aria-expanded={sidebarOpen}
            aria-label={sidebarOpen ? 'Close navigation panel' : 'Open navigation panel'}
            title={sidebarOpen ? 'Close navigation panel' : 'Open navigation panel'}
            className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-all duration-200 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              sidebarOpen
                ? 'border-[#0b1c48] bg-[#0b1c48] text-amber-300 shadow-sm dark:border-amber-400/40 dark:bg-[#1e3a8a]'
                : 'border-slate-200/90 bg-slate-50 text-[#0b1c48] hover:border-[#0b1c48]/25 hover:bg-slate-100 dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Menu
              className={`absolute h-5 w-5 transition-all duration-200 ${
                sidebarOpen ? 'rotate-90 scale-75 opacity-0' : 'rotate-0 scale-100 opacity-100'
              }`}
            />
            <ArrowLeft
              className={`absolute h-5 w-5 transition-all duration-200 ${
                sidebarOpen ? 'rotate-0 scale-100 opacity-100' : '-rotate-90 scale-75 opacity-0'
              }`}
            />
          </button>

          <Link
            to="/home"
            onClick={() => setSidebarOpen(false)}
            className="shrink-0 transition active:scale-95"
            title="APOCASA Fellowship Portal"
          >
            <TacLogo compact />
          </Link>

          <div className="min-w-0 border-l border-slate-200/90 pl-2.5 dark:border-slate-800 sm:pl-3">
            <div className="font-display truncate text-sm font-bold text-[#0b1c48] dark:text-slate-100 sm:text-base">
              {currentPageTitle}
            </div>
            <div className="hidden truncate text-[11px] font-medium text-slate-500 dark:text-slate-400 sm:block">
              APOCASA · Campus Fellowship Portal
            </div>
          </div>
        </div>

          <div className="flex shrink-0 items-center gap-2">
            {pendingCount > 0 && (
              <Link
                to="/admin/attendance"
                className="hidden min-h-[36px] items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 ring-1 ring-amber-300 transition hover:bg-amber-100 dark:bg-amber-400/15 dark:text-amber-300 dark:ring-amber-400/30 sm:inline-flex"
              >
                {pendingCount} Pending Sync
              </Link>
            )}
            <span
              className={`hidden min-h-[36px] items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold sm:inline-flex ${
                isOnline
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-400/30'
                  : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-400/30'
              }`}
            >
              {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              {isOnline ? 'Online' : 'Offline Mode'}
            </span>
            <ThemeToggle variant="header" />
            {user ? (
              <>
                <span className="hidden max-w-[180px] truncate rounded-full bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 dark:bg-slate-800/90 dark:text-slate-200 dark:ring-1 dark:ring-slate-700 md:inline-flex">
                  {user.email}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex min-h-[44px] sm:min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 active:scale-95 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-rose-500/40 dark:hover:bg-rose-500/15 dark:hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                  aria-label="Logout"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden xs:inline sm:inline">Logout</span>
                </button>
              </>
            ) : (
              <Link
                to="/login"
                className="inline-flex min-h-[44px] sm:min-h-[38px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0b1c48] to-[#2563eb] px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:brightness-110 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <LogIn className="h-3.5 w-3.5" />
                <span>Sign In</span>
              </Link>
            )}
          </div>
        </header>

        {/* Detached Floating Panel Overlay positioned below Top Bar */}
        {sidebarOpen && (
          <>
            <div
              className="animate-backdrop-fade-in fixed inset-0 z-40 bg-slate-950/30 backdrop-blur-[2px] dark:bg-black/60"
              onClick={() => setSidebarOpen(false)}
              aria-hidden="true"
            />
            <aside
              role="dialog"
              aria-modal="true"
              aria-label="Floating navigation panel"
              className="animate-floating-panel-in origin-top-left fixed top-[calc(env(safe-area-inset-top,0px)+4.5rem)] bottom-3 left-3 z-50 w-full max-w-[min(18rem,calc(100vw-1.5rem))] sm:top-[4.75rem] sm:bottom-4 sm:left-4"
            >
              {sidebarContent}
            </aside>
          </>
        )}

        <main className="mx-auto w-full max-w-7xl flex-1 min-w-0 overflow-x-clip px-3 py-4 sm:px-4 md:px-6 lg:px-8 portal-main-padding">
          {autoPromoteNotice?.ran && (
            <div
              role="status"
              className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-950 shadow-2xs dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-100"
            >
              <div className="flex items-start gap-2.5">
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                  <GraduationCap className="h-4 w-4" />
                </div>
                <div>
                  <div className="font-extrabold text-emerald-950 dark:text-emerald-200">
                    Automatic Academic Level Progression Complete ({autoPromoteNotice.academicYear})
                  </div>
                  <p className="mt-0.5 text-emerald-800 dark:text-emerald-300">
                    Automatically promoted <strong>{autoPromoteNotice.promotedCount ?? 0}</strong> active members (100→200→300→400) and moved{' '}
                    <strong>{autoPromoteNotice.graduatedCount ?? 0}</strong> Level 400 graduates into the Alumni Archive.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Link
                  to="/admin/members?tab=alumni"
                  onClick={() => setAutoPromoteNotice(null)}
                  className="rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-800 transition"
                >
                  View Alumni
                </Link>
                <button
                  type="button"
                  aria-label="Dismiss automatic promotion notice"
                  onClick={() => setAutoPromoteNotice(null)}
                  className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-500/20"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
          <div key={pathname} className="animate-route-enter min-w-0 max-w-full">
            <ErrorBoundary key={`eb-${pathname}`}>
              <Outlet />
            </ErrorBoundary>
          </div>
        </main>

        {/* Mobile Bottom Navigation Bar (lg:hidden) */}
        <nav
          aria-label="Mobile Navigation"
          className="safe-nav-bottom fixed bottom-0 inset-x-0 z-30 flex items-center justify-around border-t border-slate-200/90 bg-white/95 px-2 py-1.5 backdrop-blur-md shadow-lg dark:border-slate-800/90 dark:bg-[#0b1427]/95 lg:hidden"
        >
          {/* 1. Home */}
          {(() => {
            const isHomeActive = pathname === '/home';
            return (
              <Link
                to="/home"
                className={`flex min-h-[44px] flex-1 flex-col items-center justify-center rounded-xl py-1 transition active:scale-95 ${
                  isHomeActive
                    ? 'text-[#0b1c48] font-bold dark:text-amber-300'
                    : 'text-slate-500 hover:text-slate-900 font-medium dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Home
                  className={`h-5 w-5 ${
                    isHomeActive
                      ? 'text-[#2563eb] stroke-[2.5] dark:text-amber-300'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                />
                <span className="mt-1 text-[10px] tracking-tight">Home</span>
              </Link>
            );
          })()}

          {/* 2. Events */}
          {(() => {
            const isEventsActive = eventsItem.match(pathname);
            const EventsIcon = eventsItem.icon;
            return (
              <Link
                to={eventsItem.to}
                className={`flex min-h-[44px] flex-1 flex-col items-center justify-center rounded-xl py-1 transition active:scale-95 ${
                  isEventsActive
                    ? 'text-[#0b1c48] font-bold dark:text-amber-300'
                    : 'text-slate-500 hover:text-slate-900 font-medium dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <EventsIcon
                  className={`h-5 w-5 ${
                    isEventsActive
                      ? 'text-[#2563eb] stroke-[2.5] dark:text-amber-300'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                />
                <span className="mt-1 text-[10px] tracking-tight">{eventsItem.label}</span>
              </Link>
            );
          })()}

          {/* 3. Center Elevated QR Check-In Action Button */}
          {(() => {
            const isQrActive = pathname === '/checkin' || pathname.startsWith('/check-in');
            return (
              <Link
                to="/checkin"
                className="group -mt-5 flex flex-col items-center justify-center px-1.5 transition active:scale-95"
                title="Meeting QR Check-In"
              >
                <div
                  className={`flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-tr from-[#0b1c48] via-[#1e3a8a] to-[#2563eb] text-white shadow-md shadow-[#0b1c48]/35 transition group-hover:scale-105 ${
                    isQrActive
                      ? 'ring-3 ring-amber-400 ring-offset-2 dark:ring-offset-[#0b1427]'
                      : 'ring-2 ring-white dark:ring-[#0b1427]'
                  }`}
                >
                  <QrCode className="h-6 w-6 stroke-[2.2]" />
                </div>
                <span
                  className={`mt-1 text-[10px] font-bold tracking-tight ${
                    isQrActive ? 'text-[#0b1c48] dark:text-amber-300' : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  Check-In
                </span>
              </Link>
            );
          })()}

          {/* 4. Contextual Slot (Members/Attendance for Staff, About for Members) */}
          {(() => {
            const isFourthActive = fourthItem.match(pathname);
            const FourthIcon = fourthItem.icon;
            return (
              <Link
                to={fourthItem.to}
                className={`flex min-h-[44px] flex-1 flex-col items-center justify-center rounded-xl py-1 transition active:scale-95 ${
                  isFourthActive
                    ? 'text-[#0b1c48] font-bold dark:text-amber-300'
                    : 'text-slate-500 hover:text-slate-900 font-medium dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <FourthIcon
                  className={`h-5 w-5 ${
                    isFourthActive
                      ? 'text-[#2563eb] stroke-[2.5] dark:text-amber-300'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                />
                <span className="mt-1 text-[10px] tracking-tight">{fourthItem.label}</span>
              </Link>
            );
          })()}

          {/* 5. Menu / More Drawer Trigger */}
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="flex min-h-[44px] flex-1 flex-col items-center justify-center rounded-xl py-1 text-slate-500 hover:text-slate-900 transition active:scale-95 font-medium dark:text-slate-400 dark:hover:text-slate-200"
          >
            <Menu className="h-5 w-5 text-slate-500 dark:text-slate-400" />
            <span className="mt-1 text-[10px] tracking-tight">Menu</span>
          </button>
        </nav>

        {/* Individual Profile Edit Modal */}
        {user && profileModalOpen && (
          <Suspense fallback={null}>
            <EditProfileModal
              isOpen={profileModalOpen}
              onClose={() => setProfileModalOpen(false)}
              onProfileUpdated={() => window.location.reload()}
            />
          </Suspense>
        )}
    </div>
  );
}

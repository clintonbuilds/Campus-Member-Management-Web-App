import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  LayoutDashboard,
  MapPin,
  Phone,
  QrCode,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { ROLE_LABELS, useAuth } from '../../contexts/AuthContext';
import { fetchHalls, fetchMemberProfileForUser, normalizeMembershipId, registerSelfMember, subscribeToEvents } from '../../lib/dataService';
import { formatEventStartTimeRemaining, isEventCheckinStarted } from '../../lib/smartEngine';
import { DEFAULT_HALLS, getHallNameByNumber, isFemaleHall } from '../../lib/seedData';
import { AcademicLevel, EventDoc, HallDoc, MemberDoc } from '../../types/aposa';
import { TacLogo } from '../../components/TacLogo';
import { DailyDevotionCard } from '../../components/DailyDevotionCard';
import { ToastBanner, ToastNotice } from '../../components/ToastBanner';

const QrPosterModal = lazy(() =>
  import('../../components/QrPosterModal').then((m) => ({ default: m.QrPosterModal }))
);
const EditProfileModal = lazy(() =>
  import('../../components/EditProfileModal').then((m) => ({ default: m.EditProfileModal }))
);

export function HomePage() {
  const { user, logout } = useAuth();
  const [showEditProfileModal, setShowEditProfileModal] = useState(false);
  const [halls, setHalls] = useState<HallDoc[]>(DEFAULT_HALLS);
  const [upcomingEvents, setUpcomingEvents] = useState<EventDoc[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [qrModalEvent, setQrModalEvent] = useState<EventDoc | null>(null);
  const [toast, setToast] = useState<ToastNotice | null>(null);

  // Complete profile modal state for users without a hall
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [joinFullName, setJoinFullName] = useState('');
  const [joinPhone, setJoinPhone] = useState('');
  const [joinHallId, setJoinHallId] = useState<number>(1);
  const [joinLevel, setJoinLevel] = useState<AcademicLevel>(100);
  const [joinIsFirstTimer, setJoinIsFirstTimer] = useState(false);
  const [joinPrayerRequest, setJoinPrayerRequest] = useState('');
  const [savingJoin, setSavingJoin] = useState(false);
  const [joinError, setJoinError] = useState('');
  const [joinSuccess, setJoinSuccess] = useState('');

  const [memberDoc, setMemberDoc] = useState<MemberDoc | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const copiedTimerRef = useRef<number | null>(null);
  const reloadTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) window.clearTimeout(copiedTimerRef.current);
      if (reloadTimerRef.current) window.clearTimeout(reloadTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (user?.role === 'member') {
      fetchMemberProfileForUser(user.uid, user.email)
        .then((doc) => {
          if (doc) setMemberDoc(doc);
        })
        .catch(() => {});
    }
    if (user?.role === 'member' && !user.hallId) {
      setShowJoinModal(true);
      if (user.fullName && user.fullName !== 'APOCASA User' && !user.fullName.includes('@')) {
        setJoinFullName((prev) => prev || user.fullName);
      }
    }
  }, [user?.uid, user?.role, user?.email, user?.hallId, user?.fullName]);

  const rawActiveId = user?.membershipId || memberDoc?.membershipId;
  const activeMembershipId = rawActiveId ? normalizeMembershipId(rawActiveId) : '';

  const handleCopyId = async (idToCopy: string) => {
    try {
      await navigator.clipboard.writeText(idToCopy);
      setCopiedId(true);
      setToast({ type: 'success', text: `Membership ID ${idToCopy} copied to clipboard.` });
      if (copiedTimerRef.current) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => setCopiedId(false), 2000);
    } catch {
      // Ignore clipboard write error
    }
  };

  useEffect(() => {
    fetchHalls()
      .then(setHalls)
      .catch(() => {});
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const unsub = subscribeToEvents((allEvents) => {
      const relevant = allEvents
        .filter(
          (e) =>
            e.status === 'active' ||
            new Date(e.eventDate).getTime() >= startOfToday.getTime()
        )
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        });
      setUpcomingEvents(relevant);
      setEventsLoading(false);
    });
    return () => unsub();
  }, [user?.uid]);

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl space-y-5 sm:space-y-6">
      <ToastBanner notice={toast} onDismiss={() => setToast(null)} />
      {/* Top Banner */}
      {!user ? (
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-blue-200/80 bg-gradient-to-r from-blue-50/90 via-white to-amber-50/40 px-5 py-3.5 shadow-2xs dark:border-blue-500/30 dark:from-blue-950/50 dark:via-slate-900 dark:to-amber-950/25 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <div className="font-display text-sm font-bold text-[#0b1c48]">
                New to APOCASA? Welcome Home
              </div>
              <p className="text-xs text-slate-600">
                Complete your first-timer slip or self-register to receive your official Membership ID and quick QR check-in.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/first-timer"
              className="inline-flex min-h-[44px] sm:min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-amber-600 active:scale-95"
            >
              I&apos;m New
            </Link>
            <Link
              to="/login?mode=signup"
              className="inline-flex min-h-[44px] sm:min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0b1c48] px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#1e3a8a] active:scale-95"
            >
              Self-Register
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-5 py-3.5 shadow-xs sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#1e3a8a]">
                <CheckCircle2 className="h-4 w-4" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-sm font-bold text-[#0b1c48]">
                    Signed in as {user.fullName} ({ROLE_LABELS[user.role]}
                    {user.role === 'hall_executive' && user.hallId
                      ? ` · ${getHallNameByNumber(user.hallId, halls)}`
                      : ''})
                  </span>
                  {activeMembershipId && (
                    <span className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50/70 px-2 py-0.5 font-mono text-xs font-bold text-[#0b1c48] tabular-nums">
                      ID: {activeMembershipId}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowEditProfileModal(true)}
                    className="ml-0.5 inline-flex min-h-[32px] items-center gap-1 text-xs font-semibold text-blue-700 underline hover:text-blue-900 active:scale-95"
                  >
                    Edit Profile
                  </button>
                </div>
                <p className="mt-0.5 text-xs text-slate-600">
                  {user.role === 'member'
                    ? 'Your member account is active. Scan meeting QR codes or view upcoming fellowship services below.'
                    : 'Your role permissions are active. Continue directly to the executive dashboard.'}
                </p>
              </div>
            </div>
            {user.role === 'member' ? (
              <Link
                to="/checkin"
                className="inline-flex min-h-[44px] sm:min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0b1c48] to-[#2563eb] px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:brightness-110"
              >
                Meeting QR Check-In
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <Link
                to="/admin"
                className="inline-flex min-h-[44px] sm:min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0b1c48] to-[#2563eb] px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:brightness-110"
              >
                Open Dashboard
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
          </div>

          {/* Member Digital Identity Card */}
          {user.role === 'member' && activeMembershipId && (
            <div className="flex w-full max-w-full min-w-0 flex-col justify-between gap-4 rounded-2xl border border-[#1e3a8a]/20 bg-gradient-to-r from-[#0b1c48]/5 via-white to-amber-50/40 p-4 shadow-xs dark:border-blue-500/30 dark:from-[#0b1c48]/55 dark:via-slate-900 dark:to-amber-950/20 sm:flex-row sm:items-center sm:p-5">
              <div className="flex min-w-0 flex-1 items-start gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0b1c48] to-[#1e3a8a] text-amber-300 shadow-xs">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-extrabold tracking-wider text-[#1e3a8a] uppercase">
                      APOCASA Digital ID
                    </span>
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                      Active Member
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2">
                    <span className="font-mono break-all text-base font-extrabold tracking-wide text-[#0b1c48] tabular-nums sm:text-lg">
                      {activeMembershipId}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyId(activeMembershipId)}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50"
                      title="Copy Membership ID"
                    >
                      {copiedId ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          <span className="text-emerald-700">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5 text-slate-500" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p className="mt-1 break-words text-xs text-slate-600">
                    {user.hallId ? getHallNameByNumber(user.hallId, halls) : 'Campus Hall'} · Use this ID or your phone number for QR attendance check-in.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowEditProfileModal(true)}
                  className="inline-flex min-h-[44px] sm:min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-xs transition hover:bg-slate-50 active:scale-95"
                >
                  <User className="h-3.5 w-3.5 text-slate-500" />
                  Edit Profile
                </button>
                <Link
                  to="/checkin"
                  className="inline-flex min-h-[44px] sm:min-h-[38px] items-center gap-1.5 rounded-xl border border-[#1e3a8a]/20 bg-white px-3.5 py-2 text-xs font-bold text-[#0b1c48] shadow-xs transition hover:bg-blue-50/70 active:scale-95"
                >
                  <QrCode className="h-3.5 w-3.5 text-blue-600" />
                  Check In With ID
                </Link>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Complete Hall Profile Banner for Members without Assigned Hall */}
      {user && user.role === 'member' && !user.hallId && (
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50/95 p-4 shadow-xs sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div>
              <div className="text-sm font-bold text-slate-900">
                Join Your Campus Hall Directory
              </div>
              <p className="text-xs text-slate-600">
                Welcome {user.fullName}! Select your campus hall and academic level so you appear in the fellowship directory and connect with your Hall Executive.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setJoinError('');
              setJoinSuccess('');
              setShowJoinModal(true);
            }}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-amber-600"
          >
            Select Hall &amp; Join
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Hero Card */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#06112e] via-[#0b1c48] to-[#1e3a8a] p-6 text-white shadow-xl shadow-[#0b1c48]/15 sm:p-10">
        <div className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-amber-400/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-blue-500/20 blur-3xl" />

        <div className="relative max-w-3xl">
          <div className="inline-flex max-w-full flex-wrap items-center gap-2.5 rounded-xl bg-[#06112e]/85 px-3.5 py-2 ring-1 ring-amber-400/30 sm:gap-3">
            <TacLogo compact />
            <span className="hidden h-4 w-px bg-white/25 sm:inline-block" />
            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-amber-200 uppercase sm:text-[11px]">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" aria-hidden="true" />
              APOCASA CAMPUS FELLOWSHIP · 8 HALLS UNITED IN CHRIST
            </span>
          </div>

          <h1 className="font-display mt-5 text-2xl font-extrabold tracking-tight text-white sm:text-4xl lg:text-[44px] lg:leading-[1.12]">
            Building Christ-Centered Leaders Across Every Campus Hall.
          </h1>

          <p className="mt-3.5 max-w-2xl text-sm leading-relaxed text-blue-100/90 sm:text-[15px]">
            Connect with one of our 8 campus halls, check in instantly with today&apos;s meeting QR
            code, submit your First-Timer welcome slip, or manage fellowship administration in one
            unified portal.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-2.5 sm:gap-3">
            <Link
              to="/checkin"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-white px-4.5 py-2.5 text-xs font-bold text-[#0b1c48] shadow-sm transition hover:bg-blue-50 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 sm:text-sm"
            >
              <QrCode className="h-4 w-4 text-blue-600" />
              Meeting QR Check-In
            </Link>

            {!user ? (
              <>
                <Link
                  to="/first-timer"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-400 px-4.5 py-2.5 text-xs font-extrabold text-[#0b1c48] dark:text-[#0b1c48] shadow-sm transition hover:bg-amber-300 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:text-sm"
                >
                  <Sparkles className="h-4 w-4" />
                  I&apos;m New
                </Link>

                <Link
                  to="/login?mode=signup"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-white/15 px-4.5 py-2.5 text-xs font-semibold text-white ring-1 ring-white/25 transition hover:bg-white/25 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:text-sm"
                >
                  <User className="h-4 w-4 text-amber-300" />
                  Self-Register
                </Link>
              </>
            ) : (
              <>
                {user.role === 'member' && !user.hallId && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setJoinIsFirstTimer(true);
                        setJoinError('');
                        setJoinSuccess('');
                        setShowJoinModal(true);
                      }}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-400 px-4.5 py-2.5 text-xs font-extrabold text-[#0b1c48] dark:text-[#0b1c48] shadow-sm transition hover:bg-amber-300 sm:text-sm"
                    >
                      <Sparkles className="h-4 w-4" />
                      I&apos;m New
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setJoinIsFirstTimer(false);
                        setJoinError('');
                        setJoinSuccess('');
                        setShowJoinModal(true);
                      }}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-white/15 px-4.5 py-2.5 text-xs font-semibold text-white ring-1 ring-white/25 transition hover:bg-white/25 sm:text-sm"
                    >
                      <User className="h-4 w-4 text-amber-300" />
                      Self-Register
                    </button>
                  </>
                )}

                {user.role !== 'member' && (
                  <Link
                    to="/admin"
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-400 px-4.5 py-2.5 text-xs font-extrabold text-[#0b1c48] dark:text-[#0b1c48] shadow-sm transition hover:bg-amber-300 sm:text-sm"
                  >
                    <LayoutDashboard className="h-4 w-4" />
                    Open Executive Dashboard
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                )}
              </>
            )}

            <Link
              to="/events"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-white/10 px-4 py-2.5 text-xs font-semibold text-blue-100 ring-1 ring-white/15 transition hover:bg-white/20 hover:text-white sm:text-sm"
            >
              <CalendarDays className="h-4 w-4" />
              Upcoming Events
            </Link>
          </div>
        </div>
      </section>

      {/* Daily Devotion & Motivation (Auto-updated daily at midnight GMT) */}
      <DailyDevotionCard />

      {/* Upcoming Events About to Happen */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-display flex items-center gap-2 text-base font-bold text-[#0b1c48] sm:text-lg">
              <CalendarDays className="h-5 w-5 text-blue-600" />
              Upcoming Fellowship Events
            </h2>
            <p className="text-xs text-slate-500">
              Services and gatherings about to happen across APOCASA campus halls.
            </p>
          </div>
          <Link to="/events" className="text-xs font-semibold text-blue-600 hover:underline">
            All Events →
          </Link>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3.5 md:grid-cols-3">
          {eventsLoading ? (
            [0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="skeleton-shimmer h-3.5 w-24 rounded" />
                  <div className="skeleton-shimmer h-5 w-16 rounded-full" />
                </div>
                <div className="skeleton-shimmer h-4 w-4/5 rounded" />
                <div className="skeleton-shimmer h-3.5 w-2/3 rounded" />
                <div className="skeleton-shimmer h-9 w-full rounded-lg" />
              </div>
            ))
          ) : upcomingEvents.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center text-xs text-slate-500 md:col-span-3">
              No upcoming services scheduled right now. View{' '}
              <Link to="/events" className="font-semibold text-blue-600 hover:underline">
                All Fellowship Events
              </Link>
              .
            </div>
          ) : (
            upcomingEvents.slice(0, 6).map((evt) => {
              const started = isEventCheckinStarted(evt);
              return (
                <div
                  key={evt.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-4 transition hover:border-blue-200 hover:bg-white"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold tracking-wider text-blue-600 uppercase">
                        {evt.eventType.replace(/_/g, ' ')}
                      </span>
                      {evt.status === 'active' ? (
                        started ? (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                            Open Now
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            <Clock className="h-2.5 w-2.5" />
                            {formatEventStartTimeRemaining(evt)}
                          </span>
                        )
                      ) : (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-500">
                          Closed
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1.5 text-sm font-bold text-slate-900">{evt.title}</h3>
                    <div className="mt-2 space-y-1 text-xs text-slate-500">
                      <div>
                        {new Date(evt.eventDate).toLocaleDateString(undefined, {
                          weekday: 'short',
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                      <div className="flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                        <span className="truncate">{evt.venue}</span>
                      </div>
                    </div>
                  </div>
                  {evt.status === 'active' &&
                    (started ? (
                      evt.qrToken ? (
                        <div className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                          <button
                            type="button"
                            onClick={() => setQrModalEvent(evt)}
                            className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                          >
                            <QrCode className="h-3.5 w-3.5 text-blue-600" />
                            View QR
                          </button>
                          <Link
                            to={`/check-in/${evt.id}?t=${encodeURIComponent(evt.qrToken)}`}
                            className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#2563eb] px-2.5 py-1.5 text-xs font-bold text-white hover:bg-blue-700 transition"
                          >
                            Check In Now
                          </Link>
                        </div>
                      ) : (
                        <Link
                          to="/checkin"
                          className="mt-3 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2563eb] px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700"
                        >
                          <QrCode className="h-3.5 w-3.5" />
                          Scan QR to Check In
                        </Link>
                      )
                    ) : (
                      <div className="mt-3">
                        <Link
                          to={`/check-in/${evt.id}`}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition"
                        >
                          <Clock className="h-3.5 w-3.5 text-amber-600" />
                          Check-in opens {new Date(evt.eventDate).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                        </Link>
                      </div>
                    ))}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* 8 Campus Halls Directory */}
      <section className="w-full max-w-full min-w-0 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs sm:p-6">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-[#0b1c48] sm:text-lg">
              Our 8 Campus Halls
            </h2>
            <p className="break-words text-xs text-slate-500">
              Every resident belongs to a caring campus hall fellowship led by Hall Executives.
            </p>
          </div>
          <Link to="/about" className="shrink-0 text-xs font-semibold text-blue-600 hover:underline">
            View Weekly Services →
          </Link>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="min-w-0 w-full">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold tracking-wider text-rose-700 uppercase">
                Female Halls
              </span>
              <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-rose-200/60">
                {halls.filter(isFemaleHall).length} Halls
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {halls.filter(isFemaleHall).map((hall) => (
                <div
                  key={hall.id}
                  className="w-full max-w-full min-w-0 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-rose-300 hover:bg-white hover:shadow-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center rounded-lg bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-white">
                      Female
                    </span>
                    <Building2 className="h-4 w-4 shrink-0 text-slate-400" />
                  </div>
                  <h3 className="font-display mt-2.5 break-words text-sm font-bold text-slate-900">{hall.name}</h3>
                  <p className="mt-1 break-words text-xs leading-relaxed text-slate-500">{hall.description}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="min-w-0 w-full">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold tracking-wider text-[#1e3a8a] uppercase">
                Male Halls
              </span>
              <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#1e3a8a] ring-1 ring-blue-200/60">
                {halls.filter((h) => !isFemaleHall(h)).length} Halls
              </span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {halls
                .filter((h) => !isFemaleHall(h))
                .map((hall) => (
                  <div
                    key={hall.id}
                    className="w-full max-w-full min-w-0 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-300 hover:bg-white hover:shadow-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center rounded-lg bg-[#0b1c48] px-2 py-0.5 text-[11px] font-bold text-white">
                        Male
                      </span>
                      <Building2 className="h-4 w-4 shrink-0 text-slate-400" />
                    </div>
                    <h3 className="font-display mt-2.5 break-words text-sm font-bold text-slate-900">{hall.name}</h3>
                    <p className="mt-1 break-words text-xs leading-relaxed text-slate-500">{hall.description}</p>
                  </div>
                ))}
            </div>
          </div>
        </div>
      </section>

      {qrModalEvent && (
        <Suspense fallback={null}>
          <QrPosterModal event={qrModalEvent} onClose={() => setQrModalEvent(null)} />
        </Suspense>
      )}

      {/* Modal: Mandatory Fellowship Profile Completion for Members without Hall */}
      {showJoinModal && user && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Complete Fellowship Profile
                  </h3>
                  <p className="text-xs text-slate-500">
                    Enter your phone and hall to join the directory & get your Membership ID.
                  </p>
                </div>
              </div>

              {/* Signed-in Account Info Bar */}
              <div className="mt-3 flex items-center justify-between rounded-xl bg-blue-50/70 border border-blue-200/60 px-3 py-2 text-xs text-blue-800">
                <span className="truncate">
                  Account: <strong>{user.email || 'Google User'}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => logout()}
                  className="shrink-0 font-semibold text-blue-700 hover:text-blue-900 underline ml-2"
                >
                  Switch Account
                </button>
              </div>
            </div>

            {joinError && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {joinError}
              </div>
            )}

            {joinSuccess && (
              <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                {joinSuccess}
              </div>
            )}

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setJoinError('');
                setJoinSuccess('');
                const cleanName = joinFullName.trim() || user.fullName || 'Fellowship Member';
                if (!cleanName || cleanName.length < 2) {
                  setJoinError('Please enter your full name (at least 2 characters).');
                  return;
                }
                const cleanPhone = joinPhone.trim();
                if (!cleanPhone || cleanPhone.length < 10) {
                  setJoinError('Please enter a valid phone number (at least 10 digits).');
                  return;
                }
                setSavingJoin(true);
                try {
                  const selHall = halls.find((h) => h.hallNumber === joinHallId);
                  const resHallName = selHall?.name || getHallNameByNumber(joinHallId, halls);
                  const inferredGender = selHall ? (isFemaleHall(selHall) ? 'female' : 'male') : '';
                  const res = await registerSelfMember({
                    uid: user.uid,
                    fullName: cleanName,
                    phone: cleanPhone,
                    email: user.email,
                    academicLevel: joinLevel,
                    hallId: joinHallId,
                    hallName: resHallName,
                    gender: inferredGender,
                    isFirstTimer: joinIsFirstTimer,
                    prayerRequest: joinPrayerRequest.trim() || undefined,
                  });
                  setJoinSuccess(`Registered successfully! Membership ID: ${res.memberId}. Reloading...`);
                  if (reloadTimerRef.current) window.clearTimeout(reloadTimerRef.current);
                  reloadTimerRef.current = window.setTimeout(() => {
                    window.location.reload();
                  }, 1000);
                } catch (err) {
                  setJoinError(err instanceof Error ? err.message : 'Failed to join hall directory.');
                  setSavingJoin(false);
                }
              }}
              className="mt-4 space-y-3.5"
            >
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Full Name *
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={joinFullName}
                    onChange={(e) => setJoinFullName(e.target.value)}
                    placeholder="e.g. Emmanuel Kofi Mensah"
                    className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Phone Number *
                </label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="tel"
                    required
                    value={joinPhone}
                    onChange={(e) => setJoinPhone(e.target.value)}
                    placeholder="e.g. 024 123 4567"
                    className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Used for fellowship announcements and QR code check-in lookups.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Campus Hall *
                  </label>
                  <select
                    value={joinHallId}
                    onChange={(e) => setJoinHallId(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                  >
                    <optgroup label="Female Halls">
                      {halls.filter(isFemaleHall).map((h) => (
                        <option key={h.hallNumber} value={h.hallNumber}>
                          {h.name}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Male Halls">
                      {halls
                        .filter((h) => !isFemaleHall(h))
                        .map((h) => (
                          <option key={h.hallNumber} value={h.hallNumber}>
                            {h.name}
                          </option>
                        ))}
                    </optgroup>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Academic Level *
                  </label>
                  <select
                    value={joinLevel}
                    onChange={(e) => setJoinLevel(Number(e.target.value) as AcademicLevel)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                  >
                    <option value={100}>Level 100</option>
                    <option value={200}>Level 200</option>
                    <option value={300}>Level 300</option>
                    <option value={400}>Level 400</option>
                  </select>
                </div>
              </div>

              {/* First-Timer Welcome Slip Option */}
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                <label className="flex items-center gap-2 text-xs font-semibold text-amber-950 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={joinIsFirstTimer}
                    onChange={(e) => setJoinIsFirstTimer(e.target.checked)}
                    className="h-4 w-4 rounded border-amber-300 text-amber-600 focus:ring-amber-500"
                  />
                  <span>I&apos;m New (First Timer visiting APOCASA)</span>
                </label>
                {joinIsFirstTimer && (
                  <div className="mt-2.5">
                    <label className="mb-1 block text-[11px] font-semibold text-amber-900">
                      Prayer Request / Note (Optional)
                    </label>
                    <input
                      type="text"
                      value={joinPrayerRequest}
                      onChange={(e) => setJoinPrayerRequest(e.target.value)}
                      placeholder="e.g. Pray for academics &amp; peace"
                      className="w-full rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-amber-600 focus:outline-none"
                    />
                  </div>
                )}
              </div>

              <div className="pt-2 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => logout()}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Sign Out
                </button>
                <button
                  type="submit"
                  disabled={savingJoin}
                  className="grow rounded-xl bg-[#2563eb] px-5 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-blue-700 disabled:opacity-60 transition"
                >
                  {savingJoin ? 'Saving Profile...' : 'Complete & Get Membership ID'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Individual Profile Edit Modal */}
      {showEditProfileModal && (
        <Suspense fallback={null}>
          <EditProfileModal
            isOpen={showEditProfileModal}
            onClose={() => setShowEditProfileModal(false)}
            onProfileUpdated={(updatedMember) => {
              setMemberDoc(updatedMember);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}

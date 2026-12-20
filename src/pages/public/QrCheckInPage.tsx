import { FormEvent, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  QrCode,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  fetchHalls,
  fetchPublicEvent,
  normalizeMembershipId,
  submitPublicSelfRegistration,
  submitQrCheckIn,
  subscribeToSingleAttendanceRecord,
} from '../../lib/dataService';
import {
  clearRememberedCheckInProfile,
  formatEventStartTimeRemaining,
  isEventAutoClosedExpired,
  isEventCheckinStarted,
  loadRememberedCheckInProfile,
  RememberedCheckInProfile,
  saveRememberedCheckInProfile,
} from '../../lib/smartEngine';
import { DEFAULT_HALLS, getHallNameByNumber } from '../../lib/seedData';
import {
  AcademicLevel,
  AttendanceRecordDoc,
  HallDoc,
  PublicEventDoc,
  QrCheckInResponse,
} from '../../types/aposa';

export function QrCheckInPage() {
  const { eventId = '' } = useParams();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const token = searchParams.get('t') || '';
  const fallbackTitle = searchParams.get('title') || '';
  const fallbackVenue = searchParams.get('venue') || '';
  const fallbackDate = searchParams.get('date') || '';

  const [eventInfo, setEventInfo] = useState<PublicEventDoc | null>(null);
  const [loadingEvent, setLoadingEvent] = useState(true);
  const [rememberedProfile, setRememberedProfile] = useState<RememberedCheckInProfile | null>(() =>
    loadRememberedCheckInProfile()
  );
  const [identifier, setIdentifier] = useState(() => loadRememberedCheckInProfile()?.identifier || '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [showQuickRegister, setShowQuickRegister] = useState(false);
  const [halls, setHalls] = useState<HallDoc[]>(DEFAULT_HALLS);
  const [quickName, setQuickName] = useState('');
  const [quickPhone, setQuickPhone] = useState('');
  const [quickEmail, setQuickEmail] = useState('');
  const [quickHallId, setQuickHallId] = useState<number>(1);
  const [quickLevel, setQuickLevel] = useState<AcademicLevel>(100);
  const [checkInSuccess, setCheckInSuccess] = useState<QrCheckInResponse | null>(null);
  const [liveRecord, setLiveRecord] = useState<AttendanceRecordDoc | null>(null);
  const [sawRecordOnce, setSawRecordOnce] = useState(false);

  // Live ticking clock state synchronized with server time offset
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [liveNowMs, setLiveNowMs] = useState(() => Date.now());

  const isClosed =
    Boolean(eventInfo) &&
    (eventInfo!.status === 'closed' || isEventAutoClosedExpired(eventInfo!));
  const isStarted =
    Boolean(eventInfo) && isEventCheckinStarted(eventInfo!, liveNowMs);
  const isUpcoming = Boolean(eventInfo) && !isClosed && !isStarted;
  const isOpen = Boolean(eventInfo) && !isClosed && isStarted;

  useEffect(() => {
    if (!checkInSuccess?.memberId || !eventId) return;
    setSawRecordOnce(false);
    const unsub = subscribeToSingleAttendanceRecord(eventId, checkInSuccess.memberId, (rec) => {
      setLiveRecord(rec);
      if (rec) setSawRecordOnce(true);
    });
    return () => unsub();
  }, [checkInSuccess?.memberId, eventId]);

  useEffect(() => {
    setLoadingEvent(true);
    fetchPublicEvent(eventId, {
      title: fallbackTitle,
      venue: fallbackVenue,
      eventDate: fallbackDate,
      token,
    })
      .then(setEventInfo)
      .catch(() => setEventInfo(null))
      .finally(() => setLoadingEvent(false));
  }, [eventId, fallbackDate, fallbackTitle, fallbackVenue, token]);

  useEffect(() => {
    fetchHalls()
      .then(setHalls)
      .catch(() => {});
  }, []);

  useEffect(() => {
    const interval = setInterval(() => {
      setLiveNowMs(Date.now() + clockOffsetMs);
    }, checkInSuccess ? 250 : 1000);
    return () => clearInterval(interval);
  }, [checkInSuccess, clockOffsetMs]);

  const performCheckIn = async (targetIdentifier: string) => {
    const res = await submitQrCheckIn({
      eventId,
      token,
      identifier: targetIdentifier,
      recorderUid: user?.uid,
      fallbackEvent: fallbackTitle
        ? {
            title: fallbackTitle,
            venue: fallbackVenue,
            eventDate: fallbackDate,
          }
        : undefined,
    });
    saveRememberedCheckInProfile({
      identifier: targetIdentifier.trim(),
      memberName: res.memberName,
      hallName: res.hallName,
      academicLevel: res.academicLevel,
    });
    setRememberedProfile(loadRememberedCheckInProfile());
    const offset = res.serverNowMs - Date.now();
    setClockOffsetMs(offset);
    setLiveNowMs(Date.now() + offset);
    setCheckInSuccess(res);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await performCheckIn(identifier);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to complete check-in.';
      setError(msg);
      if (msg.toLowerCase().includes('no active member matched')) {
        const trimmed = identifier.trim();
        if (trimmed.includes('@')) {
          setQuickEmail(trimmed);
        } else if (trimmed) {
          setQuickPhone(trimmed);
        }
        setShowQuickRegister(true);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickRegisterAndCheckIn = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const chosenHall = halls.find((h) => h.hallNumber === quickHallId);
      await submitPublicSelfRegistration({
        fullName: quickName,
        phone: quickPhone,
        email: quickEmail,
        academicLevel: quickLevel,
        hallId: quickHallId,
        hallName: chosenHall?.name || getHallNameByNumber(quickHallId, halls),
      });
      await performCheckIn(quickPhone || quickEmail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register and check in.');
    } finally {
      setSubmitting(false);
    }
  };

  // Bright Live Verification Screen (anti-screenshot live ticking clock)
  if (checkInSuccess) {
    const liveDate = new Date(liveNowMs);
    const timeFormatted = liveDate.toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    const dateFormatted = liveDate.toLocaleDateString('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

    const isRemoved = sawRecordOnce && !liveRecord;
    const isConfirmed =
      !isRemoved &&
      (liveRecord?.confirmationStatus === 'confirmed' ||
        checkInSuccess.confirmationStatus === 'confirmed');

    const backdropClass = isRemoved
      ? 'from-rose-700 via-red-700 to-slate-950'
      : isConfirmed
      ? 'from-emerald-600 via-emerald-700 to-teal-800'
      : 'from-[#06112e] via-[#1e3a8a] to-amber-700';

    const cardRingClass = isRemoved
      ? 'ring-rose-200/40'
      : isConfirmed
      ? 'ring-emerald-200/60'
      : 'ring-amber-300/45';

    return (
      <div
        className={`safe-top safe-bottom flex min-h-[100dvh] flex-col items-center justify-center bg-gradient-to-br ${backdropClass} px-3 py-4 text-white transition-colors duration-500 sm:p-6`}
      >
        <div
          className={`animate-fade-in-up w-full max-w-md rounded-3xl bg-white/12 p-5 text-center shadow-2xl ring-2 ${cardRingClass} backdrop-blur-xl sm:p-8`}
        >
          {/* Unmistakable State Seal */}
          <div className="relative mx-auto flex h-24 w-24 items-center justify-center">
            <span
              className={`animate-pulse-ring absolute inset-0 rounded-full ${
                isRemoved
                  ? 'bg-rose-300/45'
                  : isConfirmed
                  ? 'bg-emerald-200/50'
                  : 'bg-amber-300/45'
              }`}
            />
            <div
              className={`relative flex h-20 w-20 items-center justify-center rounded-full bg-white shadow-xl dark:bg-white ${
                isRemoved
                  ? 'text-rose-600 dark:text-rose-600'
                  : isConfirmed
                  ? 'text-emerald-600 dark:text-emerald-600'
                  : 'text-amber-600 dark:text-amber-600'
              }`}
            >
              {isRemoved ? (
                <AlertCircle className="h-12 w-12" />
              ) : isConfirmed ? (
                <CheckCircle2 className="h-12 w-12 stroke-[2.3]" />
              ) : (
                <Clock className="h-11 w-11 stroke-[2.3]" />
              )}
            </div>
          </div>

          <div className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-black/25 px-3.5 py-1 text-[11px] font-bold uppercase tracking-widest text-white ring-1 ring-white/20">
            <ShieldCheck className="h-3.5 w-3.5 text-amber-300" />
            Live Door Verification Pass
          </div>

          <h1 className="font-display mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-[2.1rem]">
            {isConfirmed
              ? 'Check-In Successful'
              : isRemoved
              ? 'Check-In Removed'
              : 'Attendance Submitted'}
          </h1>
          <p className="mt-1.5 text-sm leading-snug text-white/90">
            {isRemoved
              ? 'An administrator removed or rejected this check-in.'
              : isConfirmed
              ? 'Verified & confirmed by Admin. Present this screen to an usher at the door.'
              : checkInSuccess.alreadyCheckedIn
              ? 'Already scanned — hold on while an usher/admin confirms your check-in.'
              : 'Recorded cleanly. Waiting briefly for Admin confirmation in the portal.'}
          </p>

          {/* High-Contrast Usher Glance Status Banner */}
          <div className="mt-4">
            {isRemoved ? (
              <span className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-white px-5 py-2 text-xs font-extrabold uppercase tracking-wide text-rose-700 shadow-lg dark:bg-white dark:text-rose-700">
                <AlertCircle className="h-4 w-4 text-rose-600 dark:text-rose-600" />
                Removed by Admin
              </span>
            ) : isConfirmed ? (
              <span className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-white px-5 py-2 text-xs font-extrabold uppercase tracking-wide text-emerald-700 shadow-lg ring-2 ring-emerald-200/70 dark:bg-white dark:text-emerald-700">
                <CheckCircle2 className="h-4.5 w-4.5 text-emerald-600 dark:text-emerald-600" />
                Confirmed by Admin
              </span>
            ) : (
              <span className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-amber-400 px-5 py-2 text-xs font-extrabold uppercase tracking-wide text-[#0b1c48] shadow-lg dark:text-[#0b1c48]">
                <Clock className="h-4 w-4 animate-pulse" />
                Waiting Admin Confirmation
              </span>
            )}
          </div>

          {/* Live Ticking Clock (Anti-Screenshot Indicator) */}
          <div
            className={`mt-5 rounded-2xl bg-slate-950/55 p-4 ring-1 sm:p-5 ${
              isConfirmed
                ? 'ring-emerald-300/45'
                : isRemoved
                ? 'ring-rose-300/45'
                : 'ring-amber-300/45'
            }`}
          >
            <div className="flex items-center justify-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-white/80">
              <Clock className="h-3.5 w-3.5 animate-pulse text-amber-300" />
              Live Ticking Clock · Do Not Screenshot
            </div>
            <div
              data-testid="live-ticking-clock"
              className="font-mono-clock mt-1.5 text-4xl font-extrabold tracking-wider text-white tabular-nums sm:text-5xl"
            >
              {timeFormatted}
            </div>
            <div className="mt-1.5 text-xs font-medium text-white/85">{dateFormatted}</div>
          </div>

          {/* Attendee Verification Pass Details */}
          <div className="mt-5 w-full max-w-full min-w-0 space-y-2.5 rounded-2xl bg-white p-4 text-left text-slate-900 shadow-xl sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-slate-100 pb-2.5 min-w-0">
              <span className="shrink-0 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Member
              </span>
              <span className="font-display min-w-0 break-words text-right text-base font-extrabold text-[#0b1c48]">
                {checkInSuccess.memberName}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-slate-100 pb-2.5 min-w-0">
              <span className="shrink-0 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Hall &amp; Level
              </span>
              <span className="rounded-lg bg-blue-50 px-2.5 py-0.5 text-right text-xs font-bold text-[#1e3a8a] break-words">
                {checkInSuccess.hallName} · L{checkInSuccess.academicLevel}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-slate-100 pb-2.5 min-w-0">
              <span className="shrink-0 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Event
              </span>
              <span className="min-w-0 break-words text-right text-xs font-semibold text-slate-700 sm:text-sm">
                {checkInSuccess.eventTitle}
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-0.5 min-w-0">
              <span className="shrink-0 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Verify Code
              </span>
              <code
                className={`rounded-lg px-2.5 py-1 font-mono text-xs font-extrabold tabular-nums break-all ${
                  isConfirmed
                    ? 'bg-emerald-100 text-emerald-800'
                    : isRemoved
                    ? 'bg-rose-100 text-rose-800'
                    : 'bg-amber-100 text-amber-900'
                }`}
              >
                {checkInSuccess.verificationCode}
              </code>
            </div>
          </div>

          <Link
            to="/home"
            className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-xl px-4 py-2 text-xs font-bold text-white/95 underline underline-offset-4 transition hover:bg-white/10 hover:text-white"
          >
            Return to Portal Home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="safe-top safe-bottom flex min-h-[100dvh] flex-col items-center justify-center bg-gradient-to-br from-[#06112e] via-[#0b1c48] to-[#1e3a8a] px-3 py-4 sm:p-6">
      <div className="animate-fade-in-up w-full max-w-md rounded-3xl border border-slate-200/80 bg-white p-5 shadow-2xl dark:border-slate-700/80 dark:bg-slate-900 sm:p-8">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 ring-1 ring-amber-200/80">
            <QrCode className="h-6 w-6" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-bold uppercase tracking-wider text-amber-700">
              APOCASA Attendance Check-In
            </div>
            <h1 className="font-display truncate text-lg font-extrabold text-[#0b1c48]">
              {loadingEvent ? 'Loading event...' : eventInfo?.title || 'Fellowship Event'}
            </h1>
          </div>
        </div>

        {!loadingEvent && (!eventInfo || !token) && (
          <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-center">
            <AlertCircle className="mx-auto h-8 w-8 text-rose-600" />
            <h2 className="mt-2 font-bold text-rose-900">Invalid QR Check-In Link</h2>
            <p className="mt-1 text-xs text-rose-700">
              Please scan the official event QR code displayed by the fellowship ushers.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Link
                to="/checkin"
                className="inline-block rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                Scan Event QR Code
              </Link>
              <Link
                to="/home"
                className="inline-block rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
              >
                Return to Portal Home
              </Link>
            </div>
          </div>
        )}

        {!loadingEvent && eventInfo && isClosed && (
          <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center">
            <Lock className="mx-auto h-9 w-9 text-rose-600" />
            <h2 className="mt-3 text-lg font-bold text-rose-900">Check-In Window Closed</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-rose-700">
              {eventInfo.status === 'closed'
                ? 'An administrator has closed QR check-in for '
                : 'The scheduled QR check-in timer expired for '}
              <strong>{eventInfo.title}</strong>. Please speak with an usher or Hall Executive for
              manual attendance.
            </p>
            <Link
              to="/home"
              className="mt-4 inline-block rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
            >
              Return to Portal Home
            </Link>
          </div>
        )}

        {!loadingEvent && eventInfo && isUpcoming && (
          <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50/80 p-6 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 shadow-xs">
              <Calendar className="h-7 w-7" />
            </div>
            <div className="mt-3.5 inline-flex items-center gap-1.5 rounded-full bg-amber-200/70 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wide text-amber-900">
              <Clock className="h-3.5 w-3.5" />
              {formatEventStartTimeRemaining(eventInfo, liveNowMs)}
            </div>
            <h2 className="mt-2.5 text-lg font-bold text-slate-900">
              Check-In Has Not Started Yet
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 max-w-md mx-auto">
              Check-in for <strong>{eventInfo.title}</strong> opens automatically when the scheduled service time arrives. Attendees cannot check in before the event begins.
            </p>

            <div className="mt-4 rounded-xl border border-amber-200/80 bg-white/90 p-3.5 text-left text-xs space-y-1.5 max-w-sm mx-auto shadow-xs">
              <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                Scheduled Service Time
              </div>
              <div className="text-sm font-bold text-slate-900">
                {new Date(eventInfo.eventDate).toLocaleString(undefined, {
                  weekday: 'short',
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </div>
              <div className="text-xs text-slate-600 flex items-center gap-1 pt-1 border-t border-slate-100">
                <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                <span>{eventInfo.venue}</span>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Link
                to="/home"
                className="rounded-xl bg-[#2563eb] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-blue-700"
              >
                Return to Fellowship Home
              </Link>
              <Link
                to="/events"
                className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                View Fellowship Schedule
              </Link>
            </div>
          </div>
        )}

        {!loadingEvent &&
          eventInfo &&
          token &&
          isOpen && (
          <div className="mt-6 space-y-4">
            {(rememberedProfile || user?.email) && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold tracking-wide text-emerald-800 uppercase">
                    <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                    Smart 1-Tap Check-In
                  </span>
                  {rememberedProfile && (
                    <button
                      type="button"
                      onClick={() => {
                        clearRememberedCheckInProfile();
                        setRememberedProfile(null);
                        setIdentifier('');
                      }}
                      className="text-[11px] font-semibold text-slate-500 hover:underline"
                    >
                      Not you?
                    </button>
                  )}
                </div>
                <div className="mt-1.5 text-sm font-bold text-slate-900">
                  {rememberedProfile?.memberName || user?.fullName}
                </div>
                <div className="text-xs text-slate-600">
                  {rememberedProfile
                    ? `${rememberedProfile.hallName} · L${rememberedProfile.academicLevel} · ${rememberedProfile.identifier}`
                    : user?.email}
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={async () => {
                    const target = rememberedProfile?.identifier || user?.email || '';
                    if (!target) return;
                    setIdentifier(target);
                    setError('');
                    setSubmitting(true);
                    try {
                      await performCheckIn(target);
                    } catch (err) {
                      setError(err instanceof Error ? err.message : 'Unable to complete check-in.');
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                  className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-emerald-500 disabled:opacity-60"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {submitting
                    ? 'Checking In...'
                    : `1-Tap Check In as ${
                        (rememberedProfile?.memberName || user?.fullName || 'Me').split(' ')[0]
                      }`}
                </button>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                <div>
                  <strong>Venue:</strong> {eventInfo.venue}
                </div>
                <div className="mt-0.5">
                  <strong>Date:</strong> {new Date(eventInfo.eventDate).toLocaleString()}
                </div>
              </div>

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  {error}
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Registered Phone, Email, or Membership ID *
                </label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="e.g. EJFWESCO000526, 0241001001, or email"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-3 text-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 focus:outline-none"
                />
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  {user?.membershipId && identifier !== normalizeMembershipId(user.membershipId) && (
                    <button
                      type="button"
                      onClick={() => setIdentifier(normalizeMembershipId(user.membershipId))}
                      className="text-xs font-semibold text-indigo-700 hover:underline"
                    >
                      Use my Membership ID ({normalizeMembershipId(user.membershipId)})
                    </button>
                  )}
                  {user?.email && identifier !== user.email && (
                    <button
                      type="button"
                      onClick={() => setIdentifier(user.email)}
                      className="text-xs font-semibold text-blue-700 hover:underline"
                    >
                      Use signed-in email ({user.email})
                    </button>
                  )}
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-500 disabled:opacity-60"
              >
                {submitting ? 'Verifying...' : 'Confirm Live Check-In'}
              </button>
            </form>

            {showQuickRegister && (
              <form
                onSubmit={handleQuickRegisterAndCheckIn}
                className="space-y-3 rounded-2xl border border-blue-200 bg-blue-50/70 p-4"
              >
                <div className="text-xs font-bold text-blue-900">
                  Quick Register &amp; Check In Now
                </div>
                <input
                  type="text"
                  required
                  value={quickName}
                  onChange={(e) => setQuickName(e.target.value)}
                  placeholder="Full Name *"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                />
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="tel"
                    required
                    value={quickPhone}
                    onChange={(e) => setQuickPhone(e.target.value)}
                    placeholder="Phone (e.g. 0244123456) *"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                  />
                  <input
                    type="email"
                    required
                    value={quickEmail}
                    onChange={(e) => setQuickEmail(e.target.value)}
                    placeholder="Email Address *"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <select
                    value={quickHallId}
                    onChange={(e) => setQuickHallId(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                  >
                    {halls.map((h) => (
                      <option key={h.id} value={h.hallNumber}>
                        {h.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={quickLevel}
                    onChange={(e) => setQuickLevel(Number(e.target.value) as AcademicLevel)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                  >
                    <option value={100}>Level 100</option>
                    <option value={200}>Level 200</option>
                    <option value={300}>Level 300</option>
                    <option value={400}>Level 400</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {submitting ? 'Saving & Checking In...' : 'Register & Confirm Check-In'}
                </button>
              </form>
            )}

            <div className="pt-1 text-center text-xs text-slate-500">
              {!showQuickRegister && (
                <>
                  First time scanning?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      if (user?.email && !quickEmail) setQuickEmail(user.email);
                      setShowQuickRegister(true);
                    }}
                    className="font-semibold text-blue-700 hover:underline"
                  >
                    Quick Register Here
                  </button>
                  {' · '}
                </>
              )}
              <Link to="/checkin" className="font-semibold text-slate-600 hover:underline">
                Scan Another QR
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}


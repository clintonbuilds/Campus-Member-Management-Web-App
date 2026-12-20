import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { QRCodeCanvas, QRCodeSVG } from 'qrcode.react';
import {
  ArrowRight,
  CalendarDays,
  Check,
  Clock,
  Copy,
  Download,
  Lock,
  MapPin,
  QrCode,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { subscribeToEvents } from '../../lib/dataService';
import {
  formatEventStartTimeRemaining,
  isEventCheckinStarted,
} from '../../lib/smartEngine';
import {
  buildCheckInPath,
  getPreferredQrOrigin,
  isLocalOrigin,
  savePreferredQrOrigin,
} from '../../lib/qrPayload';
import { QrCameraScanner } from '../../components/QrCameraScanner';
import { EventDoc } from '../../types/aposa';

export function QrCheckInLandingPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [events, setEvents] = useState<EventDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedEventId, setSelectedEventId] = useState('');
  const [copied, setCopied] = useState(false);
  const [shareOrigin, setShareOrigin] = useState(() => getPreferredQrOrigin());
  const qrCanvasRef = useRef<HTMLDivElement>(null);
  const copiedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) window.clearTimeout(copiedTimerRef.current);
    };
  }, []);

  const isStaff = Boolean(user && user.role !== 'member');

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeToEvents(
      (list) => {
        setEvents(list);
        const firstActive = list.find((e) => e.status === 'active');
        setSelectedEventId((prev) =>
          prev && list.some((e) => e.id === prev && e.status === 'active')
            ? prev
            : firstActive?.id || ''
        );
        setLoading(false);
      },
      () => setLoading(false)
    );
    return () => unsub();
  }, [user?.uid]);

  const activeEvents = events.filter((e) => e.status === 'active');
  const staffShareableEvents = activeEvents.filter((e) => Boolean(e.qrToken?.trim()));
  const chosenEvent =
    staffShareableEvents.find((ev) => ev.id === selectedEventId) ||
    staffShareableEvents[0] ||
    null;
  const checkInPath = chosenEvent ? buildCheckInPath(chosenEvent) : '';
  const normalizedOrigin = (shareOrigin.trim() || window.location.origin).replace(/\/+$/, '');
  const fullCheckInUrl = chosenEvent ? `${normalizedOrigin}${checkInPath}` : '';
  const localOriginWarning = isLocalOrigin(normalizedOrigin);

  const handleContinue = (e: FormEvent) => {
    e.preventDefault();
    if (!chosenEvent) return;
    navigate(checkInPath);
  };

  const handleCopy = async () => {
    if (!fullCheckInUrl) return;
    await navigator.clipboard.writeText(fullCheckInUrl);
    setCopied(true);
    if (copiedTimerRef.current) window.clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadPng = () => {
    if (!chosenEvent) return;
    const canvas = qrCanvasRef.current?.querySelector('canvas');
    if (!canvas) return;
    const pngUrl = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = pngUrl;
    link.download = `apocasa_qr_${chosenEvent.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}.png`;
    link.click();
  };

  return (
    <div className="mx-auto w-full max-w-2xl">
      <div className="rounded-3xl border border-slate-200/90 bg-white p-5 shadow-xs sm:p-8">
        <div className="flex items-start gap-3 sm:items-center">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0b1c48] to-[#1e3a8a] text-amber-300 shadow-xs">
            <QrCode className="h-5 w-5 sm:h-6 sm:w-6" />
          </div>
          <div className="min-w-0">
            <h1 className="font-display text-lg font-extrabold text-[#0b1c48] sm:text-2xl">
              Meeting QR Check-In
            </h1>
            <p className="text-xs text-slate-500 sm:text-sm">
              Scan an APOCASA event QR code with your camera, upload a QR poster image, or select an active service below.
            </p>
          </div>
        </div>

        <div className="mt-6">
          <QrCameraScanner
            events={events}
            onDetectedPath={(path) => navigate(path)}
          />
        </div>

        {loading ? (
          <div className="mt-6 space-y-3 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-5">
            <div className="skeleton-shimmer h-4 w-48 rounded" />
            <div className="skeleton-shimmer h-12 w-full rounded-xl" />
            <div className="skeleton-shimmer h-12 w-full rounded-xl" />
          </div>
        ) : activeEvents.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-6 text-center">
            <CalendarDays className="mx-auto h-8 w-8 text-slate-400" />
            <h2 className="mt-3 text-base font-bold text-slate-900">
              No Active QR Check-In Windows Right Now
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Admins can open an event&apos;s QR check-in window from the Events dashboard.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Link
                to="/events"
                className="rounded-xl bg-[#2563eb] px-4 py-2 text-xs font-bold text-white hover:bg-blue-700"
              >
                View All Events
              </Link>
              <Link
                to="/home"
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Return Home
              </Link>
            </div>
          </div>
        ) : staffShareableEvents.length === 0 ? (
          <div className="mt-6 space-y-3 rounded-2xl border border-blue-200 bg-blue-50/70 p-5">
            <div className="flex items-start gap-3">
              <QrCode className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" />
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  Active Services Ready for QR Check-In
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  Point the camera scanner above at the official QR poster displayed by your usher
                  or hall executive during service to record your attendance.
                </p>
              </div>
            </div>
            <div className="space-y-2 pt-1">
              {activeEvents.map((ev) => {
                const started = isEventCheckinStarted(ev);
                return (
                  <div
                    key={ev.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-100 bg-white px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <div className="font-bold text-slate-900">{ev.title}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3 text-slate-400" />
                          {ev.venue}
                        </span>
                        <span>•</span>
                        <span>{new Date(ev.eventDate).toLocaleString()}</span>
                      </div>
                    </div>
                    {started ? (
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                        Open Now for Scan
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                        <Clock className="h-3 w-3" />
                        {formatEventStartTimeRemaining(ev)}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <form onSubmit={handleContinue} className="mt-6 space-y-5">
            <div>
              <label className="mb-1.5 block text-xs font-semibold tracking-wide text-slate-600 uppercase">
                Fellowship Service *
              </label>
              <select
                value={chosenEvent?.id || selectedEventId}
                onChange={(e) => setSelectedEventId(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
              >
                {staffShareableEvents.map((ev) => {
                  const started = isEventCheckinStarted(ev);
                  return (
                    <option key={ev.id} value={ev.id}>
                      {ev.title} — {ev.venue} ({new Date(ev.eventDate).toLocaleDateString()}){!started ? ' [Upcoming - Check-in Not Started]' : ' [Open Now]'}
                    </option>
                  );
                })}
              </select>
            </div>

            {chosenEvent && (
              <div className="flex flex-col items-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/90 p-4 text-center sm:p-5">
                {isEventCheckinStarted(chosenEvent) ? (
                  <span className="inline-flex items-center rounded-full bg-emerald-100 px-3 py-0.5 text-[11px] font-bold text-emerald-800">
                    Active QR Check-In Code
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-0.5 text-[11px] font-bold text-amber-900">
                    <Clock className="h-3 w-3" />
                    Scheduled Event · {formatEventStartTimeRemaining(chosenEvent)}
                  </span>
                )}
                <h2 className="mt-2 break-words text-base font-extrabold text-slate-900">
                  {chosenEvent.title}
                </h2>
                <div className="mt-1 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-slate-400" />
                    {chosenEvent.venue}
                  </span>
                  <span>{new Date(chosenEvent.eventDate).toLocaleString()}</span>
                </div>

                {isEventCheckinStarted(chosenEvent) ? (
                  <>
                    <div className="my-4 w-full max-w-[230px] rounded-2xl bg-white p-3 shadow-md ring-1 ring-slate-200 dark:bg-white dark:ring-white/20">
                      <QRCodeSVG
                        value={fullCheckInUrl}
                        size={220}
                        bgColor="#ffffff"
                        fgColor="#0f172a"
                        level="M"
                        includeMargin
                        className="h-auto w-full"
                      />
                    </div>

                    <div ref={qrCanvasRef} className="sr-only" aria-hidden="true">
                      <QRCodeCanvas
                        value={fullCheckInUrl}
                        size={360}
                        bgColor="#ffffff"
                        fgColor="#0f172a"
                        level="M"
                        includeMargin
                      />
                    </div>

                    <p className="text-[11px] text-slate-500">
                      Token automatically attached by system:{' '}
                      <code className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-slate-700">
                        {chosenEvent.qrToken}
                      </code>
                    </p>

                    {isStaff && (
                      <div className="mt-3 w-full max-w-md text-left">
                        <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-500">
                          <span>QR Link Origin</span>
                          {localOriginWarning && (
                            <span className="text-amber-600">
                              Use live HTTPS URL for phone cameras
                            </span>
                          )}
                        </div>
                        <input
                          type="url"
                          value={shareOrigin}
                          onChange={(e) => {
                            const next = e.target.value;
                            setShareOrigin(next);
                            savePreferredQrOrigin(next);
                          }}
                          placeholder="https://self-service-74ee0.web.app"
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 outline-none focus:border-blue-500"
                        />
                      </div>
                    )}

                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      <button
                        type="button"
                        onClick={handleDownloadPng}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Save QR PNG
                      </button>
                      <button
                        type="button"
                        onClick={handleCopy}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        {copied ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copied ? 'Link Copied' : 'Copy Link'}
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="my-5 flex w-full max-w-[240px] aspect-square flex-col items-center justify-center rounded-2xl border-2 border-dashed border-amber-300 bg-amber-50/80 p-5 text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700 shadow-xs">
                      <Lock className="h-6 w-6" />
                    </div>
                    <span className="mt-3 text-xs font-bold text-amber-950">
                      QR Preview Locked
                    </span>
                    <span className="mt-1 text-[11px] text-amber-800 leading-tight">
                      This QR code cannot be viewed or scanned until service begins:
                    </span>
                    <span className="mt-1 text-xs font-extrabold text-amber-900">
                      {new Date(chosenEvent.eventDate).toLocaleString(undefined, {
                        weekday: 'short',
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                )}
              </div>
            )}

            {chosenEvent && !isEventCheckinStarted(chosenEvent) ? (
              <div className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-5 py-3 text-sm font-semibold text-slate-600">
                <Clock className="h-4 w-4 text-amber-600" />
                Check-In Opens on {new Date(chosenEvent.eventDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} at {new Date(chosenEvent.eventDate).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
              </div>
            ) : (
              <button
                type="submit"
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#0b1c48] via-[#1e3a8a] to-[#2563eb] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:brightness-110 active:scale-[0.99]"
              >
                Take Attendance / Check In Now
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </form>
        )}
      </div>
    </div>
  );
}


import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { QRCodeCanvas, QRCodeSVG } from 'qrcode.react';
import { Check, Clock, Copy, Download, ExternalLink, Lock, Printer, Unlock, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { toggleEventCheckinStatus } from '../lib/dataService';
import { formatEventStartTimeRemaining, isEventCheckinStarted } from '../lib/smartEngine';
import { EventDoc } from '../types/aposa';
import {
  buildCheckInPath,
  getPreferredQrOrigin,
  isLocalOrigin,
  savePreferredQrOrigin,
} from '../lib/qrPayload';

interface QrPosterModalProps {
  event: EventDoc;
  onClose: () => void;
  onStatusChange?: (eventId: string, nextStatus: 'active' | 'closed') => void;
}

export function QrPosterModal({ event, onClose, onStatusChange }: QrPosterModalProps) {
  const { user } = useAuth();
  const isStaff = Boolean(user && user.role !== 'member');
  const canManageQr =
    user?.role === 'super_admin' ||
    user?.role === 'secretary' ||
    user?.role === 'organizing_team';
  const isQrVisible = isEventCheckinStarted(event) || canManageQr;
  const [status, setStatus] = useState<'active' | 'closed'>(event.status);
  const [toggling, setToggling] = useState(false);
  const [statusError, setStatusError] = useState('');
  const [copied, setCopied] = useState(false);
  const [shareOrigin, setShareOrigin] = useState(() => getPreferredQrOrigin());
  const qrWrapperRef = useRef<HTMLDivElement>(null);
  const copiedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) window.clearTimeout(copiedTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setStatus(event.status);
  }, [event.status]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const checkInPath = buildCheckInPath(event);
  const normalizedOrigin = (shareOrigin.trim() || window.location.origin).replace(/\/+$/, '');
  const fullUrl = `${normalizedOrigin}${checkInPath}`;
  const localOriginWarning = isLocalOrigin(normalizedOrigin);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(fullUrl);
    setCopied(true);
    if (copiedTimerRef.current) window.clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadPng = () => {
    const canvas = qrWrapperRef.current?.querySelector('canvas');
    if (!canvas) return;
    const pngUrl = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = pngUrl;
    link.download = `apocasa_qr_${event.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}.png`;
    link.click();
  };

  const handleToggleQrStatus = async () => {
    if (!canManageQr || toggling) return;
    const nextStatus = status === 'active' ? 'closed' : 'active';
    setToggling(true);
    setStatusError('');
    try {
      await toggleEventCheckinStatus(event.id, nextStatus);
      setStatus(nextStatus);
      onStatusChange?.(event.id, nextStatus);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Unable to update QR code status.');
    } finally {
      setToggling(false);
    }
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto overscroll-contain bg-slate-950/75 p-3 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-in my-auto max-h-[calc(100dvh-1.5rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl bg-white p-4 shadow-2xl sm:max-w-lg sm:p-6">
        <div className="no-print flex items-start justify-between gap-2 border-b border-slate-100 pb-3 sm:pb-4">
          <div className="min-w-0">
            {status === 'closed' ? (
              <span className="inline-flex items-center rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-semibold text-rose-800 sm:text-xs">
                Closed Check-In Window
              </span>
            ) : isEventCheckinStarted(event) ? (
              <span className="inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 sm:text-xs">
                Active Check-In Window (Open Now)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 sm:text-xs">
                <Clock className="h-3 w-3" />
                Scheduled Event · {formatEventStartTimeRemaining(event)}
              </span>
            )}
            <h3 className="mt-1.5 break-words text-base font-bold text-slate-900 sm:text-lg">
              {event.title}
            </h3>
            <p className="text-[11px] text-slate-500 sm:text-xs">
              {new Date(event.eventDate).toLocaleString()} • {event.venue}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close QR poster modal"
            onClick={onClose}
            className="shrink-0 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 flex flex-col items-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 p-3.5 text-center sm:mt-5 sm:p-6">
          <div className="text-[10px] font-bold uppercase tracking-widest text-amber-600 sm:text-xs">
            APOCASA Campus Fellowship
          </div>
          <div className="mt-0.5 text-xs font-bold text-slate-900 sm:mt-1 sm:text-base">
            Scan to Check In — {event.title}
          </div>

          {isQrVisible ? (
            <>
              <div className="relative my-3 flex w-full max-w-[180px] items-center justify-center rounded-2xl bg-white p-2.5 shadow-md ring-1 ring-slate-200 dark:bg-white dark:ring-white/20 sm:my-4 sm:max-w-[230px] sm:p-3">
                <QRCodeSVG
                  value={fullUrl}
                  size={220}
                  bgColor="#ffffff"
                  fgColor="#0f172a"
                  level="M"
                  includeMargin
                  className={`h-auto w-full transition ${status === 'closed' ? 'opacity-25 grayscale' : ''}`}
                />
                {status === 'closed' && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center rounded-2xl bg-slate-950/25 p-3 text-center">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-3 py-1 text-xs font-extrabold text-white shadow-md">
                      <Lock className="h-3.5 w-3.5" />
                      QR Code Closed
                    </span>
                  </div>
                )}
              </div>

              <div ref={qrWrapperRef} className="sr-only" aria-hidden="true">
                <QRCodeCanvas
                  value={fullUrl}
                  size={360}
                  bgColor="#ffffff"
                  fgColor="#0f172a"
                  level="M"
                  includeMargin
                />
              </div>

              <div className="max-w-full text-[11px] text-slate-500 sm:text-xs">
                Event Token:{' '}
                <code className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-slate-800 break-all">
                  {event.qrToken}
                </code>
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
                This QR code cannot be previewed or scanned until service begins:
              </span>
              <span className="mt-1 text-xs font-extrabold text-amber-900">
                {new Date(event.eventDate).toLocaleString(undefined, {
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

        {statusError && (
          <div className="no-print mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {statusError}
          </div>
        )}

        <div className="no-print mt-4 space-y-2">
          {isStaff && isEventCheckinStarted(event) && (
            <div>
              <div className="mb-1 flex flex-wrap items-center justify-between gap-1 text-[11px] font-semibold text-slate-500">
                <span>QR Link Origin (for Phone Cameras)</span>
                {localOriginWarning && (
                  <span className="text-amber-600">
                    Tip: Replace localhost with your live HTTPS link for other phones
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

          {isQrVisible ? (
            <div className="flex items-center gap-2 rounded-xl bg-slate-100 p-2.5">
              <input
                type="text"
                readOnly
                value={fullUrl}
                className="min-w-0 flex-1 bg-transparent text-xs text-slate-600 outline-none"
              />
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs font-semibold text-amber-900">
              <Lock className="h-3.5 w-3.5 text-amber-600 shrink-0" />
              <span>Link locked until {new Date(event.eventDate).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>
            </div>
          )}
        </div>

        {isQrVisible ? (
          <div className="no-print mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
            <button
              type="button"
              onClick={handleDownloadPng}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <Download className="h-4 w-4 shrink-0" />
              Save PNG
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <Printer className="h-4 w-4 shrink-0" />
              Print Poster
            </button>
            <Link
              to={checkInPath}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800"
            >
              <ExternalLink className="h-4 w-4 shrink-0 text-amber-400" />
              Take Attendance
            </Link>
          </div>
        ) : (
          <div className="no-print mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3 text-center text-xs text-slate-600">
            <Clock className="inline h-3.5 w-3.5 text-amber-600 mr-1" />
            QR printing and attendee check-in unlock at the scheduled service time.
          </div>
        )}

        {canManageQr && (
          <button
            type="button"
            disabled={toggling}
            onClick={handleToggleQrStatus}
            className={`no-print mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold transition disabled:opacity-60 ${
              status === 'active'
                ? 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                : 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
            }`}
          >
            {status === 'active' ? (
              <>
                <Lock className="h-3.5 w-3.5" />
                {toggling ? 'Closing QR Code...' : 'Close QR Code for Attendance'}
              </>
            ) : (
              <>
                <Unlock className="h-3.5 w-3.5" />
                {toggling ? 'Reopening QR Code...' : 'Reopen QR Code for Attendance'}
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modalContent;
  return createPortal(modalContent, document.body);
}

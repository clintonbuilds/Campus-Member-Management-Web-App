import { Suspense, lazy, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Clock, Lock, MapPin, QrCode } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { subscribeToEvents } from '../../lib/dataService';
import { formatEventStartTimeRemaining, isEventCheckinStarted } from '../../lib/smartEngine';
import { EventDoc } from '../../types/aposa';

const QrPosterModal = lazy(() =>
  import('../../components/QrPosterModal').then((m) => ({ default: m.QrPosterModal }))
);

export function PublicEventsPage() {
  const { user, canAccessSection } = useAuth();
  const [events, setEvents] = useState<EventDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [qrEvent, setQrEvent] = useState<EventDoc | null>(null);

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeToEvents(
      (list) => {
        setEvents(list);
        setLoading(false);
      },
      () => setLoading(false)
    );
    return () => unsub();
  }, [user?.uid]);

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const upcoming = [...events]
    .filter((e) => new Date(e.eventDate).getTime() >= startOfToday.getTime())
    .sort((a, b) => new Date(a.eventDate).getTime() - new Date(b.eventDate).getTime());

  const past = events.filter((e) => new Date(e.eventDate).getTime() < startOfToday.getTime());

  const renderCard = (evt: EventDoc, badgeLabel: string) => (
    <div
      key={evt.id}
      className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
    >
      <div>
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="text-[11px] font-bold tracking-wider text-blue-600 uppercase">
              {evt.eventType.replace(/_/g, ' ')}
            </span>
            <h2 className="mt-0.5 text-lg font-bold text-slate-900">{evt.title}</h2>
          </div>
          <span
            className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              evt.status === 'active'
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-slate-100 text-slate-600'
            }`}
          >
            {evt.status === 'active' ? badgeLabel : 'Closed'}
          </span>
        </div>

        {evt.description && (
          <p className="mt-2 text-xs leading-relaxed text-slate-600">{evt.description}</p>
        )}

        <div className="mt-3 space-y-1 text-xs text-slate-500">
          <div className="flex items-center gap-1.5">
            <CalendarDays className="h-3.5 w-3.5 text-slate-400" />
            {new Date(evt.eventDate).toLocaleString()}
          </div>
          <div className="flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 text-slate-400" />
            {evt.venue}
          </div>
        </div>
      </div>

      <div className="mt-5 border-t border-slate-100 pt-4">
        {evt.status === 'active' ? (
          isEventCheckinStarted(evt) ? (
            evt.qrToken ? (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setQrEvent(evt)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
                >
                  <QrCode className="h-4 w-4 text-blue-600" />
                  Show QR Code
                </button>
                <Link
                  to={`/check-in/${evt.id}?t=${encodeURIComponent(evt.qrToken)}`}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2563eb] px-3 py-2.5 text-xs font-bold text-white transition hover:bg-blue-700"
                >
                  Check In Now
                </Link>
              </div>
            ) : (
              <Link
                to="/checkin"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#2563eb] px-3 py-2.5 text-xs font-bold text-white transition hover:bg-blue-700"
              >
                <QrCode className="h-4 w-4" />
                Scan Official QR Code to Check In
              </Link>
            )
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-amber-600" />
                  Check-in opens {new Date(evt.eventDate).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                </span>
                <span className="font-bold">{formatEventStartTimeRemaining(evt)}</span>
              </div>
              <Link
                to={`/check-in/${evt.id}`}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <Clock className="h-3.5 w-3.5 text-slate-400" />
                View Event Schedule
              </Link>
            </div>
          )
        ) : (
          <div className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-100 px-4 py-2.5 text-xs font-semibold text-slate-500">
            <Lock className="h-3.5 w-3.5" />
            Check-In Window Closed
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:flex-row sm:items-center">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wider text-blue-600 uppercase">
            <CalendarDays className="h-3.5 w-3.5" />
            Fellowship Calendar &amp; Check-In
          </div>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900">
            Upcoming &amp; Recent Campus Events
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            See upcoming services about to happen across all 8 halls and check in via QR code.
          </p>
        </div>

        {canAccessSection('events') && (
          <Link
            to="/admin/events"
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0b1c48] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-blue-900"
          >
            Manage Events (Admin)
          </Link>
        )}
      </div>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Loading fellowship events...
        </div>
      ) : (
        <>
          <div className="space-y-3">
            <h2 className="text-sm font-extrabold tracking-wider text-slate-700 uppercase">
              About to Happen ({upcoming.length})
            </h2>
            {upcoming.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                No upcoming events scheduled right now.
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {upcoming.map((evt) => renderCard(evt, 'Check-In Open'))}
              </div>
            )}
          </div>

          {past.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-extrabold tracking-wider text-slate-500 uppercase">
                Previous Services ({past.length})
              </h2>
              <div className="grid gap-4 md:grid-cols-2">
                {past.map((evt) => renderCard(evt, 'Active'))}
              </div>
            </div>
          )}
        </>
      )}

      {qrEvent && (
        <Suspense fallback={null}>
          <QrPosterModal event={qrEvent} onClose={() => setQrEvent(null)} />
        </Suspense>
      )}
    </div>
  );
}

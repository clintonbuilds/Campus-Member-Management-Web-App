import { FormEvent, Suspense, lazy, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Clock,
  Lock,
  Plus,
  QrCode,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  closeExpiredAutoCloseEvents,
  createEvent,
  deleteAllEvents,
  deleteEvent,
  fetchGeneralSettings,
  subscribeToEvents,
  toggleEventCheckinStatus,
} from '../../lib/dataService';
import {
  formatAutoCloseRemaining,
  getSmartServicePresets,
  SmartServicePreset,
} from '../../lib/smartEngine';
import { EventDoc, EventType } from '../../types/aposa';

const QrPosterModal = lazy(() =>
  import('../../components/QrPosterModal').then((m) => ({ default: m.QrPosterModal }))
);

function getLocalDateTimeInput(): string {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 16);
}

export function EventsPage() {
  const { user } = useAuth();
  const [events, setEvents] = useState<EventDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [selectedQrEvent, setSelectedQrEvent] = useState<EventDoc | null>(null);
  const [currentSemester, setCurrentSemester] = useState('2026/2027 - Semester 1');

  const [title, setTitle] = useState('');
  const [eventType, setEventType] = useState<EventType>('sunday_service');
  const [venue, setVenue] = useState('Great Hall Auditorium');
  const [eventDate, setEventDate] = useState(getLocalDateTimeInput);
  const [description, setDescription] = useState('');
  const [autoCloseOption, setAutoCloseOption] = useState<'manual' | '2' | '3' | '4' | 'midnight'>('3');
  const [submitting, setSubmitting] = useState(false);
  const [togglingEventId, setTogglingEventId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const timerRef = useRef<number | null>(null);
  const smartPresets = getSmartServicePresets();

  const applySmartPreset = (preset: SmartServicePreset) => {
    setTitle(preset.title);
    setEventType(preset.eventType);
    setVenue(preset.venue);
    setEventDate(preset.dateTimeLocal);
    setDescription(preset.description);
    setAutoCloseOption(
      preset.recommendedAutoCloseHours === 4
        ? '4'
        : preset.recommendedAutoCloseHours === 2
        ? '2'
        : '3'
    );
  };

  const notify = (text: string, type: 'success' | 'error' = 'success') => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    setFeedback({ type, text });
    timerRef.current = window.setTimeout(() => setFeedback(null), 4000);
  };

  useEffect(() => {
    setLoading(true);
    fetchGeneralSettings()
      .then((settings) => setCurrentSemester(settings.currentSemester))
      .catch(() => {});

    const unsub = subscribeToEvents(
      (evtList) => {
        setEvents(evtList);
        setLoading(false);
        if (user?.role === 'super_admin' || user?.role === 'organizing_team') {
          void closeExpiredAutoCloseEvents(evtList);
        }
      },
      () => setLoading(false)
    );

    return () => {
      unsub();
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [user?.role]);

  if (!user) return null;

  const canManageEvents =
    user.role === 'super_admin' || user.role === 'organizing_team';

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      let autoCloseAt: string | null = null;
      if (autoCloseOption !== 'manual') {
        const baseMs = Math.max(Date.now(), new Date(eventDate).getTime());
        if (autoCloseOption === 'midnight') {
          const baseDate = new Date(baseMs);
          baseDate.setHours(23, 59, 59, 0);
          autoCloseAt = baseDate.toISOString();
        } else {
          const hrs = Number(autoCloseOption);
          autoCloseAt = new Date(baseMs + hrs * 3_600_000).toISOString();
        }
      }

      const created = await createEvent({
        title,
        eventType,
        venue,
        eventDate,
        description,
        autoCloseAt,
        semester: currentSemester,
        createdByUid: user.uid,
      });
      setEvents((prev) => [created, ...prev]);
      setShowCreate(false);
      setTitle('');
      setDescription('');
      setSelectedQrEvent(created);
      notify(
        `Created "${created.title}" with QR code — now live in all members' portals for attendance.`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to create event.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (evt: EventDoc) => {
    if (togglingEventId) return;
    const nextStatus = evt.status === 'active' ? 'closed' : 'active';
    setTogglingEventId(evt.id);
    try {
      await toggleEventCheckinStatus(evt.id, nextStatus);
      setEvents((prev) =>
        prev.map((item) =>
          item.id === evt.id
            ? {
                ...item,
                status: nextStatus,
                autoCloseAt: nextStatus === 'active' ? null : item.autoCloseAt,
              }
            : item
        )
      );
      if (selectedQrEvent?.id === evt.id) {
        setSelectedQrEvent((prev) =>
          prev
            ? {
                ...prev,
                status: nextStatus,
                autoCloseAt: nextStatus === 'active' ? null : prev.autoCloseAt,
              }
            : null
        );
      }
      notify(
        nextStatus === 'active'
          ? `Reopened check-in for "${evt.title}" (Open now).`
          : `Closed check-in for "${evt.title}".`
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update check-in status.', 'error');
    } finally {
      setTogglingEventId(null);
    }
  };

  const handleDeleteEvent = async (evt: EventDoc) => {
    if (!window.confirm(`Remove "${evt.title}" from the Events tab?`)) return;
    try {
      await deleteEvent(evt.id);
      if (selectedQrEvent?.id === evt.id) setSelectedQrEvent(null);
      notify(`Removed "${evt.title}" from Events.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to delete event.', 'error');
    }
  };

  const handleClearAllEvents = async () => {
    if (!window.confirm('Remove ALL events from the Events tab?')) return;
    try {
      const count = await deleteAllEvents();
      setSelectedQrEvent(null);
      notify(`Removed ${count} event(s) from the Events tab.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to clear events.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
            Events &amp; Dynamic QR Check-In
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
            Each event gets a system-generated token &amp; QR code with instant Close / Reopen QR control.
          </p>
        </div>

        {canManageEvents && (
          <div className="flex flex-wrap items-center gap-2">
            {events.length > 0 && (
              <button
                type="button"
                onClick={handleClearAllEvents}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700 transition hover:bg-rose-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove All Events
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-xs transition hover:bg-amber-400 sm:text-sm"
            >
              <Plus className="h-4 w-4" />
              Create Event &amp; QR
            </button>
          </div>
        )}
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold ${
            feedback.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {feedback.type === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="animate-fade-in-up rounded-2xl border border-amber-200 bg-white p-4 shadow-sm sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">Create New Fellowship Event</h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 ring-1 ring-amber-200">
              <Sparkles className="h-3 w-3" />
              1-Tap Smart Schedule Presets
            </span>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {smartPresets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applySmartPreset(preset)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-amber-300 hover:bg-amber-50 hover:text-amber-900"
              >
                <Sparkles className="h-3 w-3 text-amber-600" />
                <span>{preset.label}</span>
                <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-500">
                  {preset.badge}
                </span>
              </button>
            ))}
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                Event Title *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Fellowship Prayers (9:00 PM)"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                Event Type
              </label>
              <select
                value={eventType}
                onChange={(e) => setEventType(e.target.value as EventType)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
              >
                <option value="prayer_meeting">Fellowship Prayers (Mon/Tue/Fri · 9:00 PM)</option>
                <option value="sunday_service">Denominational Service (Bi-Weekly Sun · 10:00 AM)</option>
                <option value="bible_study">Bible Study</option>
                <option value="special_program">Special Program</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                Venue *
              </label>
              <input
                type="text"
                required
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                Date &amp; Time *
              </label>
              <input
                type="datetime-local"
                required
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                Smart QR Auto-Close Timer
              </label>
              <select
                value={autoCloseOption}
                onChange={(e) =>
                  setAutoCloseOption(e.target.value as 'manual' | '2' | '3' | '4' | 'midnight')
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm"
              >
                <option value="3">Auto-Close 3 Hours After Start</option>
                <option value="2">Auto-Close 2 Hours After Start</option>
                <option value="4">Auto-Close 4 Hours After Start</option>
                <option value="midnight">Auto-Close Tonight at 11:59 PM</option>
                <option value="manual">Manual Close Only (Stay Open)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                Description (Optional)
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Theme, speaker, or instructions for hall members"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-slate-900 px-5 py-2 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {submitting ? 'Generating...' : 'Generate Event & QR Code'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Loading fellowship events...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {events.map((evt) => (
            <div
              key={evt.id}
              className="flex min-w-0 flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-slate-300 sm:p-6"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${
                      evt.status === 'active'
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {evt.status === 'active' ? (
                      <>
                        <Unlock className="h-3 w-3" /> Active QR Window
                      </>
                    ) : (
                      <>
                        <Lock className="h-3 w-3" /> Closed QR Window
                      </>
                    )}
                  </span>
                  <span className="text-xs font-semibold text-slate-500">
                    {evt.attendanceCount} Checked In
                  </span>
                </div>

                <h3 className="mt-3 text-lg font-bold text-slate-900">{evt.title}</h3>
                {evt.description && (
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{evt.description}</p>
                )}
                <div className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500">
                  <CalendarDays className="h-3.5 w-3.5 shrink-0" />
                  {new Date(evt.eventDate).toLocaleString()} • {evt.venue}
                </div>
                {evt.status === 'active' && formatAutoCloseRemaining(evt.autoCloseAt) && (
                  <div className="mt-1.5 inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200/80">
                    <Clock className="h-3 w-3 shrink-0" />
                    {formatAutoCloseRemaining(evt.autoCloseAt)}
                  </div>
                )}
                <div className="mt-2 text-xs text-slate-500">
                  QR Token:{' '}
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-700 break-all">
                    {evt.qrToken}
                  </code>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={() => setSelectedQrEvent(evt)}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
                >
                  <QrCode className="h-4 w-4 text-amber-400" />
                  View / Print QR
                </button>

                {canManageEvents && (
                  <>
                    <button
                      type="button"
                      disabled={togglingEventId === evt.id}
                      onClick={() => handleToggleStatus(evt)}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition disabled:opacity-50 ${
                        evt.status === 'active'
                          ? 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                          : 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      }`}
                    >
                      {togglingEventId === evt.id ? (
                        <>
                          <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                          {evt.status === 'active' ? 'Closing...' : 'Reopening...'}
                        </>
                      ) : evt.status === 'active' ? (
                        <>
                          <Lock className="h-3.5 w-3.5" />
                          Close QR Code
                        </>
                      ) : (
                        <>
                          <Unlock className="h-3.5 w-3.5" />
                          Reopen QR Code
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteEvent(evt)}
                      aria-label={`Delete ${evt.title}`}
                      className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-500 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}

          {events.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500 md:col-span-2">
              No events created yet. Click &ldquo;Create Event &amp; QR&rdquo; to begin.
            </div>
          )}
        </div>
      )}

      {selectedQrEvent && (
        <Suspense fallback={null}>
          <QrPosterModal
            event={selectedQrEvent}
            onClose={() => setSelectedQrEvent(null)}
            onStatusChange={(eventId, nextStatus) => {
              setEvents((prev) =>
                prev.map((item) =>
                  item.id === eventId
                    ? { ...item, status: nextStatus, autoCloseAt: nextStatus === 'active' ? null : item.autoCloseAt }
                    : item
                )
              );
              setSelectedQrEvent((prev) =>
                prev && prev.id === eventId
                  ? { ...prev, status: nextStatus, autoCloseAt: nextStatus === 'active' ? null : prev.autoCloseAt }
                  : prev
              );
            }}
          />
        </Suspense>
      )}
    </div>
  );
}


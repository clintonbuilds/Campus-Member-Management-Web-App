import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  CalendarDays,
  Check,
  Clock,
  FileText,
  Globe,
  HeartHandshake,
  Lock,
  QrCode,
  ShieldCheck,
  Sparkles,
  Unlock,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { ROLE_LABELS, useAuth } from '../../contexts/AuthContext';
import { exportExecutiveSummaryPdf } from '../../lib/exportReports';
import {
  closeExpiredAutoCloseEvents,
  confirmQrAttendanceRecord,
  fetchAllAttendanceByEventMap,
  fetchFinanceTransactions,
  fetchFirstTimers,
  fetchGeneralSettings,
  fetchHalls,
  normalizeMembershipId,
  subscribeToEventAttendance,
  subscribeToEvents,
  subscribeToMembers,
  toggleEventCheckinStatus,
} from '../../lib/dataService';
import { formatMoney } from '../../lib/firebase';
import { isExpenseTx } from '../../lib/exportFinance';
import { DEFAULT_HALLS, getHallNameByNumber } from '../../lib/seedData';
import { StatCard } from '../../components/StatCard';
import {
  analyzeAttendanceIntelligence,
  formatAutoCloseRemaining,
} from '../../lib/smartEngine';
import {
  AttendanceRecordDoc,
  EventDoc,
  FinanceTransactionDoc,
  FirstTimerDoc,
  HallDoc,
  MemberDoc,
} from '../../types/aposa';

function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatJoinedDate(isoString?: string): string {
  if (!isoString) return 'Recently';
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return 'Recently';
    const now = Date.now();
    const diffMs = now - d.getTime();
    const diffSec = Math.floor(diffMs / 1000);
    const diffMin = Math.floor(diffSec / 60);
    const diffHrs = Math.floor(diffMin / 60);
    const diffDays = Math.floor(diffHrs / 24);

    if (diffMin < 2) return 'Just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    if (diffHrs < 24) {
      const timeStr = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      return `Today · ${timeStr}`;
    }
    if (diffDays === 1) {
      const timeStr = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      return `Yesterday · ${timeStr}`;
    }
    if (diffDays < 7) {
      return `${diffDays} days ago`;
    }
    return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return 'Recently';
  }
}

export function DashboardPage() {
  const { user, canAccessSection } = useAuth();
  const [halls, setHalls] = useState<HallDoc[]>(DEFAULT_HALLS);
  const [members, setMembers] = useState<MemberDoc[]>([]);
  const [firstTimers, setFirstTimers] = useState<FirstTimerDoc[]>([]);
  const [events, setEvents] = useState<EventDoc[]>([]);
  const [attendanceByEvent, setAttendanceByEvent] = useState<
    Record<string, AttendanceRecordDoc[]>
  >({});
  const [confirmingKey, setConfirmingKey] = useState<string | null>(null);
  const [togglingEventId, setTogglingEventId] = useState<string | null>(null);
  const [transactions, setTransactions] = useState<FinanceTransactionDoc[]>([]);
  const [currency, setCurrency] = useState('GHS');
  const [loading, setLoading] = useState(true);
  const fetchedHistAttRef = useRef(false);

  const canManageQrStaff =
    user?.role === 'super_admin' ||
    user?.role === 'secretary' ||
    user?.role === 'organizing_team';

  useEffect(() => {
    if (!user) return;
    let active = true;
    fetchedHistAttRef.current = false;

    let staticDone = false;
    let eventsDone = !canAccessSection('events');
    let membersDone = !canAccessSection('members');

    const maybeFinishLoading = () => {
      if (active && staticDone && eventsDone && membersDone) {
        setLoading(false);
      }
    };

    setLoading(true);
    const tasks: Promise<unknown>[] = [
      fetchGeneralSettings().then((s) => {
        if (active && s.currency) setCurrency(s.currency);
      }),
      fetchHalls().then((h) => {
        if (active && h.length > 0) setHalls(h);
      }),
    ];

    if (canAccessSection('members')) {
      tasks.push(
        fetchFirstTimers(user.role, user.hallId).then((f) => {
          if (active) setFirstTimers(f);
        })
      );
    }
    if (canAccessSection('finance')) {
      tasks.push(
        fetchFinanceTransactions().then((t) => {
          if (active) setTransactions(t);
        })
      );
    }

    Promise.allSettled(tasks).finally(() => {
      staticDone = true;
      maybeFinishLoading();
    });

    const unsubEvents = canAccessSection('events')
      ? subscribeToEvents(
          (liveEvents) => {
            if (!active) return;
            setEvents(liveEvents);
            eventsDone = true;
            maybeFinishLoading();

            if (canManageQrStaff) {
              void closeExpiredAutoCloseEvents(liveEvents);
            }

            if (canAccessSection('attendance') && !fetchedHistAttRef.current && liveEvents.length > 0) {
              fetchedHistAttRef.current = true;
              // Active events use live listeners below; fetch recent non-active events once for trends.
              const histIds = liveEvents
                .filter((evt) => evt.status !== 'active')
                .slice(0, 6)
                .map((evt) => evt.id);
              if (histIds.length > 0) {
                fetchAllAttendanceByEventMap(histIds, user.role, user.hallId)
                  .then((attMap) => {
                    if (active) {
                      setAttendanceByEvent((prev) => ({ ...attMap, ...prev }));
                    }
                  })
                  .catch(() => {});
              }
            }
          },
          () => {
            eventsDone = true;
            maybeFinishLoading();
          }
        )
      : () => {};

    const unsubMembers = canAccessSection('members')
      ? subscribeToMembers(
          user.role,
          user.hallId,
          (liveMembers) => {
            if (!active) return;
            setMembers(liveMembers);
            membersDone = true;
            maybeFinishLoading();
          },
          (err) => {
            console.warn('Realtime dashboard members:', err);
            membersDone = true;
            maybeFinishLoading();
          }
        )
      : () => {};

    return () => {
      active = false;
      unsubEvents();
      unsubMembers();
    };
  }, [user?.uid, user?.role, user?.hallId]);

  const activeEventsKey = events
    .filter((e) => e.status === 'active')
    .map((e) => e.id)
    .sort()
    .join('|');

  useEffect(() => {
    if (!user || !canAccessSection('attendance') || !activeEventsKey) return;
    const ids = activeEventsKey.split('|').filter(Boolean);
    const unsubs = ids.map((evtId) =>
      subscribeToEventAttendance(evtId, user.role, user.hallId, (records) => {
        setAttendanceByEvent((prev) => ({ ...prev, [evtId]: records }));
      })
    );
    return () => unsubs.forEach((fn) => fn());
  }, [activeEventsKey, user?.uid, user?.role, user?.hallId]);

  const intelligence = useMemo(
    () =>
      analyzeAttendanceIntelligence({
        members,
        events,
        attendanceByEvent,
        halls,
      }),
    [members, events, attendanceByEvent, halls]
  );

  const eventTitleMap = useMemo(() => new Map(events.map((e) => [e.id, e.title])), [events]);

  const pendingAttendance = useMemo(
    () =>
      Object.values(attendanceByEvent)
        .flat()
        .filter((rec) => rec.confirmationStatus === 'pending')
        .sort((a, b) => new Date(b.checkedInAt).getTime() - new Date(a.checkedInAt).getTime()),
    [attendanceByEvent]
  );

  const activeEventsCount = useMemo(
    () => events.filter((e) => e.status === 'active').length,
    [events]
  );
  const newFirstTimers = useMemo(
    () => firstTimers.filter((f) => f.followUpStatus === 'new'),
    [firstTimers]
  );
  const { totalIncome, totalExpenses, netBalance } = useMemo(() => {
    let income = 0;
    let expenses = 0;
    for (const tx of transactions) {
      const amt = Number(tx.amount || 0);
      if (isExpenseTx(tx)) expenses += amt;
      else income += amt;
    }
    return { totalIncome: income, totalExpenses: expenses, netBalance: income - expenses };
  }, [transactions]);

  const recentMembers = useMemo(() => {
    return [...members]
      .filter((m) => m.status === 'active')
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
      .slice(0, 6);
  }, [members]);

  const newMembersPastWeekCount = useMemo(() => {
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    return members.filter((m) => {
      const time = new Date(m.createdAt || 0).getTime();
      return time >= sevenDaysAgo;
    }).length;
  }, [members]);

  if (!user) return null;

  const canManageQr =
    user.role === 'super_admin' ||
    user.role === 'secretary' ||
    user.role === 'organizing_team';

  return (
    <div className="mx-auto w-full min-w-0 max-w-full space-y-5 sm:space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#0b1c48]">
            Welcome, {user.fullName}
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Role: <strong className="text-slate-700">{ROLE_LABELS[user.role]}</strong>
            {user.role === 'hall_executive' && user.hallId
              ? ` • Restricted to ${getHallNameByNumber(user.hallId)} Residence`
              : ' • Campus Fellowship Portal'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(user.role === 'super_admin' || user.role === 'secretary') && (
            <button
              type="button"
              onClick={() => {
                const hallsBreakdown = halls.map((h) => ({
                  name: h.name,
                  count: members.filter((m) => m.hallId === h.hallNumber).length,
                }));
                const levelsBreakdown = {
                  100: members.filter((m) => m.academicLevel === 100).length,
                  200: members.filter((m) => m.academicLevel === 200).length,
                  300: members.filter((m) => m.academicLevel === 300).length,
                  400: members.filter((m) => m.academicLevel === 400).length,
                };
                const activeEvent = events.find((e) => e.status === 'active') || events[0];
                const latestTurnout = activeEvent
                  ? {
                      eventTitle: activeEvent.title,
                      presentCount: attendanceByEvent[activeEvent.id]?.length || 0,
                      turnoutPct:
                        members.length > 0
                          ? Math.round(((attendanceByEvent[activeEvent.id]?.length || 0) / members.length) * 100)
                          : 0,
                    }
                  : undefined;

                void exportExecutiveSummaryPdf({
                  fellowshipName: 'APOCASA — Campus Fellowship',
                  semester: '2026/2027 - Semester 1',
                  secretaryName: user.fullName,
                  totalMembers: members.length,
                  hallsBreakdown,
                  levelsBreakdown,
                  latestTurnout,
                  firstTimersTotal: firstTimers.length,
                  firstTimersIntegrated: firstTimers.filter((f) => f.followUpStatus === 'integrated').length,
                  finances: {
                    income: totalIncome,
                    expenses: totalExpenses,
                    netBalance,
                    currency: 'GHS',
                  },
                });
              }}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-bold text-[#1e3a8a] shadow-2xs transition hover:bg-blue-100"
              title="Generate certified Secretary Executive Report PDF"
            >
              <FileText className="h-4 w-4 text-blue-600" />
              Executive Report (PDF)
            </button>
          )}
          {canAccessSection('attendance') && (
            <Link
              to="/admin/attendance"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#0b1c48] px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#1e3a8a]"
            >
              Take Manual Attendance
            </Link>
          )}
          {canAccessSection('finance') && (
            <Link
              to="/admin/finance"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold text-[#0b1c48] dark:text-[#0b1c48] shadow-xs transition hover:bg-amber-300"
            >
              Open Finance Ledger
            </Link>
          )}
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        {canAccessSection('members') && (
          <StatCard
            label={
              user.role === 'hall_executive'
                ? `${getHallNameByNumber(user.hallId)} Members`
                : 'Active Members'
            }
            value={members.length}
            sublabel={
              newMembersPastWeekCount > 0
                ? `+${newMembersPastWeekCount} new this week`
                : 'Levels 100 – 400'
            }
            icon={<Users className="h-5 w-5" />}
            accent={newMembersPastWeekCount > 0 ? 'emerald' : 'blue'}
            loading={loading}
          />
        )}

        {canAccessSection('members') && (
          <StatCard
            label={
              user.role === 'hall_executive'
                ? `${getHallNameByNumber(user.hallId)} New First-Timers`
                : 'New First-Timers'
            }
            value={newFirstTimers.length}
            sublabel={`${firstTimers.length} total routed slips`}
            icon={<HeartHandshake className="h-5 w-5" />}
            accent="gold"
            loading={loading}
          />
        )}

        {canAccessSection('events') && (
          <StatCard
            label="Active QR Events"
            value={activeEventsCount}
            sublabel={`${events.length} total recorded events`}
            icon={<QrCode className="h-5 w-5" />}
            accent="emerald"
            loading={loading}
          />
        )}

        {canAccessSection('finance') && (
          <StatCard
            label="Net Finance Balance"
            value={formatMoney(netBalance, currency)}
            sublabel={`Income: ${formatMoney(totalIncome, currency)} • Expenses: ${formatMoney(totalExpenses, currency)}`}
            icon={<Wallet className="h-5 w-5" />}
            accent={netBalance >= 0 ? 'navy' : 'rose'}
            loading={loading}
          />
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-2">
        {/* Smart Fellowship Briefing */}
        {(canAccessSection('attendance') || canAccessSection('events')) &&
          !loading &&
          (intelligence.insights.length > 0 || intelligence.hallLeaderboard.length > 0) && (
            <div className="min-w-0 w-full max-w-full rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/70 via-white to-amber-50/40 p-4 shadow-xs dark:border-indigo-500/30 dark:from-indigo-950/50 dark:via-slate-900 dark:to-amber-950/25 sm:p-6 lg:col-span-2">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base font-extrabold text-slate-900">
                      Smart Fellowship Briefing
                    </h2>
                    <p className="text-xs text-slate-600 break-words">
                      {intelligence.latestEvent ? (
                        <>
                          Latest service: <strong>{intelligence.latestEvent.title}</strong> ·{' '}
                          <strong>{intelligence.latestTurnoutPct}%</strong> turnout
                          {intelligence.turnoutDeltaPct !== null && (
                            <span
                              className={`ml-1 font-bold ${
                                intelligence.turnoutDeltaPct >= 0
                                  ? 'text-emerald-700'
                                  : 'text-rose-600'
                              }`}
                            >
                              ({intelligence.turnoutDeltaPct >= 0 ? '+' : ''}
                              {intelligence.turnoutDeltaPct}% vs previous)
                            </span>
                          )}
                        </>
                      ) : (
                        'Automated turnout radar, absentee alerts & hall insights.'
                      )}
                    </p>
                  </div>
                </div>

                {canAccessSection('events') && (
                  <Link
                    to="/admin/events"
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    <QrCode className="h-3.5 w-3.5 text-amber-400" />
                    Smart Event QR
                  </Link>
                )}
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {intelligence.insights.slice(0, 3).map((insight) => (
                  <div
                    key={insight.id}
                    className={`min-w-0 w-full flex flex-col justify-between rounded-xl border p-3.5 ${
                      insight.tone === 'warning'
                        ? 'border-amber-200 bg-amber-50/70'
                        : insight.tone === 'success'
                        ? 'border-emerald-200 bg-emerald-50/70'
                        : 'border-indigo-200 bg-white'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-extrabold text-slate-900">{insight.title}</div>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        {insight.detail}
                      </p>
                    </div>
                    {insight.actionLabel && insight.actionTo && (
                      <Link
                        to={insight.actionTo}
                        className="mt-2.5 inline-flex items-center gap-1 text-xs font-bold text-indigo-700 hover:underline"
                      >
                        {insight.actionLabel} <ArrowRight className="h-3 w-3" />
                      </Link>
                    )}
                  </div>
                ))}
              </div>

              {intelligence.hallLeaderboard.length > 0 && (
                <div className="mt-4 min-w-0 rounded-xl border border-slate-200/80 bg-white/90 p-3.5">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold text-slate-700 uppercase">
                    <span className="flex min-w-0 items-center gap-1.5 break-words">
                      <Award className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                      <span className="break-words">
                        Top Halls — {intelligence.latestEvent?.title || 'Latest Meeting'}
                      </span>
                    </span>
                    <Link
                      to="/admin/attendance"
                      className="shrink-0 font-bold text-indigo-700 normal-case hover:underline"
                    >
                      Full Radar →
                    </Link>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {intelligence.hallLeaderboard.slice(0, 3).map((h, i) => (
                      <div key={h.hallId} className="min-w-0 rounded-lg bg-slate-50 px-3 py-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="min-w-0 flex-1 truncate font-bold text-slate-800">
                            #{i + 1} {h.hallName}
                          </span>
                          <span className="shrink-0 font-extrabold text-slate-900">
                            {h.turnoutPct}%
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                          <div
                            className="h-full rounded-full bg-emerald-500"
                            style={{ width: `${Math.max(5, h.turnoutPct)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

        {/* Live QR Attendance Confirmations */}
        {canAccessSection('attendance') && pendingAttendance.length > 0 && (
          <div className="min-w-0 w-full rounded-2xl border-2 border-amber-300 bg-amber-50/60 p-4 shadow-xs sm:p-6 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                <ShieldCheck className="h-5 w-5 shrink-0 text-amber-600" />
                <h2 className="text-base font-extrabold text-slate-900">
                  Pending QR Attendance Confirmations ({pendingAttendance.length})
                </h2>
              </div>
              <Link
                to="/admin/attendance"
                className="inline-flex items-center gap-1 text-xs font-bold text-amber-800 hover:underline"
              >
                Manage in Attendance <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="mt-4 divide-y divide-amber-200/70 rounded-xl border border-amber-200 bg-white">
              {pendingAttendance.slice(0, 6).map((rec) => {
                const rowKey = `${rec.eventId}-${rec.memberId}`;
                return (
                  <div
                    key={rowKey}
                    className="flex flex-col justify-between gap-2 px-3.5 py-3 sm:flex-row sm:items-center sm:px-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="break-words text-sm font-bold text-slate-900">{rec.memberName}</div>
                      <div className="break-words text-xs text-slate-500">
                        {eventTitleMap.get(rec.eventId) || 'Fellowship Meeting'} •{' '}
                        {getHallNameByNumber(rec.hallId)} · L{rec.academicLevel} •{' '}
                        {new Date(rec.checkedInAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={confirmingKey === rowKey}
                      onClick={async () => {
                        setConfirmingKey(rowKey);
                        try {
                          await confirmQrAttendanceRecord(rec.eventId, rec.memberId, user.uid);
                        } finally {
                          setConfirmingKey(null);
                        }
                      }}
                      className="inline-flex shrink-0 items-center justify-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-60"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {confirmingKey === rowKey ? 'Confirming...' : 'Confirm Attendance'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Recently Joined Members (Live Real-Time Feed) */}
        {canAccessSection('members') && (
          <div className="min-w-0 w-full max-w-full rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 shadow-2xs">
                  <UserPlus className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-slate-900">
                      Recently Joined Members
                    </h2>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 border border-emerald-200/70 shadow-2xs">
                      <span className="relative flex h-2 w-2">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                      </span>
                      Live Realtime Feed
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {newMembersPastWeekCount > 0 ? (
                      <span>
                        <strong className="text-slate-800 font-semibold">{newMembersPastWeekCount}</strong> new {newMembersPastWeekCount === 1 ? 'member' : 'members'} joined this week · Immediate updates on registration
                      </span>
                    ) : (
                      'Instant real-time stream of self-registered and newly created fellowship members'
                    )}
                  </p>
                </div>
              </div>

              <Link
                to="/admin/members?sort=newest"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 hover:text-blue-600 transition shadow-2xs"
              >
                <span>View Full Directory ({members.length})</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="mt-4 divide-y divide-slate-100">
              {recentMembers.map((m) => (
                <div
                  key={m.id}
                  className="group flex flex-col justify-between gap-3 rounded-xl px-2 py-3 transition hover:bg-slate-50/70 sm:flex-row sm:items-center sm:px-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-700 text-xs font-black text-white shadow-2xs group-hover:scale-105 transition">
                      {getInitials(m.fullName)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="min-w-0 break-words font-bold text-sm text-slate-900 group-hover:text-blue-700 transition">
                          {m.fullName}
                        </span>
                        {m.membershipId && (
                          <span className="font-mono text-[10px] font-semibold bg-slate-100 px-1.5 py-0.5 rounded text-slate-700 border border-slate-200 break-all">
                            {normalizeMembershipId(m.membershipId)}
                          </span>
                        )}
                        {m.joinedVia === 'self_register' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700 border border-blue-200/60">
                            <Globe className="h-2.5 w-2.5" />
                            Self-Registered
                          </span>
                        ) : m.joinedVia === 'first_timer_conversion' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200/60">
                            <Sparkles className="h-2.5 w-2.5" />
                            First-Timer Conversion
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 border border-slate-200">
                            Admin Added
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                        <span className="font-medium text-slate-700 break-words">
                          {m.hallName || getHallNameByNumber(m.hallId)}
                        </span>
                        <span>•</span>
                        <span>Level {m.academicLevel}</span>
                        {m.phone && (
                          <>
                            <span>•</span>
                            <span className="font-mono break-all">{m.phone}</span>
                          </>
                        )}
                        {m.email && (
                          <>
                            <span>•</span>
                            <span className="min-w-0 break-all">{m.email}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap shrink-0 items-center justify-between gap-2 text-xs sm:justify-end">
                    <span className="text-slate-400 text-[11px] font-medium break-words">
                      {formatJoinedDate(m.createdAt)}
                    </span>
                    <Link
                      to={`/admin/members?search=${encodeURIComponent(m.fullName)}`}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition shadow-2xs"
                    >
                      View Profile
                    </Link>
                  </div>
                </div>
              ))}

              {!loading && recentMembers.length === 0 && (
                <div className="py-8 text-center text-xs text-slate-500">
                  <Users className="mx-auto h-8 w-8 text-slate-300 mb-2" />
                  <p className="font-semibold text-slate-700">No members registered yet</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Newly joined or self-registered members will appear here immediately in real time.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Hall Executive / Organizing / Super Admin First-Timer Inbox */}
        {canAccessSection('members') && (
          <div className="min-w-0 w-full rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="min-w-0 text-base font-bold text-slate-900">
                {user.role === 'hall_executive'
                  ? `${getHallNameByNumber(user.hallId)} First-Timer Follow-Up Queue`
                  : 'Recent First-Timer Slips'}
              </h2>
              <Link
                to="/admin/members?tab=first-timers"
                className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-amber-700 hover:underline"
              >
                Manage All <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="mt-4 divide-y divide-slate-100">
              {firstTimers.slice(0, 5).map((ft) => (
                <div
                  key={ft.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-slate-900">{ft.fullName}</div>
                    <div className="text-xs text-slate-500">
                      {ft.hallName} • Level {ft.academicLevel} • {ft.phone}
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                      ft.followUpStatus === 'new'
                        ? 'bg-amber-100 text-amber-800'
                        : ft.followUpStatus === 'contacted'
                        ? 'bg-sky-100 text-sky-800'
                        : 'bg-emerald-100 text-emerald-800'
                    }`}
                  >
                    {ft.followUpStatus}
                  </span>
                </div>
              ))}
              {!loading && firstTimers.length === 0 && (
                <div className="py-8 text-center text-sm text-slate-500">
                  No first-timer slips assigned yet.
                </div>
              )}
            </div>
          </div>
        )}

        {/* Recent Events */}
        {canAccessSection('events') && (
          <div className="min-w-0 w-full rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex min-w-0 items-center gap-2 text-base font-bold text-slate-900">
                <CalendarDays className="h-4 w-4 shrink-0 text-slate-500" />
                Recent Fellowship Events
              </h2>
              <Link
                to="/admin/events"
                className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-amber-700 hover:underline"
              >
                All Events <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="mt-4 divide-y divide-slate-100">
              {events.slice(0, 5).map((evt) => (
                <div
                  key={evt.id}
                  className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-slate-900">{evt.title}</div>
                    <div className="text-xs text-slate-500">
                      {new Date(evt.eventDate).toLocaleDateString()} • {evt.venue} •{' '}
                      {evt.attendanceCount} checked in
                    </div>
                    {evt.status === 'active' && formatAutoCloseRemaining(evt.autoCloseAt) && (
                      <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700">
                        <Clock className="h-3 w-3" />
                        {formatAutoCloseRemaining(evt.autoCloseAt)}
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        evt.status === 'active'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {evt.status === 'active' ? 'Active QR' : 'Closed'}
                    </span>
                    {canManageQr && (
                      <button
                        type="button"
                        disabled={togglingEventId === evt.id}
                        onClick={async () => {
                          const nextStatus = evt.status === 'active' ? 'closed' : 'active';
                          setTogglingEventId(evt.id);
                          try {
                            await toggleEventCheckinStatus(evt.id, nextStatus);
                            setEvents((prev) =>
                              prev.map((item) =>
                                item.id === evt.id
                                  ? { ...item, status: nextStatus, autoCloseAt: nextStatus === 'active' ? null : item.autoCloseAt }
                                  : item
                              )
                            );
                          } finally {
                            setTogglingEventId(null);
                          }
                        }}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition disabled:opacity-60 ${
                          evt.status === 'active'
                            ? 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                            : 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        }`}
                      >
                        {evt.status === 'active' ? (
                          <>
                            <Lock className="h-3 w-3" />
                            Close QR
                          </>
                        ) : (
                          <>
                            <Unlock className="h-3 w-3" />
                            Reopen QR
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {!loading && events.length === 0 && (
                <div className="py-8 text-center text-sm text-slate-500">No events yet.</div>
              )}
            </div>
          </div>
        )}

        {/* Financial Secretary Snapshot */}
        {canAccessSection('finance') && (
          <div className="min-w-0 w-full overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">Latest Ledger Entries</h2>
              <Link
                to="/admin/finance"
                className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-amber-700 hover:underline"
              >
                Full Ledger &amp; Charts <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
            <div className="mt-4 w-full min-w-0 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-100 text-xs uppercase text-slate-500">
                    <th className="py-2 pr-4">Date</th>
                    <th className="py-2 pr-4">Category</th>
                    <th className="py-2 pr-4">Method</th>
                    <th className="py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {transactions.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-xs text-slate-500">
                        {loading ? 'Loading ledger entries...' : 'No ledger entries recorded yet.'}
                      </td>
                    </tr>
                  ) : (
                    transactions.slice(0, 5).map((tx) => (
                      <tr key={tx.id}>
                        <td className="py-2.5 pr-4 text-slate-600">
                          {new Date(tx.transactionDate).toLocaleDateString()}
                        </td>
                        <td className="py-2.5 pr-4 font-semibold text-slate-900">{tx.category}</td>
                        <td className="py-2.5 pr-4 text-slate-600">{tx.paymentMethod}</td>
                        <td className="py-2.5 text-right font-bold text-slate-900">
                          {formatMoney(tx.amount, tx.currency)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

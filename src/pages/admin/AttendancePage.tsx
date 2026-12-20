import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Award,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  CloudOff,
  Download,
  Lock,
  MessageSquare,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingDown,
  TrendingUp,
  Unlock,
  UserCheck,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { exportAttendanceToExcel } from '../../lib/exportReports';
import {
  closeExpiredAutoCloseEvents,
  confirmAllPendingAttendance,
  confirmQrAttendanceRecord,
  fetchAllAttendanceByEventMap,
  fetchEventAttendance,
  fetchHalls,
  getOfflineAttendanceQueue,
  loadOfflineAttendanceBundle,
  normalizeMembershipId,
  rejectQrAttendanceRecord,
  saveOfflineAttendanceBundle,
  subscribeToEventAttendance,
  subscribeToEvents,
  subscribeToMembers,
  syncOfflineAttendanceQueue,
  toggleEventCheckinStatus,
  toggleManualAttendance,
} from '../../lib/dataService';
import { DEFAULT_HALLS, getHallNameByNumber, isFemaleHall } from '../../lib/seedData';
import {
  analyzeAttendanceIntelligence,
  formatAutoCloseRemaining,
  formatEventStartTimeRemaining,
  isEventCheckinStarted,
} from '../../lib/smartEngine';
import {
  AcademicLevel,
  AttendanceRecordDoc,
  EventDoc,
  HallDoc,
  MemberDoc,
} from '../../types/aposa';
import { ToastBanner } from '../../components/ToastBanner';
import { WindowedListFooter } from '../../components/WindowedListFooter';
import { VirtualScrollList } from '../../components/VirtualScrollList';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useWindowedItems } from '../../hooks/useWindowedItems';
import { StatCard } from '../../components/StatCard';

type AttendanceTab = 'roster' | 'confirmations' | 'insights' | 'history';
type PeriodFilter = 'today' | 'this_week' | 'last_week' | 'all' | 'custom';

interface AttendanceWithEvent extends AttendanceRecordDoc {
  eventTitle: string;
  eventDate: string;
}

function getStartOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
}

function getStartOfWeekMonday(d: Date): Date {
  const start = getStartOfDay(d);
  const day = start.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  start.setDate(start.getDate() + diffToMonday);
  return start;
}

function toLocalDateInputValue(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatShortRange(start: Date, endInclusive: Date): string {
  const fmt = (dt: Date) =>
    dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return `${fmt(start)} – ${fmt(endInclusive)}`;
}

function formatAttendanceTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Just now';

  const now = new Date();
  const startToday = getStartOfDay(now).getTime();
  const startYesterday = startToday - 86_400_000;
  const startRecordDay = getStartOfDay(date).getTime();
  const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  if (startRecordDay === startToday) return `Today · ${timeStr}`;
  if (startRecordDay === startYesterday) return `Yesterday · ${timeStr}`;

  const dateStr = date.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  return `${dateStr} · ${timeStr}`;
}

function getMethodLabel(method: AttendanceRecordDoc['method']): string {
  if (method === 'qr_scan') return 'QR Scan';
  if (method === 'offline_sync') return 'Offline Sync';
  return 'Manual';
}

function getInitials(name: string): string {
  if (!name) return '??';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function AttendancePage() {
  const { user, canAccessSection } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  // Core Data
  const [halls, setHalls] = useState<HallDoc[]>(DEFAULT_HALLS);
  const [events, setEvents] = useState<EventDoc[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const [members, setMembers] = useState<MemberDoc[]>([]);
  const [attendanceByEvent, setAttendanceByEvent] = useState<
    Record<string, AttendanceRecordDoc[]>
  >({});
  const [loading, setLoading] = useState(true);

  // Tab & Filter States
  const [activeTab, setActiveTab] = useState<AttendanceTab>('roster');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('today');
  const [customDate, setCustomDate] = useState<string>(() => toLocalDateInputValue(new Date()));
  const [scopeSelectedEventOnly, setScopeSelectedEventOnly] = useState(false);

  const [search, setSearch] = useState('');
  const [hallFilter, setHallFilter] = useState<number | 'all'>('all');
  const [levelFilter, setLevelFilter] = useState<AcademicLevel | 'all'>('all');

  // Network & Sync State
  const [browserOnline, setBrowserOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [simulateOffline, setSimulateOffline] = useState(false);
  const [pendingQueueCount, setPendingQueueCount] = useState(0);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  // Action & Modal States
  const [confirmBusyKey, setConfirmBusyKey] = useState<string | null>(null);
  const [confirmAllBusy, setConfirmAllBusy] = useState(false);
  const [togglingQrStatus, setTogglingQrStatus] = useState(false);
  const [clearingRecords, setClearingRecords] = useState(false);
  const [showAllAbsentees, setShowAllAbsentees] = useState(false);
  const [showManualCheckInModal, setShowManualCheckInModal] = useState(false);
  const [manualSearchQuery, setManualSearchQuery] = useState('');
  const [checkingInMemberId, setCheckingInMemberId] = useState<string | null>(null);

  // Notifications & Feedback
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);
  const timerRef = useRef<number | null>(null);
  const syncTimerRef = useRef<number | null>(null);
  const fetchedHistAttRef = useRef(false);
  const [queueVersion, setQueueVersion] = useState(0);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    };
  }, []);

  const notify = (text: string, type: 'success' | 'warning' | 'error' = 'success') => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    setFeedback({ type, text });
    timerRef.current = window.setTimeout(
      () => setFeedback(null),
      type === 'warning' || type === 'error' ? 7000 : 4500
    );
  };

  const effectiveOffline = !browserOnline || simulateOffline;
  const isHallExec = user?.role === 'hall_executive' && Boolean(user.hallId);
  const canCreateEvents =
    user?.role === 'super_admin' || user?.role === 'organizing_team';

  // Sync tab with URL search parameter
  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (
      tabParam === 'roster' ||
      tabParam === 'confirmations' ||
      tabParam === 'insights' ||
      tabParam === 'history'
    ) {
      setActiveTab(tabParam);
    }
  }, [searchParams]);

  const switchTab = (tab: AttendanceTab) => {
    setActiveTab(tab);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', tab);
      return next;
    });
  };

  const refreshQueueBadge = () => {
    setPendingQueueCount(getOfflineAttendanceQueue().length);
    setQueueVersion((v) => v + 1);
  };

  const handleSyncNow = async () => {
    if (effectiveOffline) return;
    setSyncing(true);
    try {
      const res = await syncOfflineAttendanceQueue();
      refreshQueueBadge();
      if (res.syncedCount > 0) {
        notify(`✓ Successfully synced ${res.syncedCount} queued offline check-in(s).`, 'success');
        if (selectedEventId && user) {
          const freshAtt = await fetchEventAttendance(selectedEventId, user.role, user.hallId);
          setAttendanceByEvent((prev) => ({ ...prev, [selectedEventId]: freshAtt }));
        }
      } else {
        notify('Offline queue is already in sync with the cloud database.', 'success');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to sync offline queue.', 'error');
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    const onOnline = () => {
      setBrowserOnline(true);
      if (!simulateOffline) {
        void handleSyncNow();
      }
    };
    const onOffline = () => setBrowserOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('apocasa:offline-queue-changed', refreshQueueBadge);
    window.addEventListener('storage', refreshQueueBadge);
    refreshQueueBadge();
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('apocasa:offline-queue-changed', refreshQueueBadge);
      window.removeEventListener('storage', refreshQueueBadge);
    };
  }, [simulateOffline, selectedEventId, user]);

  // Initial load (offline fallback bundle + reference halls; live streams supply events & members online)
  useEffect(() => {
    if (!user) return;
    let active = true;

    async function loadInitial() {
      if (!user) return;
      if (user.role === 'hall_executive' && user.hallId) {
        setHallFilter(user.hallId);
      }
      if (!navigator.onLine) {
        const cached = loadOfflineAttendanceBundle();
        if (cached && active) {
          setEvents(cached.events);
          setMembers(cached.members);
          setCachedAt(cached.cachedAt);
          setAttendanceByEvent(cached.attendanceByEvent || {});
          setSelectedEventId((prev) => prev || cached.events[0]?.id || '');
        }
        if (active) setLoading(false);
        return;
      }

      try {
        const hList = await fetchHalls();
        if (active && hList.length > 0) {
          setHalls(hList);
        }
      } catch {
        const cached = loadOfflineAttendanceBundle();
        if (cached && active) {
          setEvents(cached.events);
          setMembers(cached.members);
          setCachedAt(cached.cachedAt);
          setAttendanceByEvent(cached.attendanceByEvent || {});
          setSelectedEventId((prev) => prev || cached.events[0]?.id || '');
          setLoading(false);
        }
      }
    }

    void loadInitial();
    return () => {
      active = false;
    };
  }, [user]);

  // Real-time Firestore listeners for events and members
  useEffect(() => {
    if (!user || effectiveOffline) return;
    let active = true;
    fetchedHistAttRef.current = false;
    let eventsReady = false;
    let membersReady = false;

    const maybeStopLoading = () => {
      if (active && eventsReady && membersReady) {
        setLoading(false);
      }
    };

    const unsubEvents = subscribeToEvents(
      (liveEvents) => {
        if (!active) return;
        setEvents(liveEvents);
        eventsReady = true;
        maybeStopLoading();

        setSelectedEventId((prev) => {
          if (prev && liveEvents.some((e) => e.id === prev)) return prev;
          const liveNow = liveEvents.find((e) => e.status === 'active' && isEventCheckinStarted(e));
          if (liveNow) return liveNow.id;
          const anyActive = liveEvents.find((e) => e.status === 'active');
          if (anyActive) return anyActive.id;
          return liveEvents[0]?.id || '';
        });

        if (canCreateEvents) {
          void closeExpiredAutoCloseEvents(liveEvents);
        }

        if (!fetchedHistAttRef.current && liveEvents.length > 0) {
          fetchedHistAttRef.current = true;
          const histIds = liveEvents
            .filter((e) => e.status !== 'active')
            .map((e) => e.id);
          if (histIds.length > 0) {
            fetchAllAttendanceByEventMap(histIds, user.role, user.hallId)
              .then((attMap) => {
                if (!active) return;
                setAttendanceByEvent((prev) => ({ ...attMap, ...prev }));
              })
              .catch(() => {});
          }
        }
      },
      () => {
        eventsReady = true;
        maybeStopLoading();
      }
    );

    const unsubMembers = subscribeToMembers(
      user.role,
      user.hallId,
      (liveMembers) => {
        if (!active) return;
        setMembers(liveMembers);
        membersReady = true;
        maybeStopLoading();
      },
      () => {
        membersReady = true;
        maybeStopLoading();
      }
    );

    return () => {
      active = false;
      unsubEvents();
      unsubMembers();
    };
  }, [user, effectiveOffline]);

  // Real-time Firestore listeners for active events & selected event
  const watchedEventIdsKey = useMemo(() => {
    const ids = new Set<string>();
    events.filter((e) => e.status === 'active').forEach((e) => ids.add(e.id));
    if (selectedEventId) ids.add(selectedEventId);
    return Array.from(ids).sort().join('|');
  }, [events, selectedEventId]);

  useEffect(() => {
    if (!user || effectiveOffline || !watchedEventIdsKey) return;
    const watchedIds = watchedEventIdsKey.split('|').filter(Boolean);
    const unsubs = watchedIds.map((evtId) =>
      subscribeToEventAttendance(evtId, user.role, user.hallId, (records) => {
        setAttendanceByEvent((prev) => ({ ...prev, [evtId]: records }));
        setCachedAt(new Date().toISOString());
      })
    );

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [watchedEventIdsKey, user, effectiveOffline]);

  // Persist offline attendance cache bundle outside render/state updaters (debounced)
  useEffect(() => {
    if (!user || effectiveOffline || loading || events.length === 0) return;
    const saveTimer = window.setTimeout(() => {
      const nowIso = new Date().toISOString();
      saveOfflineAttendanceBundle({
        cachedAt: nowIso,
        events,
        members,
        attendanceByEvent,
      });
    }, 700);
    return () => window.clearTimeout(saveTimer);
  }, [user, effectiveOffline, loading, events, members, attendanceByEvent]);

  // Date boundaries
  const dateWindows = useMemo(() => {
    const now = new Date();
    const startToday = getStartOfDay(now);
    const endToday = new Date(startToday.getTime() + 86_400_000);
    const startThisWeek = getStartOfWeekMonday(now);
    const endThisWeek = new Date(startThisWeek.getTime() + 7 * 86_400_000);
    const startLastWeek = new Date(startThisWeek.getTime() - 7 * 86_400_000);
    const endLastWeek = startThisWeek;
    const lastWeekSunday = new Date(endLastWeek.getTime() - 86_400_000);

    return {
      now,
      startTodayMs: startToday.getTime(),
      endTodayMs: endToday.getTime(),
      startThisWeekMs: startThisWeek.getTime(),
      endThisWeekMs: endThisWeek.getTime(),
      startLastWeekMs: startLastWeek.getTime(),
      endLastWeekMs: endLastWeek.getTime(),
      todayLabel: now.toLocaleDateString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      }),
      lastWeekRangeLabel: formatShortRange(startLastWeek, lastWeekSunday),
    };
  }, []);

  // Flattened cross-event records
  const allAttendanceRecords = useMemo<AttendanceWithEvent[]>(() => {
    const eventLookup = new Map(events.map((e) => [e.id, e]));
    const rows: AttendanceWithEvent[] = [];

    for (const [evtId, list] of Object.entries(attendanceByEvent)) {
      const evt = eventLookup.get(evtId);
      for (const rec of list) {
        rows.push({
          ...rec,
          eventTitle: evt?.title || 'APOCASA Service',
          eventDate: evt?.eventDate || rec.checkedInAt,
        });
      }
    }

    return rows.sort(
      (a, b) => new Date(b.checkedInAt).getTime() - new Date(a.checkedInAt).getTime()
    );
  }, [attendanceByEvent, events]);

  // Filter predicate
  const matchesMemberFilters = (rec: {
    memberName: string;
    memberPhone: string;
    hallId: number;
    academicLevel: AcademicLevel;
    membershipId?: string;
  }) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      rec.memberName.toLowerCase().includes(q) ||
      rec.memberPhone.includes(q) ||
      (rec.membershipId && rec.membershipId.toLowerCase().includes(q));
    const matchesHall = hallFilter === 'all' || rec.hallId === hallFilter;
    const matchesLevel = levelFilter === 'all' || rec.academicLevel === levelFilter;
    return matchesSearch && matchesHall && matchesLevel;
  };

  const scopedBaseRecords = useMemo(() => {
    return allAttendanceRecords.filter((rec) => {
      if (scopeSelectedEventOnly && selectedEventId && rec.eventId !== selectedEventId) {
        return false;
      }
      return matchesMemberFilters(rec);
    });
  }, [allAttendanceRecords, scopeSelectedEventOnly, selectedEventId, search, hallFilter, levelFilter]);

  const periodStats = useMemo(() => {
    let todayCount = 0;
    let todayQr = 0;
    let todayManual = 0;
    let thisWeekCount = 0;
    let lastWeekCount = 0;

    for (const rec of scopedBaseRecords) {
      const ts = new Date(rec.checkedInAt).getTime();
      if (Number.isNaN(ts)) continue;
      if (ts >= dateWindows.startTodayMs && ts < dateWindows.endTodayMs) {
        todayCount += 1;
        if (rec.method === 'qr_scan') todayQr += 1;
        else todayManual += 1;
      }
      if (ts >= dateWindows.startThisWeekMs && ts < dateWindows.endThisWeekMs) {
        thisWeekCount += 1;
      } else if (ts >= dateWindows.startLastWeekMs && ts < dateWindows.endLastWeekMs) {
        lastWeekCount += 1;
      }
    }

    return {
      todayCount,
      todayQr,
      todayManual,
      thisWeekCount,
      lastWeekCount,
      allCount: scopedBaseRecords.length,
      weekDelta: thisWeekCount - lastWeekCount,
    };
  }, [scopedBaseRecords, dateWindows]);

  const intelligence = useMemo(
    () =>
      analyzeAttendanceIntelligence({
        members,
        events,
        attendanceByEvent,
        halls,
        focusEventId: selectedEventId,
      }),
    [members, events, attendanceByEvent, halls, selectedEventId]
  );

  const periodRecords = useMemo(() => {
    return scopedBaseRecords.filter((rec) => {
      if (periodFilter === 'all') return true;
      const d = new Date(rec.checkedInAt);
      const ts = d.getTime();
      if (Number.isNaN(ts)) return false;

      if (periodFilter === 'today') {
        return ts >= dateWindows.startTodayMs && ts < dateWindows.endTodayMs;
      }
      if (periodFilter === 'this_week') {
        return ts >= dateWindows.startThisWeekMs && ts < dateWindows.endThisWeekMs;
      }
      if (periodFilter === 'last_week') {
        return ts >= dateWindows.startLastWeekMs && ts < dateWindows.endLastWeekMs;
      }
      if (periodFilter === 'custom' && customDate) {
        return toLocalDateInputValue(d) === customDate;
      }
      return true;
    });
  }, [scopedBaseRecords, periodFilter, customDate, dateWindows]);

  const debouncedSearch = useDebouncedValue(search, 180);
  const debouncedManualSearch = useDebouncedValue(manualSearchQuery, 180);

  const memberByIdMap = useMemo(() => {
    const map = new Map<string, MemberDoc>();
    for (const m of members) {
      map.set(m.id, m);
    }
    return map;
  }, [members]);

  const selectedEvent = useMemo(
    () => events.find((e) => e.id === selectedEventId) || null,
    [events, selectedEventId]
  );
  const isStarted = selectedEvent ? isEventCheckinStarted(selectedEvent) : false;
  const autoCloseRemaining =
    selectedEvent?.status === 'active'
      ? formatAutoCloseRemaining(selectedEvent.autoCloseAt)
      : null;
  const selectedAttendance = useMemo(
    () => (selectedEventId ? attendanceByEvent[selectedEventId] || [] : []),
    [attendanceByEvent, selectedEventId]
  );
  const attendanceMap = useMemo(
    () => new Map(selectedAttendance.map((a) => [a.memberId, a])),
    [selectedAttendance]
  );

  const queuedIds = useMemo(
    () =>
      new Set(
        getOfflineAttendanceQueue()
          .filter((q) => q.eventId === selectedEventId)
          .map((q) => q.memberId)
      ),
    [selectedEventId, queueVersion]
  );

  // Clear invalid pre-event test records
  const handleClearInvalidRecords = async () => {
    if (!selectedEventId || !selectedEvent || clearingRecords) return;
    if (
      !window.confirm(
        `Are you sure you want to clear ${selectedAttendance.length} attendance record(s) for this upcoming event? Check-in will open fresh when the service starts on ${new Date(selectedEvent.eventDate).toLocaleDateString()}.`
      )
    ) {
      return;
    }
    setClearingRecords(true);
    const prevList = [...selectedAttendance];
    try {
      const promises = selectedAttendance.map((rec) => {
        const mem =
          memberByIdMap.get(rec.memberId) ||
          ({
            id: rec.memberId,
            fullName: rec.memberName,
            phone: rec.memberPhone,
            hallId: rec.hallId,
            academicLevel: rec.academicLevel,
          } as MemberDoc);
        return toggleManualAttendance({
          eventId: selectedEventId,
          member: mem,
          markPresent: false,
          recordedByUid: user?.uid || 'admin',
          isOffline: effectiveOffline,
        });
      });

      await Promise.allSettled(promises);

      setAttendanceByEvent((prev) => ({
        ...prev,
        [selectedEventId]: [],
      }));
      notify('Successfully cleared pre-event attendance records. Event is now clean.', 'success');
    } catch (err) {
      setAttendanceByEvent((prev) => ({
        ...prev,
        [selectedEventId]: prevList,
      }));
      notify(
        'Failed to clear records: ' + (err instanceof Error ? err.message : 'Unknown error'),
        'error'
      );
    } finally {
      setClearingRecords(false);
    }
  };

  // Toggle member attendance with rollback on failure
  const handleToggleMember = async (member: MemberDoc) => {
    if (!selectedEventId || !selectedEvent || !user) return;
    const currentlyPresent = attendanceMap.has(member.id);
    const nextPresent = !currentlyPresent;

    // Strict guard: Upcoming events cannot have attendance recorded before start time!
    if (nextPresent && !isStarted) {
      const timeRemaining = formatEventStartTimeRemaining(selectedEvent);
      notify(
        `Cannot mark attendance for an upcoming event. This service opens on ${new Date(selectedEvent.eventDate).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} (${timeRemaining}).`,
        'warning'
      );
      return;
    }

    const prevList = attendanceByEvent[selectedEventId] || [];

    // Optimistic UI update
    if (nextPresent) {
      const optimistic: AttendanceRecordDoc = {
        id: member.id,
        eventId: selectedEventId,
        memberId: member.id,
        memberName: member.fullName,
        memberPhone: member.phone,
        hallId: member.hallId,
        academicLevel: member.academicLevel,
        method: effectiveOffline ? 'offline_sync' : 'manual',
        status: 'present',
        checkedInAt: new Date().toISOString(),
        recordedByUid: user.uid,
      };
      setAttendanceByEvent((prev) => ({
        ...prev,
        [selectedEventId]: [
          optimistic,
          ...(prev[selectedEventId] || []).filter((a) => a.memberId !== member.id),
        ],
      }));
    } else {
      setAttendanceByEvent((prev) => ({
        ...prev,
        [selectedEventId]: (prev[selectedEventId] || []).filter(
          (a) => a.memberId !== member.id
        ),
      }));
    }

    try {
      const res = await toggleManualAttendance({
        eventId: selectedEventId,
        member,
        markPresent: nextPresent,
        recordedByUid: user.uid,
        isOffline: effectiveOffline,
      });

      if (res.queuedOffline) {
        refreshQueueBadge();
        notify(
          `Saved "${member.fullName}" locally in offline queue. Will auto-sync when online.`,
          'warning'
        );
      } else {
        notify(
          nextPresent
            ? `✓ Marked "${member.fullName}" as present.`
            : `Removed "${member.fullName}" from attendance.`,
          'success'
        );
      }
    } catch (err) {
      // Rollback on error
      setAttendanceByEvent((prev) => ({
        ...prev,
        [selectedEventId]: prevList,
      }));
      notify(
        err instanceof Error ? err.message : 'Failed to update attendance record.',
        'error'
      );
    }
  };

  // ONLY attendees who have ACTUALLY scanned QR or been recorded present
  const checkedInAttendees = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return selectedAttendance.filter((rec) => {
      if (hallFilter !== 'all' && rec.hallId !== hallFilter) return false;
      if (levelFilter !== 'all' && rec.academicLevel !== levelFilter) return false;
      if (q) {
        const mem = memberByIdMap.get(rec.memberId);
        const idStr = mem?.membershipId ? mem.membershipId.toLowerCase() : '';
        const nameMatch = rec.memberName.toLowerCase().includes(q);
        const phoneMatch = rec.memberPhone ? rec.memberPhone.includes(q) : false;
        return nameMatch || phoneMatch || idStr.includes(q);
      }
      return true;
    });
  }, [selectedAttendance, hallFilter, levelFilter, debouncedSearch, memberByIdMap]);

  // For manual check-in modal: registered members NOT yet checked in
  const uncheckInMembers = useMemo(() => {
    const checkedInIds = new Set(selectedAttendance.map((a) => a.memberId));
    const q = debouncedManualSearch.trim().toLowerCase();
    return members
      .filter((m) => !checkedInIds.has(m.id))
      .filter((m) => {
        if (!q) return true;
        const idStr = m.membershipId ? m.membershipId.toLowerCase() : '';
        return (
          m.fullName.toLowerCase().includes(q) ||
          (m.phone && m.phone.includes(q)) ||
          idStr.includes(q)
        );
      });
  }, [members, selectedAttendance, debouncedManualSearch]);

  const pendingConfirmations = useMemo(
    () => scopedBaseRecords.filter((rec) => rec.confirmationStatus === 'pending'),
    [scopedBaseRecords]
  );

  const attendeesWindow = useWindowedItems(checkedInAttendees, {
    initialCount: 30,
    step: 30,
    resetKey: `${selectedEventId}|${debouncedSearch}|${hallFilter}|${levelFilter}`,
  });

  const periodRecordsWindow = useWindowedItems(periodRecords, {
    initialCount: 30,
    step: 30,
    resetKey: `${activeTab}|${periodFilter}|${customDate}|${scopeSelectedEventOnly}`,
  });

  const handleConfirmRecord = async (rec: AttendanceWithEvent) => {
    if (!user) return;
    const key = `${rec.eventId}-${rec.memberId}`;
    setConfirmBusyKey(key);
    try {
      await confirmQrAttendanceRecord(rec.eventId, rec.memberId, user.uid);
      notify(`✓ Confirmed attendance for "${rec.memberName}".`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to confirm attendance.', 'error');
    } finally {
      setConfirmBusyKey(null);
    }
  };

  const handleRejectRecord = async (rec: AttendanceWithEvent) => {
    const key = `${rec.eventId}-${rec.memberId}`;
    setConfirmBusyKey(key);
    try {
      await rejectQrAttendanceRecord(rec.eventId, rec.memberId);
      notify(`Removed unconfirmed check-in for "${rec.memberName}".`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to reject check-in.', 'error');
    } finally {
      setConfirmBusyKey(null);
    }
  };

  const handleConfirmAllPending = async () => {
    if (!user || pendingConfirmations.length === 0) return;
    setConfirmAllBusy(true);
    try {
      await confirmAllPendingAttendance(pendingConfirmations, user.uid);
      notify(`✓ Confirmed all ${pendingConfirmations.length} pending QR check-in(s)!`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to confirm all pending.', 'error');
    } finally {
      setConfirmAllBusy(false);
    }
  };

  const handleToggleQrWindow = async () => {
    if (!selectedEvent || !canCreateEvents || togglingQrStatus) return;
    const nextStatus = selectedEvent.status === 'active' ? 'closed' : 'active';
    setTogglingQrStatus(true);
    try {
      await toggleEventCheckinStatus(selectedEvent.id, nextStatus);
      setEvents((prev) =>
        prev.map((evt) =>
          evt.id === selectedEvent.id
            ? { ...evt, status: nextStatus, autoCloseAt: nextStatus === 'active' ? null : evt.autoCloseAt }
            : evt
        )
      );
      notify(
        nextStatus === 'closed'
          ? `Closed QR code for "${selectedEvent.title}" — members can no longer scan.`
          : `Reopened QR code for "${selectedEvent.title}" (Open for attendance).`,
        'success'
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to toggle QR status.', 'error');
    } finally {
      setTogglingQrStatus(false);
    }
  };

  if (!user) return null;

  return (
    <div className="space-y-6 min-w-0 max-w-full">
      <ToastBanner notice={feedback} onDismiss={() => setFeedback(null)} durationMs={4500} />

      {/* Top Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold text-[#1e3a8a] ring-1 ring-blue-200/80">
              <QrCode className="h-3.5 w-3.5 text-blue-600" />
              Live Check-In Suite
            </span>
            <span className="text-xs text-slate-400">·</span>
            <span className="text-xs font-semibold text-slate-500">Real-Time Member Attendance</span>
          </div>
          <h1 className="font-display mt-1 text-xl font-extrabold tracking-tight text-[#0b1c48] sm:text-2xl">
            Attendance &amp; Live Check-Ins
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
            Monitor real-time QR attendance, review pending confirmations, and analyze fellowship turnout.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canCreateEvents && (
            <Link
              to="/admin/events"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-extrabold text-[#0b1c48] dark:text-[#0b1c48] shadow-xs transition hover:bg-amber-300 active:scale-95"
            >
              <Plus className="h-3.5 w-3.5" />
              New Service Event
            </Link>
          )}

          <button
            type="button"
            onClick={() => {
              const nextSim = !simulateOffline;
              setSimulateOffline(nextSim);
              if (!nextSim && browserOnline) {
                if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
                syncTimerRef.current = window.setTimeout(() => {
                  void handleSyncNow();
                }, 150);
              }
            }}
            className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition shadow-xs ${
              effectiveOffline
                ? 'bg-rose-100 text-rose-800 ring-1 ring-rose-300'
                : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50'
            }`}
          >
            {effectiveOffline ? (
              <WifiOff className="h-4 w-4" />
            ) : (
              <Wifi className="h-4 w-4 text-emerald-600" />
            )}
            {simulateOffline ? 'Offline Active (Click to Reconnect)' : 'Test Offline Mode'}
          </button>
        </div>
      </div>

      {/* Attendance Executive KPI Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label="Live Event Roster"
          value={selectedAttendance.length}
          sublabel={selectedEvent?.title || 'Select a service below'}
          icon={<UserCheck className="h-5 w-5" />}
          accent="blue"
          loading={loading}
          onClick={() => switchTab('roster')}
          active={activeTab === 'roster'}
        />
        <StatCard
          label="Pending Approvals"
          value={pendingConfirmations.length}
          sublabel={
            pendingConfirmations.length > 0
              ? 'Requires door/admin sign-off'
              : 'All QR scans confirmed'
          }
          icon={<ShieldCheck className="h-5 w-5" />}
          accent={pendingConfirmations.length > 0 ? 'gold' : 'emerald'}
          loading={loading}
          onClick={() => switchTab('confirmations')}
          active={activeTab === 'confirmations'}
        />
        <StatCard
          label="This Week Turnout"
          value={periodStats.thisWeekCount}
          sublabel={
            periodStats.weekDelta > 0
              ? `+${periodStats.weekDelta} vs last week`
              : periodStats.weekDelta < 0
              ? `${periodStats.weekDelta} vs last week`
              : 'Steady vs last week'
          }
          icon={<TrendingUp className="h-5 w-5" />}
          accent={periodStats.weekDelta >= 0 ? 'emerald' : 'slate'}
          loading={loading}
          onClick={() => switchTab('history')}
          active={activeTab === 'history'}
        />
        <StatCard
          label="Offline Sync Queue"
          value={pendingQueueCount}
          sublabel={effectiveOffline ? 'Cached locally offline' : 'Cloud sync healthy'}
          icon={effectiveOffline ? <CloudOff className="h-5 w-5" /> : <Wifi className="h-5 w-5" />}
          accent={pendingQueueCount > 0 || effectiveOffline ? 'gold' : 'navy'}
          loading={false}
        />
      </div>

      {/* Offline Status & Cache Banner */}
      <div
        className={`flex flex-col justify-between gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center ${
          effectiveOffline || pendingQueueCount > 0
            ? 'border-amber-300 bg-amber-50 text-amber-950'
            : 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
        }`}
      >
        <div className="flex items-start gap-3">
          {effectiveOffline ? (
            <CloudOff className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
          )}
          <div className="text-xs leading-relaxed">
            <div className="font-bold">
              {effectiveOffline
                ? 'Offline Caching Active — Check-in entries are preserved in encrypted local browser storage.'
                : 'Live Cloud Sync Active — Scans & manual check-ins sync to Firestore immediately.'}
            </div>
            <div className="mt-0.5 opacity-80">
              Pending Sync Queue: <strong>{pendingQueueCount}</strong> • Last Snapshot:{' '}
              {cachedAt ? new Date(cachedAt).toLocaleTimeString() : 'Syncing...'}
            </div>
          </div>
        </div>

        {pendingQueueCount > 0 && !effectiveOffline && (
          <button
            type="button"
            disabled={syncing}
            onClick={handleSyncNow}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800 transition"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing...' : `Sync ${pendingQueueCount} Queued Check-In(s)`}
          </button>
        )}
      </div>

      {/* 4-Tab Executive Suite Navigation */}
      <div className="flex border-b border-slate-200 overflow-x-auto no-scrollbar gap-1 sm:gap-2">
        <button
          type="button"
          onClick={() => switchTab('roster')}
          className={`flex min-h-[44px] items-center gap-2 border-b-2 px-3.5 py-3 text-xs sm:text-sm font-bold transition whitespace-nowrap ${
            activeTab === 'roster'
              ? 'border-[#0b1c48] text-[#0b1c48]'
              : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800'
          }`}
        >
          <UserCheck className="h-4 w-4" />
          Live Event Roster
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
              activeTab === 'roster' ? 'bg-[#0b1c48]/10 text-[#0b1c48]' : 'bg-slate-100 text-slate-600'
            }`}
          >
            {selectedAttendance.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => switchTab('confirmations')}
          className={`flex min-h-[44px] items-center gap-2 border-b-2 px-3.5 py-3 text-xs sm:text-sm font-bold transition whitespace-nowrap ${
            activeTab === 'confirmations'
              ? 'border-[#0b1c48] text-[#0b1c48]'
              : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800'
          }`}
        >
          <ShieldCheck className="h-4 w-4" />
          Pending Approvals
          {pendingConfirmations.length > 0 && (
            <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-extrabold text-white tabular-nums animate-pulse">
              {pendingConfirmations.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => switchTab('insights')}
          className={`flex min-h-[44px] items-center gap-2 border-b-2 px-3.5 py-3 text-xs sm:text-sm font-bold transition whitespace-nowrap ${
            activeTab === 'insights'
              ? 'border-[#0b1c48] text-[#0b1c48]'
              : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800'
          }`}
        >
          <Sparkles className="h-4 w-4 text-amber-600" />
          Turnout Intelligence &amp; Radar
        </button>

        <button
          type="button"
          onClick={() => switchTab('history')}
          className={`flex min-h-[44px] items-center gap-2 border-b-2 px-3.5 py-3 text-xs sm:text-sm font-bold transition whitespace-nowrap ${
            activeTab === 'history'
              ? 'border-[#0b1c48] text-[#0b1c48]'
              : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800'
          }`}
        >
          <Download className="h-4 w-4 text-emerald-600" />
          Attendance Ledger &amp; Export
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 tabular-nums">
            {periodStats.allCount}
          </span>
        </button>
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: LIVE EVENT ATTENDANCE ROSTER                                    */}
      {/* ===================================================================== */}
      {activeTab === 'roster' && (
        <div className="space-y-5">
          {/* Service Context Hero Banner & Event Selector */}
          <div className="min-w-0 w-full rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4 sm:items-center">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-500">
                  Select Fellowship Service
                </label>
                <select
                  value={selectedEventId}
                  onChange={(e) => setSelectedEventId(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/50 px-3 py-2 text-xs sm:text-sm font-bold text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none"
                >
                  {events.length === 0 ? (
                    <option value="">No fellowship events found</option>
                  ) : (
                    events.map((evt) => {
                      const count =
                        evt.id in attendanceByEvent
                          ? attendanceByEvent[evt.id].length
                          : evt.attendanceCount || 0;
                      const evtStarted = isEventCheckinStarted(evt);
                      const tag =
                        evt.status === 'closed'
                          ? 'Closed'
                          : evtStarted
                          ? 'Live Now'
                          : 'Upcoming (Locked)';
                      const icon = evt.status === 'closed' ? '⚪' : evtStarted ? '🟢' : '🔒';
                      return (
                        <option key={evt.id} value={evt.id}>
                          {icon} {evt.title} ({new Date(evt.eventDate).toLocaleDateString([], { month: 'short', day: 'numeric' })}) • {count} present · {tag}
                        </option>
                      );
                    })
                  )}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-500">
                  Hall Filter
                </label>
                <select
                  disabled={isHallExec}
                  value={hallFilter}
                  onChange={(e) =>
                    setHallFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700 disabled:bg-slate-100 focus:border-blue-600 focus:outline-none"
                >
                  {!isHallExec && <option value="all">All 8 Halls</option>}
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
                <label className="mb-1 block text-xs font-bold uppercase tracking-wider text-slate-500">
                  Academic Level
                </label>
                <select
                  value={levelFilter}
                  onChange={(e) =>
                    setLevelFilter(
                      e.target.value === 'all' ? 'all' : (Number(e.target.value) as AcademicLevel)
                    )
                  }
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-700 focus:border-blue-600 focus:outline-none"
                >
                  <option value="all">All Academic Levels</option>
                  <option value={100}>Level 100</option>
                  <option value={200}>Level 200</option>
                  <option value={300}>Level 300</option>
                  <option value={400}>Level 400</option>
                </select>
              </div>
            </div>

            {/* Selected Service Details & Quick Actions */}
            {selectedEvent && (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pt-3 border-t border-slate-100">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-sm text-slate-900 truncate">
                      {selectedEvent.title}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        selectedEvent.status !== 'active'
                          ? 'bg-slate-100 text-slate-700'
                          : isStarted
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-900 ring-1 ring-amber-300'
                      }`}
                    >
                      {selectedEvent.status !== 'active' ? (
                        '⚪ Closed'
                      ) : isStarted ? (
                        <>
                          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-600" />
                          Live Now
                        </>
                      ) : (
                        <>
                          <Lock className="h-3 w-3" />
                          Upcoming Service
                        </>
                      )}
                    </span>

                    {autoCloseRemaining && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.2 text-[10px] font-bold text-indigo-700 ring-1 ring-indigo-200">
                        <Clock className="h-3 w-3" />
                        {autoCloseRemaining}
                      </span>
                    )}
                  </div>

                  <p className="mt-0.5 text-xs text-slate-500">
                    {new Date(selectedEvent.eventDate).toLocaleDateString([], {
                      weekday: 'long',
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })}{' '}
                    • {new Date(selectedEvent.eventDate).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {selectedEvent && isStarted && (
                    <button
                      type="button"
                      onClick={() => setShowManualCheckInModal(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-blue-700 transition"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Manual Check-In
                    </button>
                  )}

                  {canCreateEvents && selectedEvent && (
                    <button
                      type="button"
                      disabled={togglingQrStatus || effectiveOffline}
                      onClick={handleToggleQrWindow}
                      className={`inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold transition disabled:opacity-60 ${
                        selectedEvent.status === 'active'
                          ? 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                          : 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      }`}
                    >
                      {selectedEvent.status === 'active' ? (
                        <>
                          <Lock className="h-3 w-3" />
                          {togglingQrStatus ? 'Closing...' : 'Close QR'}
                        </>
                      ) : (
                        <>
                          <Unlock className="h-3 w-3" />
                          {togglingQrStatus ? 'Reopening...' : 'Reopen QR'}
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Search Bar & Counter */}
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search checked-in attendees by full name, phone, or Membership ID..."
                className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3.5 pl-9 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div className="rounded-xl bg-white px-4 py-2 text-xs font-semibold text-slate-700 ring-1 ring-slate-200 shadow-2xs">
              Present Attendees:{' '}
              <strong className="text-emerald-700 font-extrabold text-sm">{checkedInAttendees.length}</strong>
            </div>
          </div>

          {/* Roster Cards List */}
          <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
            {/* Upcoming Event Lock Banner */}
            {selectedEvent && !isStarted && (
              <div className="border-b border-amber-200 bg-amber-50/80 p-4 sm:p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-900 ring-1 ring-amber-300 shadow-xs">
                      <Clock className="h-5 w-5" />
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-extrabold text-slate-900">
                          Service Has Not Started Yet — Attendance Locked
                        </h3>
                        <span className="rounded-full bg-amber-200/80 px-2.5 py-0.5 text-[11px] font-bold text-amber-950">
                          {formatEventStartTimeRemaining(selectedEvent)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-amber-900/90 leading-relaxed max-w-2xl">
                        This service is scheduled for{' '}
                        <strong>
                          {new Date(selectedEvent.eventDate).toLocaleString([], {
                            dateStyle: 'full',
                            timeStyle: 'short',
                          })}
                        </strong>
                        . No members will appear on this attendance roster until they scan the event QR code when the service opens.
                      </p>
                    </div>
                  </div>

                  {checkedInAttendees.length > 0 && (
                    <button
                      type="button"
                      disabled={clearingRecords}
                      onClick={handleClearInvalidRecords}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 transition shadow-2xs disabled:opacity-50"
                      title="Clear test records marked before the service started"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                      {clearingRecords ? 'Clearing...' : `Clear ${checkedInAttendees.length} Pre-Event Record(s)`}
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="divide-y divide-slate-100">
              {loading ? (
                <div className="p-12 text-center text-xs text-slate-500">
                  <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
                  <span className="mt-2 block">Loading event attendance roster...</span>
                </div>
              ) : checkedInAttendees.length === 0 ? (
                selectedEvent && !isStarted ? (
                  <div className="p-8 sm:p-12 text-center">
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-900 ring-1 ring-amber-300 mb-4 shadow-xs">
                      <Clock className="h-7 w-7" />
                    </div>
                    <h3 className="text-base font-bold text-slate-900">
                      0 Attendees · Service Has Not Started
                    </h3>
                    <p className="mt-1.5 text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
                      This service is scheduled for{' '}
                      <strong>
                        {new Date(selectedEvent.eventDate).toLocaleDateString([], {
                          weekday: 'long',
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}{' '}
                        at{' '}
                        {new Date(selectedEvent.eventDate).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </strong>
                      .
                    </p>
                    <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3.5 py-1 text-xs font-bold text-amber-900">
                      <Lock className="h-3.5 w-3.5" />
                      QR Check-in Opens {formatEventStartTimeRemaining(selectedEvent)}
                    </div>
                    <p className="mt-3 text-xs text-slate-400 max-w-sm mx-auto">
                      No members are listed here yet. As members scan the event QR code, their names will automatically show up.
                    </p>
                  </div>
                ) : selectedEvent && isStarted ? (
                  <div className="p-8 sm:p-12 text-center">
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-100 text-blue-800 ring-1 ring-blue-300 mb-4 shadow-xs">
                      <QrCode className="h-7 w-7" />
                    </div>
                    <h3 className="text-base font-bold text-slate-900">
                      0 Attendees Checked In Yet
                    </h3>
                    <p className="mt-1.5 text-xs text-slate-600 max-w-md mx-auto leading-relaxed">
                      Waiting for members to scan the service QR code. When attendees scan or are checked in manually, their names will appear here live.
                    </p>
                    <div className="mt-5">
                      <button
                        type="button"
                        onClick={() => setShowManualCheckInModal(true)}
                        className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 shadow-xs transition"
                      >
                        <UserCheck className="h-4 w-4" />
                        Manually Check In an Attendee
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="p-10 text-center text-xs text-slate-500">
                    {search.trim()
                      ? `No checked-in attendees match "${search}".`
                      : 'Select a fellowship service above to view its attendance roster.'}
                  </div>
                )
              ) : (
                attendeesWindow.visibleItems.map((rec) => {
                  const mem = memberByIdMap.get(rec.memberId);
                  const isQueued = queuedIds.has(rec.memberId);

                  return (
                    <div
                      key={rec.id || rec.memberId}
                      className="cv-row flex flex-col gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-5 hover:bg-slate-50/80 transition"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-xs font-extrabold text-slate-700 shadow-xs">
                          {getInitials(rec.memberName)}
                          <span className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500 text-white ring-2 ring-white">
                            <Check className="h-2.5 w-2.5 stroke-[3]" />
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-slate-900">
                            <span className="break-words">{rec.memberName}</span>
                            {mem?.membershipId && (
                              <span className="inline-flex items-center rounded-md border border-indigo-200/80 bg-indigo-50 px-2 py-0.5 font-mono text-[11px] font-bold tracking-wider text-indigo-900 shadow-2xs break-all">
                                {normalizeMembershipId(mem.membershipId)}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 break-words text-xs text-slate-500">
                            {getHallNameByNumber(rec.hallId, halls)} • Level {rec.academicLevel}
                            {rec.memberPhone ? ` • ${rec.memberPhone}` : ''}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {isQueued && (
                          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                            Queued Offline
                          </span>
                        )}

                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                            rec.method === 'qr_scan'
                              ? 'bg-emerald-100 text-emerald-800'
                              : rec.method === 'offline_sync'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          {rec.method === 'qr_scan' ? (
                            <QrCode className="h-3 w-3" />
                          ) : rec.method === 'offline_sync' ? (
                            <CloudOff className="h-3 w-3" />
                          ) : (
                            <UserCheck className="h-3 w-3" />
                          )}
                          <span>
                            {getMethodLabel(rec.method)} ·{' '}
                            {new Date(rec.checkedInAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </span>

                        <button
                          type="button"
                          onClick={async () => {
                            if (window.confirm(`Remove ${rec.memberName} from this service's attendance?`)) {
                              const m = mem || ({
                                id: rec.memberId,
                                fullName: rec.memberName,
                                phone: rec.memberPhone,
                                hallId: rec.hallId,
                                academicLevel: rec.academicLevel,
                              } as MemberDoc);
                              await handleToggleMember(m);
                            }
                          }}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition"
                          title={`Remove ${rec.memberName} from attendance`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
          <WindowedListFooter
            sentinelRef={attendeesWindow.sentinelRef}
            shownCount={attendeesWindow.shownCount}
            totalCount={attendeesWindow.totalCount}
            hasMore={attendeesWindow.hasMore}
            onLoadMore={attendeesWindow.loadMore}
            itemLabel="attendees"
          />
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: PENDING CONFIRMATIONS QUEUE                                     */}
      {/* ===================================================================== */}
      {activeTab === 'confirmations' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-amber-50 border border-amber-200">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white shadow-xs">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  Pending QR Confirmations ({pendingConfirmations.length})
                </h2>
                <p className="text-xs text-amber-900/80">
                  Members who scanned the QR code appear here for officer approval before final ledger recording.
                </p>
              </div>
            </div>

            {pendingConfirmations.length > 0 && (
              <button
                type="button"
                disabled={confirmAllBusy || effectiveOffline}
                onClick={handleConfirmAllPending}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-emerald-500 disabled:opacity-60 transition"
              >
                <Check className="h-4 w-4" />
                {confirmAllBusy ? 'Confirming...' : `Confirm All (${pendingConfirmations.length})`}
              </button>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden divide-y divide-slate-100">
            {pendingConfirmations.length === 0 ? (
              <div className="p-12 text-center text-xs text-slate-500">
                <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-500 mb-2" />
                <p className="text-sm font-bold text-slate-800">All Scans Confirmed</p>
                <p className="text-slate-400 mt-0.5">There are no pending QR check-in records requiring officer review.</p>
              </div>
            ) : (
              pendingConfirmations.map((rec) => {
                const rowKey = `${rec.eventId}-${rec.memberId}`;
                const isBusy = confirmBusyKey === rowKey;
                return (
                  <div
                    key={rowKey}
                    className="flex flex-col justify-between gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:px-5 hover:bg-slate-50/70 transition"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">{rec.memberName}</span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                          {getHallNameByNumber(rec.hallId, halls)} · L{rec.academicLevel}
                        </span>
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                          Awaiting Confirmation
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                        <span className="font-medium text-slate-700">{rec.eventTitle}</span>
                        {rec.memberPhone && (
                          <>
                            <span>•</span>
                            <span>{rec.memberPhone}</span>
                          </>
                        )}
                        <span>•</span>
                        <span>{formatAttendanceTimestamp(rec.checkedInAt)}</span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        disabled={isBusy || effectiveOffline}
                        onClick={() => handleConfirmRecord(rec)}
                        className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-60 transition"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Confirm
                      </button>
                      <button
                        type="button"
                        disabled={isBusy || effectiveOffline}
                        onClick={() => handleRejectRecord(rec)}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-60 transition"
                      >
                        <X className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: TURNOUT INTELLIGENCE & RADAR                                    */}
      {/* ===================================================================== */}
      {activeTab === 'insights' && (
        <div className="space-y-5">
          {intelligence.latestEvent ? (
            <div className="space-y-5">
              {/* Radar Overview Banner */}
              <div className="rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50/90 via-white to-blue-50/50 p-4 shadow-xs dark:border-indigo-500/30 dark:from-indigo-950/50 dark:via-slate-900 dark:to-blue-950/35 sm:p-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                        <Sparkles className="h-3 w-3" />
                        Turnout Intelligence
                      </span>
                      <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                        {intelligence.latestEvent.title}
                      </h2>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      Turnout rate: <strong className="text-indigo-900">{intelligence.latestTurnoutPct}%</strong> ({intelligence.latestPresentCount} present)
                      {intelligence.turnoutDeltaPct !== null && (
                        <span
                          className={`ml-1.5 font-bold ${
                            intelligence.turnoutDeltaPct >= 0 ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          ({intelligence.turnoutDeltaPct >= 0 ? '+' : ''}
                          {intelligence.turnoutDeltaPct}% vs previous service)
                        </span>
                      )}
                    </p>
                  </div>

                  {intelligence.absenteeAlerts.length > 0 && canAccessSection('sms') && (
                    <Link
                      to={`/admin/sms?mode=absentees&eventId=${encodeURIComponent(
                        intelligence.latestEvent.id
                      )}`}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-indigo-500 transition"
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      Send Pastoral SMS ({intelligence.absenteeAlerts.length})
                    </Link>
                  )}
                </div>
              </div>

              {/* Grid: Absentee Alerts & Hall Leaderboard */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
                {/* Absentee Follow-Up */}
                <div className="min-w-0 w-full lg:col-span-3 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                      Pastoral Follow-Up Radar ({intelligence.absenteeAlerts.length})
                    </h3>
                    {intelligence.absenteeAlerts.length > 6 && (
                      <button
                        type="button"
                        onClick={() => setShowAllAbsentees((prev) => !prev)}
                        className="text-xs font-bold text-indigo-600 hover:underline"
                      >
                        {showAllAbsentees ? 'Show top 6' : `Show all ${intelligence.absenteeAlerts.length}`}
                      </button>
                    )}
                  </div>

                  {intelligence.absenteeAlerts.length === 0 ? (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs font-semibold text-emerald-900">
                      ✓ 100% of registered fellowship members in scope are present!
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/40">
                      {(showAllAbsentees
                        ? intelligence.absenteeAlerts
                        : intelligence.absenteeAlerts.slice(0, 6)
                      ).map((alert) => (
                        <div
                          key={alert.member.id}
                          className="flex flex-col justify-between gap-1.5 px-3.5 py-2.5 sm:flex-row sm:items-center hover:bg-white transition"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="truncate text-xs font-bold text-slate-900">
                                {alert.member.fullName}
                              </span>
                              <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
                                {alert.member.hallName} · L{alert.member.academicLevel}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-slate-500">{alert.reason}</p>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                alert.attendedLastService
                                  ? 'bg-amber-100 text-amber-800'
                                  : alert.consecutiveMissed >= 2
                                  ? 'bg-rose-100 text-rose-700'
                                  : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {alert.attendedLastService ? 'Dropped off' : `${alert.consecutiveMissed} missed`}
                            </span>
                            <span className="text-[11px] font-semibold text-slate-500">
                              {alert.attendanceRate}% rate
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Hall Turnout Leaderboard */}
                <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs">
                  <h3 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-700 mb-3">
                    <Award className="h-4 w-4 text-amber-500" />
                    Hall Turnout Rankings
                  </h3>

                  {intelligence.hallLeaderboard.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-400">
                      No hall turnout data available yet.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {intelligence.hallLeaderboard.map((stat, idx) => (
                        <div key={stat.hallId} className="rounded-xl border border-slate-100 bg-slate-50/50 p-2.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-slate-800 truncate">
                              #{idx + 1} {stat.hallName}
                            </span>
                            <span className="font-semibold text-slate-600">
                              {stat.presentCount}/{stat.totalMembers || stat.presentCount} ({stat.turnoutPct}%)
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                            <div
                              className={`h-full rounded-full transition-all duration-500 ${
                                stat.turnoutPct >= 75
                                  ? 'bg-emerald-500'
                                  : stat.turnoutPct >= 45
                                  ? 'bg-amber-500'
                                  : 'bg-rose-400'
                              }`}
                              style={{ width: `${Math.max(4, stat.turnoutPct)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="p-12 text-center text-xs text-slate-500">
              No service events recorded yet to generate attendance intelligence.
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: ATTENDANCE LEDGER & EXPORT                                      */}
      {/* ===================================================================== */}
      {activeTab === 'history' && (
        <div className="space-y-5">
          {/* Top KPI Cards (Today / This Week / Last Week / All) */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <button
              type="button"
              onClick={() => setPeriodFilter('today')}
              className={`w-full max-w-full min-w-0 rounded-2xl border p-4 text-left transition ${
                periodFilter === 'today'
                  ? 'border-blue-500 bg-blue-50/70 ring-2 ring-blue-500/20'
                  : 'border-slate-200 bg-white hover:border-blue-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                <span>Today</span>
                <Clock className="h-4 w-4 shrink-0 text-blue-600" />
              </div>
              <div className="mt-2 text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums">
                {loading ? '—' : periodStats.todayCount}
              </div>
              <p className="mt-1 break-words text-xs text-slate-500">
                {periodStats.todayQr} QR · {periodStats.todayManual} Manual
              </p>
            </button>

            <button
              type="button"
              onClick={() => setPeriodFilter('this_week')}
              className={`w-full max-w-full min-w-0 rounded-2xl border p-4 text-left transition ${
                periodFilter === 'this_week'
                  ? 'border-blue-500 bg-blue-50/70 ring-2 ring-blue-500/20'
                  : 'border-slate-200 bg-white hover:border-blue-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                <span>This Week</span>
                {periodStats.weekDelta >= 0 ? (
                  <TrendingUp className="h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <TrendingDown className="h-4 w-4 shrink-0 text-rose-500" />
                )}
              </div>
              <div className="mt-2 text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums">
                {loading ? '—' : periodStats.thisWeekCount}
              </div>
              <p className="mt-1 break-words text-xs font-medium text-slate-600">
                {periodStats.weekDelta > 0 ? (
                  <span className="text-emerald-700">+{periodStats.weekDelta} vs Last Week</span>
                ) : periodStats.weekDelta < 0 ? (
                  <span className="text-rose-600">{periodStats.weekDelta} vs Last Week</span>
                ) : (
                  <span>Even with Last Week</span>
                )}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setPeriodFilter('last_week')}
              className={`w-full max-w-full min-w-0 rounded-2xl border p-4 text-left transition ${
                periodFilter === 'last_week'
                  ? 'border-blue-500 bg-blue-50/70 ring-2 ring-blue-500/20'
                  : 'border-slate-200 bg-white hover:border-blue-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                <span>Last Week</span>
                <CalendarDays className="h-4 w-4 shrink-0 text-amber-600" />
              </div>
              <div className="mt-2 text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums">
                {loading ? '—' : periodStats.lastWeekCount}
              </div>
              <p className="mt-1 break-words text-xs text-slate-500">{dateWindows.lastWeekRangeLabel}</p>
            </button>

            <button
              type="button"
              onClick={() => setPeriodFilter('all')}
              className={`w-full max-w-full min-w-0 rounded-2xl border p-4 text-left transition ${
                periodFilter === 'all'
                  ? 'border-blue-500 bg-blue-50/70 ring-2 ring-blue-500/20'
                  : 'border-slate-200 bg-white hover:border-blue-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                <span>All Recorded</span>
                <UserCheck className="h-4 w-4 shrink-0 text-emerald-600" />
              </div>
              <div className="mt-2 text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums">
                {loading ? '—' : periodStats.allCount}
              </div>
              <p className="mt-1 break-words text-xs text-slate-500">Across {events.length} services</p>
            </button>
          </div>

          {/* Ledger Table & Controls */}
          <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
            <div className="flex flex-col justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-4 py-4 sm:px-5 lg:flex-row lg:items-center">
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-slate-900">
                  Attendance Records Ledger ({periodRecords.length})
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {scopeSelectedEventOnly && selectedEvent
                    ? `Showing check-ins for "${selectedEvent.title}"`
                    : 'Showing check-ins across all fellowship meetings in this period'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex flex-wrap rounded-xl bg-slate-200/70 p-1">
                  {(
                    [
                      { id: 'today', label: 'Today' },
                      { id: 'this_week', label: 'This Week' },
                      { id: 'last_week', label: 'Last Week' },
                      { id: 'all', label: 'All' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setPeriodFilter(tab.id)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                        periodFilter === tab.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <input
                  type="date"
                  aria-label="Pick custom attendance date"
                  value={customDate}
                  onChange={(e) => {
                    if (e.target.value) {
                      setCustomDate(e.target.value);
                      setPeriodFilter('custom');
                    }
                  }}
                  className={`rounded-xl border px-2.5 py-1 text-xs font-semibold ${
                    periodFilter === 'custom'
                      ? 'border-blue-500 bg-blue-50 text-blue-900'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                />

                <button
                  type="button"
                  onClick={() => setScopeSelectedEventOnly((prev) => !prev)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    scopeSelectedEventOnly
                      ? 'border-blue-500 bg-blue-50 text-blue-800'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {scopeSelectedEventOnly ? 'Selected Event' : 'All Events'}
                </button>

                <button
                  type="button"
                  disabled={periodRecords.length === 0}
                  onClick={() => {
                    const exportData = periodRecords.map((r) => ({
                      eventTitle: r.eventTitle,
                      memberName: r.memberName,
                      memberPhone: r.memberPhone,
                      hallName: getHallNameByNumber(r.hallId, halls),
                      academicLevel: r.academicLevel,
                      membershipId: memberByIdMap.get(r.memberId)?.membershipId,
                      method: r.method,
                      confirmationStatus: r.confirmationStatus,
                      checkedInAt: r.checkedInAt,
                    }));
                    void exportAttendanceToExcel(exportData, `aposa_attendance_${periodFilter}`);
                    notify(`✓ Exported ${periodRecords.length} records to Excel!`, 'success');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 shadow-2xs hover:bg-slate-50 transition disabled:opacity-50"
                  title="Export current attendance records to Excel"
                >
                  <Download className="h-3.5 w-3.5 text-emerald-600" />
                  Export Excel ({periodRecords.length})
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {loading && periodRecords.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Loading recorded attendance...
                </div>
              ) : periodRecords.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  {periodFilter === 'today'
                    ? 'No attendance recorded today yet. Any QR scan or manual check-in will appear here immediately.'
                    : periodFilter === 'last_week'
                    ? `No attendance was recorded last week (${dateWindows.lastWeekRangeLabel}).`
                    : 'No attendance records found for this period filter.'}
                </div>
              ) : (
                periodRecordsWindow.visibleItems.map((rec) => (
                  <div
                    key={`${rec.eventId}-${rec.memberId}`}
                    className="cv-row flex flex-col justify-between gap-2 px-4 py-3 sm:flex-row sm:items-center sm:px-5 hover:bg-slate-50/60 transition"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">{rec.memberName}</span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                          {getHallNameByNumber(rec.hallId, halls)} · L{rec.academicLevel}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                        <span className="font-medium text-slate-700">{rec.eventTitle}</span>
                        {rec.memberPhone && (
                          <>
                            <span>•</span>
                            <span>{rec.memberPhone}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {rec.confirmationStatus === 'pending' ? (
                        <button
                          type="button"
                          disabled={confirmBusyKey === `${rec.eventId}-${rec.memberId}` || effectiveOffline}
                          onClick={() => handleConfirmRecord(rec)}
                          className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800 hover:bg-emerald-600 hover:text-white transition"
                        >
                          <Clock className="h-3 w-3" />
                          Pending Approval
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">
                          <Check className="h-3 w-3" />
                          Confirmed
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          rec.method === 'qr_scan'
                            ? 'bg-emerald-100 text-emerald-800'
                            : rec.method === 'offline_sync'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-blue-100 text-blue-800'
                        }`}
                      >
                        {rec.method === 'qr_scan' && <QrCode className="h-3 w-3" />}
                        {getMethodLabel(rec.method)}
                      </span>
                      <span className="text-xs font-medium text-slate-500">
                        {formatAttendanceTimestamp(rec.checkedInAt)}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
          <WindowedListFooter
            sentinelRef={periodRecordsWindow.sentinelRef}
            shownCount={periodRecordsWindow.shownCount}
            totalCount={periodRecordsWindow.totalCount}
            hasMore={periodRecordsWindow.hasMore}
            onLoadMore={periodRecordsWindow.loadMore}
            itemLabel="attendance records"
          />
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: MANUALLY CHECK IN ATTENDEE (LIVE SERVICES ONLY)                */}
      {/* ===================================================================== */}
      {showManualCheckInModal && selectedEvent && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/75 p-3 sm:p-4 backdrop-blur-xs overscroll-contain animate-fade-in"
        >
          <div className="animate-modal-in flex flex-col w-full max-w-md max-h-[88dvh] rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden my-auto">
            {/* Header */}
            <div className="shrink-0 flex items-center justify-between border-b border-slate-200/90 bg-gradient-to-r from-slate-900 to-[#1a1858] px-5 py-4 text-white">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-white shadow-xs">
                  <UserCheck className="h-4 w-4 text-blue-300" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Manually Check In Attendee</h3>
                  <p className="text-[11px] text-blue-200/80 truncate max-w-[200px]">
                    {selectedEvent.title}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowManualCheckInModal(false);
                  setManualSearchQuery('');
                }}
                className="rounded-lg p-1.5 text-blue-200 hover:bg-white/10 hover:text-white transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Search Input */}
            <div className="shrink-0 p-4 border-b border-slate-100 bg-slate-50/50">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search registered members by name, phone, or Membership ID..."
                  value={manualSearchQuery}
                  onChange={(e) => setManualSearchQuery(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                  autoFocus
                />
              </div>
            </div>

            {/* Member List to Check In (Virtualized) */}
            <div className="flex-1 min-h-0 p-2">
              {uncheckInMembers.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  {manualSearchQuery
                    ? `No members found matching "${manualSearchQuery}".`
                    : 'All registered members are already marked present for this meeting!'}
                </div>
              ) : (
                <VirtualScrollList
                  items={uncheckInMembers}
                  itemHeight={64}
                  maxHeight={340}
                  className="divide-y divide-slate-100"
                  getKey={(m) => m.id}
                  renderItem={(m) => (
                    <button
                      type="button"
                      disabled={checkingInMemberId === m.id}
                      onClick={async () => {
                        setCheckingInMemberId(m.id);
                        try {
                          await handleToggleMember(m);
                          setShowManualCheckInModal(false);
                          setManualSearchQuery('');
                        } finally {
                          setCheckingInMemberId(null);
                        }
                      }}
                      className="h-full w-full flex items-center justify-between px-2.5 py-2 text-left rounded-lg hover:bg-blue-50/80 transition gap-2 group"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-bold text-slate-700 group-hover:bg-blue-600 group-hover:text-white transition">
                          {getInitials(m.fullName)}
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-xs text-slate-900 truncate group-hover:text-blue-900">
                            {m.fullName}
                          </div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-1.5 truncate">
                            {m.membershipId && (
                              <span className="font-mono text-[10px] bg-slate-100 px-1 py-0.2 rounded text-slate-700 border border-slate-200 shrink-0">
                                {normalizeMembershipId(m.membershipId)}
                              </span>
                            )}
                            <span className="truncate">{m.hallName || `Hall ${m.hallId}`}</span>
                            <span>·</span>
                            <span className="shrink-0">Level {m.academicLevel}</span>
                          </div>
                        </div>
                      </div>

                      <span className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200/80 px-2 py-1 text-[11px] font-bold group-hover:bg-blue-600 group-hover:text-white transition">
                        {checkingInMemberId === m.id ? (
                          'Checking in...'
                        ) : (
                          <>
                            <Plus className="h-3 w-3" />
                            Check In
                          </>
                        )}
                      </span>
                    </button>
                  )}
                />
              )}
            </div>

            {/* Footer */}
            <div className="shrink-0 p-3 border-t border-slate-100 bg-slate-50 flex items-center justify-between">
              <span className="text-[11px] text-slate-500">
                {uncheckInMembers.length} member(s) available
              </span>
              <button
                type="button"
                onClick={() => {
                  setShowManualCheckInModal(false);
                  setManualSearchQuery('');
                }}
                className="rounded-xl border border-slate-200 bg-white px-4 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

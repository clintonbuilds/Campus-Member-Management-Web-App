import {
  AttendanceRecordDoc,
  EventDoc,
  EventType,
  HallDoc,
  MemberDoc,
} from '../types/aposa';
import { getHallNameByNumber } from './seedData';

export interface SmartServicePreset {
  id: string;
  label: string;
  badge: string;
  title: string;
  eventType: EventType;
  venue: string;
  dateTimeLocal: string;
  description: string;
  recommendedAutoCloseHours: number;
}

export interface AbsenteeAlert {
  member: MemberDoc;
  consecutiveMissed: number;
  missedLatest: boolean;
  attendedLastService: boolean;
  totalAttended: number;
  totalConsidered: number;
  attendanceRate: number;
  lastSeenAt: string | null;
  reason: string;
}

export interface HallTurnoutStat {
  hallId: number;
  hallName: string;
  totalMembers: number;
  presentCount: number;
  turnoutPct: number;
  previousTurnoutPct: number | null;
  deltaPct: number | null;
}

export interface SmartInsight {
  id: string;
  tone: 'info' | 'warning' | 'success';
  title: string;
  detail: string;
  actionLabel?: string;
  actionTo?: string;
}

export interface AttendanceIntelligenceSummary {
  latestEvent: EventDoc | null;
  previousEvent: EventDoc | null;
  latestPresentCount: number;
  latestTurnoutPct: number;
  turnoutDeltaPct: number | null;
  absenteeAlerts: AbsenteeAlert[];
  hallLeaderboard: HallTurnoutStat[];
  topHall: HallTurnoutStat | null;
  careHall: HallTurnoutStat | null;
  pendingConfirmationsCount: number;
  insights: SmartInsight[];
}

export interface RememberedCheckInProfile {
  identifier: string;
  memberName: string;
  hallName: string;
  academicLevel: number;
  savedAt: string;
}

const REMEMBERED_PROFILE_KEY = 'apocasa_smart_checkin_profile_v1';

export function saveRememberedCheckInProfile(
  profile: Omit<RememberedCheckInProfile, 'savedAt'>
): void {
  try {
    if (typeof window === 'undefined' || !profile.identifier.trim()) return;
    const payload: RememberedCheckInProfile = {
      ...profile,
      savedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(REMEMBERED_PROFILE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / private mode restrictions
  }
}

export function loadRememberedCheckInProfile(): RememberedCheckInProfile | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(REMEMBERED_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RememberedCheckInProfile>;
    if (!parsed || typeof parsed.identifier !== 'string' || !parsed.identifier.trim()) {
      return null;
    }
    return {
      identifier: parsed.identifier,
      memberName: parsed.memberName || 'Fellowship Member',
      hallName: parsed.hallName || 'Campus Hall',
      academicLevel: Number(parsed.academicLevel || 100),
      savedAt: parsed.savedAt || '',
    };
  } catch {
    return null;
  }
}

export function clearRememberedCheckInProfile(): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.removeItem(REMEMBERED_PROFILE_KEY);
  } catch {
    // Ignore
  }
}

function toLocalDateTimeInputValue(d: Date): string {
  const offsetMs = d.getTimezoneOffset() * 60_000;
  return new Date(d.getTime() - offsetMs).toISOString().slice(0, 16);
}

function getNextWeekdayTime(
  targetDays: number[], // 0 = Sun, 1 = Mon, ...
  hour: number,
  minute: number,
  fromDate = new Date()
): Date {
  for (let addDays = 0; addDays <= 7; addDays += 1) {
    const candidate = new Date(
      fromDate.getFullYear(),
      fromDate.getMonth(),
      fromDate.getDate() + addDays,
      hour,
      minute,
      0,
      0
    );
    if (targetDays.includes(candidate.getDay()) && candidate.getTime() > fromDate.getTime() - 30 * 60_000) {
      return candidate;
    }
  }
  return new Date(
    fromDate.getFullYear(),
    fromDate.getMonth(),
    fromDate.getDate() + 1,
    hour,
    minute,
    0,
    0
  );
}

export function getSmartServicePresets(now = new Date()): SmartServicePreset[] {
  const nextPrayerDate = getNextWeekdayTime([1, 2, 5], 21, 0, now);
  const nextSundayDate = getNextWeekdayTime([0], 10, 0, now);
  const nextBibleStudyDate = getNextWeekdayTime([3], 19, 30, now);

  const tonightCell = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    Math.max(now.getHours(), 19),
    0,
    0,
    0
  );
  if (tonightCell.getTime() <= now.getTime()) {
    tonightCell.setTime(now.getTime() + 15 * 60_000);
  }

  return [
    {
      id: 'prayers',
      label: 'Next Prayers (9 PM)',
      badge: 'Mon/Tue/Fri',
      title: `Fellowship Prayers — ${nextPrayerDate.toLocaleDateString(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      })}`,
      eventType: 'prayer_meeting',
      venue: 'Campus Prayer Square / Great Hall',
      dateTimeLocal: toLocalDateTimeInputValue(nextPrayerDate),
      description: 'Evening Fellowship Prayers (9:00 PM) across all 8 campus halls.',
      recommendedAutoCloseHours: 3,
    },
    {
      id: 'sunday',
      label: 'Sunday Service (10 AM)',
      badge: 'Bi-Weekly Sun',
      title: `Denominational Sunday Service — ${nextSundayDate.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
      })}`,
      eventType: 'sunday_service',
      venue: 'Great Hall Auditorium',
      dateTimeLocal: toLocalDateTimeInputValue(nextSundayDate),
      description: 'Unified Sunday worship service with word, communion & hall fellowship.',
      recommendedAutoCloseHours: 4,
    },
    {
      id: 'bible_study',
      label: 'Bible Study (7:30 PM)',
      badge: 'Midweek',
      title: `Midweek Bible Study — ${nextBibleStudyDate.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
      })}`,
      eventType: 'bible_study',
      venue: 'Main Lecture Theatre',
      dateTimeLocal: toLocalDateTimeInputValue(nextBibleStudyDate),
      description: 'Interactive scripture study & discipleship discussion.',
      recommendedAutoCloseHours: 3,
    },
    {
      id: 'now_meeting',
      label: 'Start Live Meeting Now',
      badge: 'Instant',
      title: `Campus Fellowship Gathering — ${now.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
      })}`,
      eventType: 'special_program',
      venue: 'Great Hall Auditorium',
      dateTimeLocal: toLocalDateTimeInputValue(now),
      description: 'Live fellowship session with instant QR attendance tracking.',
      recommendedAutoCloseHours: 3,
    },
  ];
}

export function isEventAutoClosedExpired(event: {
  status: 'active' | 'closed';
  autoCloseAt?: string | null;
}): boolean {
  if (event.status !== 'active' || !event.autoCloseAt) return false;
  const ms = new Date(event.autoCloseAt).getTime();
  return !Number.isNaN(ms) && Date.now() >= ms;
}

export function isEventCheckinStarted(
  eventOrDate: { eventDate: string } | string,
  nowMs = Date.now()
): boolean {
  const dateStr = typeof eventOrDate === 'string' ? eventOrDate : eventOrDate.eventDate;
  if (!dateStr) return false;
  const ms = new Date(dateStr).getTime();
  return !Number.isNaN(ms) && nowMs >= ms;
}

export function formatEventStartTimeRemaining(
  eventOrDate: { eventDate: string } | string,
  nowMs = Date.now()
): string {
  const dateStr = typeof eventOrDate === 'string' ? eventOrDate : eventOrDate.eventDate;
  if (!dateStr) return '';
  const target = new Date(dateStr).getTime();
  if (Number.isNaN(target)) return '';
  const diff = target - nowMs;
  if (diff <= 0) return 'Check-in is open';

  const totalSecs = Math.floor(diff / 1000);
  const days = Math.floor(totalSecs / 86400);
  const hours = Math.floor((totalSecs % 86400) / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);

  if (days > 1) {
    return `Opens in ${days} days`;
  }
  if (days === 1) {
    return `Opens in 1 day ${hours > 0 ? `${hours}h` : ''}`.trim();
  }
  if (hours > 0) {
    return `Opens in ${hours}h ${mins > 0 ? `${mins}m` : ''}`.trim();
  }
  if (mins > 0) {
    return `Opens in ${mins} minute${mins === 1 ? '' : 's'}`;
  }
  return 'Opens in less than a minute';
}

export function getEventCheckinState(
  event: {
    eventDate: string;
    status: 'active' | 'closed';
    autoCloseAt?: string | null;
  },
  nowMs = Date.now()
): 'upcoming' | 'open' | 'closed' {
  if (event.status !== 'active' || isEventAutoClosedExpired(event)) {
    return 'closed';
  }
  if (!isEventCheckinStarted(event, nowMs)) {
    return 'upcoming';
  }
  return 'open';
}

export function formatAutoCloseRemaining(autoCloseAt?: string | null): string | null {
  if (!autoCloseAt) return null;
  const target = new Date(autoCloseAt).getTime();
  if (Number.isNaN(target)) return null;
  const diff = target - Date.now();
  if (diff <= 0) return 'Auto-close time reached';
  const totalMins = Math.ceil(diff / 60_000);
  if (totalMins < 60) return `Auto-closes in ${totalMins}m`;
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return mins > 0 ? `Auto-closes in ${hrs}h ${mins}m` : `Auto-closes in ${hrs}h`;
}

export function analyzeAttendanceIntelligence(params: {
  members: MemberDoc[];
  events: EventDoc[];
  attendanceByEvent: Record<string, AttendanceRecordDoc[]>;
  halls: HallDoc[];
  focusEventId?: string;
}): AttendanceIntelligenceSummary {
  const { members, events, attendanceByEvent, halls, focusEventId } = params;
  const activeMembers = members.filter((m) => m.status === 'active');

  const chronologicalEvents = [...events].sort(
    (a, b) => new Date(b.eventDate).getTime() - new Date(a.eventDate).getTime()
  );

  const latestEvent =
    (focusEventId ? chronologicalEvents.find((e) => e.id === focusEventId) : null) ||
    chronologicalEvents.find((e) => e.status === 'active') ||
    chronologicalEvents[0] ||
    null;

  const latestIdx = latestEvent
    ? chronologicalEvents.findIndex((e) => e.id === latestEvent.id)
    : -1;
  const previousEvent =
    latestIdx >= 0 && latestIdx + 1 < chronologicalEvents.length
      ? chronologicalEvents[latestIdx + 1]
      : null;

  const latestAttendance = latestEvent ? attendanceByEvent[latestEvent.id] || [] : [];
  const previousAttendance = previousEvent ? attendanceByEvent[previousEvent.id] || [] : [];

  const latestPresentIds = new Set(latestAttendance.map((r) => r.memberId));
  const previousPresentIds = new Set(previousAttendance.map((r) => r.memberId));

  const latestPresentCount = latestAttendance.length;
  const totalActiveCount = activeMembers.length;
  const latestTurnoutPct =
    totalActiveCount > 0 ? Math.min(100, Math.round((latestPresentCount / totalActiveCount) * 100)) : 0;

  const previousTurnoutPct =
    previousEvent && totalActiveCount > 0
      ? Math.min(100, Math.round((previousAttendance.length / totalActiveCount) * 100))
      : null;
  const turnoutDeltaPct =
    previousTurnoutPct !== null ? latestTurnoutPct - previousTurnoutPct : null;

  // Consider up to the 5 most recent services for absentee pattern scoring
  const recentWindow = chronologicalEvents.slice(0, 5);
  const memberEventPresentSets = recentWindow.map(
    (evt) => new Set((attendanceByEvent[evt.id] || []).map((r) => r.memberId))
  );

  const memberLastSeenMap = new Map<string, string>();
  for (const evt of chronologicalEvents) {
    const recs = attendanceByEvent[evt.id] || [];
    for (const r of recs) {
      const existing = memberLastSeenMap.get(r.memberId);
      if (!existing || new Date(r.checkedInAt).getTime() > new Date(existing).getTime()) {
        memberLastSeenMap.set(r.memberId, r.checkedInAt);
      }
    }
  }

  const absenteeAlerts: AbsenteeAlert[] = [];
  if (latestEvent) {
    for (const m of activeMembers) {
      const missedLatest = !latestPresentIds.has(m.id);
      if (!missedLatest) continue;

      let consecutiveMissed = 0;
      for (const presentSet of memberEventPresentSets) {
        if (!presentSet.has(m.id)) {
          consecutiveMissed += 1;
        } else {
          break;
        }
      }

      const attendedLastService = previousEvent ? previousPresentIds.has(m.id) : false;
      const totalAttended = memberEventPresentSets.filter((set) => set.has(m.id)).length;
      const totalConsidered = memberEventPresentSets.length;
      const attendanceRate =
        totalConsidered > 0 ? Math.round((totalAttended / totalConsidered) * 100) : 0;

      const reason =
        attendedLastService
          ? `Attended "${previousEvent?.title || 'last meeting'}" · missed latest`
          : consecutiveMissed >= 2
          ? `Missed ${consecutiveMissed} consecutive meetings`
          : totalAttended === 0
          ? 'Not yet checked in across recent services'
          : 'Missed selected service';

      absenteeAlerts.push({
        member: m,
        consecutiveMissed,
        missedLatest,
        attendedLastService,
        totalAttended,
        totalConsidered,
        attendanceRate,
        lastSeenAt: memberLastSeenMap.get(m.id) || null,
        reason,
      });
    }
  }

  // Prioritize: 1) Dropped off right after attending last service, 2) 2+ consecutive misses, 3) Name
  absenteeAlerts.sort((a, b) => {
    if (a.attendedLastService !== b.attendedLastService) {
      return a.attendedLastService ? -1 : 1;
    }
    if (a.consecutiveMissed !== b.consecutiveMissed) {
      return b.consecutiveMissed - a.consecutiveMissed;
    }
    return b.attendanceRate - a.attendanceRate;
  });

  // Hall-by-Hall Turnout Leaderboard
  const hallLeaderboard: HallTurnoutStat[] = halls
    .map((h) => {
      const hallMembers = activeMembers.filter((m) => m.hallId === h.hallNumber);
      const presentCount = latestAttendance.filter((r) => r.hallId === h.hallNumber).length;
      const totalMembers = hallMembers.length;
      const turnoutPct =
        totalMembers > 0 ? Math.min(100, Math.round((presentCount / totalMembers) * 100)) : 0;

      const prevCount = previousEvent
        ? previousAttendance.filter((r) => r.hallId === h.hallNumber).length
        : 0;
      const previousHallPct =
        previousEvent && totalMembers > 0
          ? Math.min(100, Math.round((prevCount / totalMembers) * 100))
          : null;

      return {
        hallId: h.hallNumber,
        hallName: h.name || getHallNameByNumber(h.hallNumber, halls),
        totalMembers,
        presentCount,
        turnoutPct,
        previousTurnoutPct: previousHallPct,
        deltaPct: previousHallPct !== null ? turnoutPct - previousHallPct : null,
      };
    })
    .filter((stat) => stat.totalMembers > 0 || stat.presentCount > 0)
    .sort((a, b) => {
      if (b.turnoutPct !== a.turnoutPct) return b.turnoutPct - a.turnoutPct;
      return b.presentCount - a.presentCount;
    });

  const topHall = hallLeaderboard.find((h) => h.presentCount > 0) || null;
  const careHall =
    [...hallLeaderboard]
      .reverse()
      .find((h) => h.totalMembers > 0 && h.turnoutPct < 60 && h.hallId !== topHall?.hallId) ||
    null;

  const pendingConfirmationsCount = Object.values(attendanceByEvent)
    .flat()
    .filter((rec) => rec.confirmationStatus === 'pending').length;

  const insights: SmartInsight[] = [];

  if (pendingConfirmationsCount > 0) {
    insights.push({
      id: 'pending-confirmations',
      tone: 'warning',
      title: `${pendingConfirmationsCount} QR Check-In(s) Awaiting Admin Confirmation`,
      detail: 'Verify and confirm members who just scanned at the entrance.',
      actionLabel: 'Review Queue',
      actionTo: '/admin/attendance',
    });
  }

  const dropOffCount = absenteeAlerts.filter((a) => a.attendedLastService).length;
  if (latestEvent && absenteeAlerts.length > 0) {
    insights.push({
      id: 'absentee-radar',
      tone: dropOffCount > 0 ? 'warning' : 'info',
      title:
        dropOffCount > 0
          ? `${dropOffCount} Regular(s) Missed "${latestEvent.title}"`
          : `${absenteeAlerts.length} Member(s) Missed "${latestEvent.title}"`,
      detail:
        dropOffCount > 0
          ? 'They attended the previous service — reach out with a 1-tap care SMS.'
          : 'Send a warm follow-up reminder to reconnect missing members.',
      actionLabel: 'Send Care SMS',
      actionTo: `/admin/sms?mode=absentees&eventId=${encodeURIComponent(latestEvent.id)}`,
    });
  }

  if (topHall) {
    insights.push({
      id: 'top-hall',
      tone: 'success',
      title: `${topHall.hallName} Leads Turnout (${topHall.turnoutPct}%)`,
      detail: `${topHall.presentCount} of ${topHall.totalMembers || topHall.presentCount} checked in for ${
        latestEvent?.title || 'the latest meeting'
      }.`,
    });
  }

  if (!latestEvent) {
    insights.push({
      id: 'create-service',
      tone: 'info',
      title: 'Ready to Launch Next Service QR',
      detail: 'Use 1-tap smart presets in Events to auto-schedule Fellowship Prayers or Sunday Service.',
      actionLabel: 'Create Smart Event QR',
      actionTo: '/admin/events',
    });
  }

  return {
    latestEvent,
    previousEvent,
    latestPresentCount,
    latestTurnoutPct,
    turnoutDeltaPct,
    absenteeAlerts,
    hallLeaderboard,
    topHall,
    careHall,
    pendingConfirmationsCount,
    insights,
  };
}


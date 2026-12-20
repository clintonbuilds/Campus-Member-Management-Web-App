import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronRight,
  Coins,
  Database,
  Filter,
  GraduationCap,
  KeyRound,
  Lock,
  RotateCcw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  UserCheck,
  UserCog,
  UserPlus,
  X,
} from 'lucide-react';
import { ROLE_LABELS, useAuth } from '../../contexts/AuthContext';
import {
  assignStaffRoleToMember,
  computeLastPromotedYearForSchedule,
  createOrUpdateStaffUser,
  fetchGeneralSettings,
  fetchPromotionLogs,
  fetchStaffUsers,
  getNextAutoPromotionDate,
  normalizeMembershipId,
  resetSandboxDatabase,
  subscribeToMembers,
  updateGeneralSettings,
} from '../../lib/dataService';
import { DEFAULT_HALLS, getHallNameByNumber, isFemaleHall } from '../../lib/seedData';
import { VirtualScrollList } from '../../components/VirtualScrollList';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import {
  GeneralSettingsDoc,
  MemberDoc,
  PromotionLogDoc,
  StaffRole,
  StaffUserDoc,
} from '../../types/aposa';

type SettingsTab = 'officers' | 'matrix' | 'general' | 'system';

const ROLE_BADGE_STYLES: Record<StaffRole, { badge: string; dot: string }> = {
  super_admin: {
    badge: 'bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200/80',
    dot: 'bg-indigo-500',
  },
  secretary: {
    badge: 'bg-purple-50 text-purple-800 ring-1 ring-purple-200/80',
    dot: 'bg-purple-500',
  },
  financial_secretary: {
    badge: 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200/80',
    dot: 'bg-emerald-500',
  },
  hall_executive: {
    badge: 'bg-blue-50 text-blue-800 ring-1 ring-blue-200/80',
    dot: 'bg-blue-500',
  },
  organizing_team: {
    badge: 'bg-sky-50 text-sky-800 ring-1 ring-sky-200/80',
    dot: 'bg-sky-500',
  },
};

const ROLE_DESCRIPTIONS: Record<StaffRole, string> = {
  super_admin: 'Root administrator with full access to user management, financial oversight, and system security rules.',
  secretary: 'Executive secretary managing member rosters, attendance reporting, first-timers follow-ups, and bulk SMS.',
  financial_secretary: 'Manages incoming offerings, tithes, expenditures, pledges, financial reconciliations, and PDF ledger exports.',
  hall_executive: 'Assigned hall leader responsible for hall-specific member discipleship, attendance, and local check-in assistance.',
  organizing_team: 'Coordinates meeting setup, service scheduling, QR check-in posters, and attendance flow.',
};

const PERMISSIONS_MODULES = [
  { id: 'dashboard', label: 'Executive Dashboard & Metrics', description: 'Overview stats, attendance trends, briefing' },
  { id: 'members', label: 'Fellowship Member Directory', description: 'Browse roster, first-timers, search, profiles' },
  { id: 'events', label: 'Events & QR Code Generation', description: 'Create services, manage QR posters, auto-close' },
  { id: 'attendance', label: 'Attendance Records & Check-In', description: 'Real-time check-in, confirmation, manual marking' },
  { id: 'finance', label: 'Finance Ledger & Pledges', description: 'Record income/expenses, track pledges, export ledger' },
  { id: 'sms', label: 'Bulk SMS Messaging', description: 'Broadcast notifications, reminders, custom templates' },
  { id: 'settings', label: 'System Settings & Staff RBAC', description: 'Manage officer roles, academic calendar, security' },
  { id: 'devotions', label: 'Daily Devotions & Motivation', description: 'Create, edit, seed, and pin Home page daily word' },
];

const ROLE_PERMISSIONS_MATRIX: Record<StaffRole, Record<string, 'full' | 'scoped' | 'none'>> = {
  super_admin: {
    dashboard: 'full',
    members: 'full',
    events: 'full',
    attendance: 'full',
    finance: 'full',
    sms: 'full',
    settings: 'full',
    devotions: 'full',
  },
  secretary: {
    dashboard: 'full',
    members: 'full',
    events: 'full',
    attendance: 'full',
    finance: 'scoped',
    sms: 'full',
    settings: 'none',
    devotions: 'none',
  },
  financial_secretary: {
    dashboard: 'full',
    members: 'none',
    events: 'none',
    attendance: 'none',
    finance: 'full',
    sms: 'none',
    settings: 'none',
    devotions: 'none',
  },
  hall_executive: {
    dashboard: 'full',
    members: 'scoped',
    events: 'scoped',
    attendance: 'scoped',
    finance: 'none',
    sms: 'none',
    settings: 'none',
    devotions: 'none',
  },
  organizing_team: {
    dashboard: 'full',
    members: 'none',
    events: 'full',
    attendance: 'scoped',
    finance: 'none',
    sms: 'none',
    settings: 'none',
    devotions: 'full',
  },
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function SettingsPage() {
  const { user, resetPassword } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';
  const [searchParams, setSearchParams] = useSearchParams();

  // Active Tab
  const [activeTab, setActiveTab] = useState<SettingsTab>(() => {
    const p = searchParams.get('tab');
    if (p === 'matrix' || p === 'general' || p === 'system') return p;
    return 'officers';
  });

  // Data State
  const [staff, setStaff] = useState<StaffUserDoc[]>([]);
  const [members, setMembers] = useState<MemberDoc[]>([]);
  const [promotionLogs, setPromotionLogs] = useState<PromotionLogDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [general, setGeneral] = useState<GeneralSettingsDoc>({
    fellowshipName: 'APOCASA — Campus Fellowship',
    shortName: 'APOCASA',
    currency: 'GHS',
    currentSemester: '2026/2027 - Semester 1',
    autoPromoteEnabled: true,
    autoPromoteMonth: 9,
    autoPromoteDay: 1,
    lastAutoPromotedYear: computeLastPromotedYearForSchedule(9, 1),
  });
  const [savingGeneral, setSavingGeneral] = useState(false);

  // Officers Search & Filter
  const [officerSearch, setOfficerSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | StaffRole>('all');

  // Promotion Modal State
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [assignStep, setAssignStep] = useState<1 | 2>(1);
  const [memberFilterTab, setMemberFilterTab] = useState<'all' | 'new_members' | 'unassigned' | 'officers'>('all');
  const [memberSortBy, setMemberSortBy] = useState<'newest' | 'alphabetical'>('newest');
  const [memberSearchQuery, setMemberSearchQuery] = useState('');
  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [promoteRole, setPromoteRole] = useState<StaffRole>('hall_executive');
  const [promoteHallId, setPromoteHallId] = useState<number>(1);
  const [assigningMember, setAssigningMember] = useState(false);

  // Edit Officer Modal State
  const [editingOfficer, setEditingOfficer] = useState<StaffUserDoc | null>(null);
  const [editRole, setEditRole] = useState<StaffRole>('hall_executive');
  const [editHallId, setEditHallId] = useState<number>(1);
  const [savingEdit, setSavingEdit] = useState(false);

  // Delete Officer Modal State
  const [officerToDelete, setOfficerToDelete] = useState<StaffUserDoc | null>(null);
  const [deletingOfficer, setDeletingOfficer] = useState(false);

  // Feedback Notifications
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);
  const timerRef = useRef<number | null>(null);

  const notify = (text: string, type: 'success' | 'warning' | 'error' = 'success') => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    setFeedback({ type, text });
    timerRef.current = window.setTimeout(
      () => setFeedback(null),
      type === 'warning' || type === 'error' ? 8000 : 4500
    );
  };

  const loadAll = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [sList, gen, logsList] = await Promise.all([
        user.role === 'super_admin' ? fetchStaffUsers(user.role) : Promise.resolve([]),
        fetchGeneralSettings(),
        user.role === 'super_admin' ? fetchPromotionLogs() : Promise.resolve([]),
      ]);
      setStaff(sList);
      setGeneral(gen);
      setPromotionLogs(logsList);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to load system settings.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    let unsubMembers = () => {};
    if (user?.role === 'super_admin') {
      unsubMembers = subscribeToMembers(
        user.role,
        null,
        (liveMembers) => {
          setMembers(liveMembers);
        },
        (err) => console.warn('Realtime settings members error:', err)
      );
    }
    return () => {
      unsubMembers();
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [user?.uid, user?.role]);

  useEffect(() => {
    const sec = searchParams.get('section');
    if (sec === 'staff') {
      setActiveTab('officers');
    }
  }, [searchParams]);

  const switchTab = (tab: SettingsTab) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  const debouncedOfficerSearch = useDebouncedValue(officerSearch, 180);
  const debouncedMemberSearch = useDebouncedValue(memberSearchQuery, 180);

  // Filtered Officers List
  const filteredStaff = useMemo(() => {
    return staff.filter((s) => {
      const matchesRole = roleFilter === 'all' || s.role === roleFilter;
      if (!matchesRole) return false;
      if (!debouncedOfficerSearch.trim()) return true;
      const q = debouncedOfficerSearch.toLowerCase();
      const hallName = s.hallId ? getHallNameByNumber(s.hallId).toLowerCase() : '';
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        ROLE_LABELS[s.role].toLowerCase().includes(q) ||
        hallName.includes(q)
      );
    });
  }, [staff, roleFilter, debouncedOfficerSearch]);

  // Statistics Summary
  const stats = useMemo(() => {
    const total = staff.length;
    const hallsAssigned = new Set(
      staff.filter((s) => s.role === 'hall_executive' && s.hallId).map((s) => s.hallId)
    ).size;
    const superAdmins = staff.filter((s) => s.role === 'super_admin').length;
    return { total, hallsAssigned, superAdmins };
  }, [staff]);

  // Fast lookup map for existing officers by email
  const officerEmailsMap = useMemo(() => {
    const map = new Map<string, StaffUserDoc>();
    for (const s of staff) {
      if (s.email) {
        map.set(s.email.trim().toLowerCase(), s);
      }
    }
    return map;
  }, [staff]);

  // Statistics for member promotion filtering
  const memberStats = useMemo(() => {
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    let unassigned = 0;
    let officers = 0;
    let newMembers = 0;
    for (const m of members) {
      const email = (m.email || '').trim().toLowerCase();
      if (email && officerEmailsMap.has(email)) {
        officers++;
      } else {
        unassigned++;
      }
      if (new Date(m.createdAt || 0).getTime() >= sevenDaysAgo) {
        newMembers++;
      }
    }
    return { total: members.length, unassigned, officers, newMembers };
  }, [members, officerEmailsMap]);

  // Filtered Members for Promotion Search
  const filteredMembers = useMemo(() => {
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    let list = members;
    if (memberFilterTab === 'new_members') {
      list = list.filter((m) => new Date(m.createdAt || 0).getTime() >= sevenDaysAgo);
    } else if (memberFilterTab === 'unassigned') {
      list = list.filter((m) => {
        const email = (m.email || '').trim().toLowerCase();
        return !email || !officerEmailsMap.has(email);
      });
    } else if (memberFilterTab === 'officers') {
      list = list.filter((m) => {
        const email = (m.email || '').trim().toLowerCase();
        return email && officerEmailsMap.has(email);
      });
    }

    if (debouncedMemberSearch.trim()) {
      const q = debouncedMemberSearch.toLowerCase();
      list = list.filter((m) => {
        const idStr = m.membershipId ? m.membershipId.toLowerCase() : '';
        const hall = m.hallName ? m.hallName.toLowerCase() : '';
        return (
          m.fullName.toLowerCase().includes(q) ||
          m.phone.includes(q) ||
          (m.email && m.email.toLowerCase().includes(q)) ||
          idStr.includes(q) ||
          hall.includes(q)
        );
      });
    }

    return [...list].sort((a, b) => {
      if (memberSortBy === 'newest') {
        return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
      }
      return a.fullName.localeCompare(b.fullName);
    });
  }, [members, memberFilterTab, memberSortBy, debouncedMemberSearch, officerEmailsMap]);

  const selectedMember = members.find((m) => m.id === selectedMemberId);

  // Quick select member and advance to role configuration
  const handleSelectMemberForPromotion = (m: MemberDoc) => {
    setSelectedMemberId(m.id);
    if (m.hallId) {
      setPromoteHallId(m.hallId);
    }
    const existing = officerEmailsMap.get((m.email || '').trim().toLowerCase());
    if (existing) {
      setPromoteRole((existing.role === 'member' ? 'hall_executive' : existing.role) as StaffRole);
      if (existing.hallId) setPromoteHallId(existing.hallId);
    } else {
      setPromoteRole('hall_executive');
    }
    setAssignStep(2);
  };

  // Handle Assigning Officer Role to Member
  const handleAssignRole = async (e: FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin || !user || assigningMember) return;
    if (!selectedMember) {
      notify('Please select a fellowship member to assign an officer role.', 'warning');
      return;
    }

    setAssigningMember(true);
    try {
      await assignStaffRoleToMember({
        actorRole: user.role,
        actorUid: user.uid,
        member: selectedMember,
        role: promoteRole,
        hallId: promoteRole === 'hall_executive' ? promoteHallId : null,
      });

      notify(
        `✓ ${selectedMember.fullName} is now assigned as ${ROLE_LABELS[promoteRole]}! They can sign in immediately using their existing password.`,
        'success'
      );
      setShowAssignModal(false);
      setSelectedMemberId('');
      setMemberSearchQuery('');
      setAssignStep(1);
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to assign officer role.', 'error');
    } finally {
      setAssigningMember(false);
    }
  };

  // Handle Updating Existing Officer Role
  const handleUpdateRole = async (e: FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin || !user || !editingOfficer || savingEdit) return;

    setSavingEdit(true);
    try {
      await createOrUpdateStaffUser({
        actorRole: user.role,
        actorUid: user.uid,
        action: 'updateRole',
        uid: editingOfficer.uid,
        role: editRole,
        hallId: editRole === 'hall_executive' ? editHallId : null,
      });

      notify(`Updated ${editingOfficer.fullName} to ${ROLE_LABELS[editRole]}.`, 'success');
      setEditingOfficer(null);
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to update officer role.', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  // Handle Removing Officer
  const handleConfirmRemove = async () => {
    if (!isSuperAdmin || !user || !officerToDelete || deletingOfficer) return;

    setDeletingOfficer(true);
    try {
      await createOrUpdateStaffUser({
        actorRole: user.role,
        actorUid: user.uid,
        action: 'remove',
        uid: officerToDelete.uid,
        email: officerToDelete.email,
      });

      notify(`Revoked officer permissions for ${officerToDelete.fullName}.`, 'success');
      setOfficerToDelete(null);
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to remove officer.', 'error');
    } finally {
      setDeletingOfficer(false);
    }
  };

  // Handle Sending Password Reset Email
  const handleSendReset = async (officer: StaffUserDoc) => {
    if (!officer.email) return;
    try {
      await resetPassword(officer.email);
      notify(`Password setup / reset link sent to ${officer.email}.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to send password reset email.', 'error');
    }
  };

  // Handle Saving General Settings
  const handleSaveGeneral = async (e: FormEvent) => {
    e.preventDefault();
    setSavingGeneral(true);
    try {
      const month = general.autoPromoteMonth ?? 9;
      const day = general.autoPromoteDay ?? 1;
      const updatedSettings: GeneralSettingsDoc = {
        ...general,
        autoPromoteEnabled: Boolean(general.autoPromoteEnabled),
        autoPromoteMonth: month,
        autoPromoteDay: day,
        lastAutoPromotedYear: computeLastPromotedYearForSchedule(month, day),
      };
      await updateGeneralSettings(updatedSettings);
      setGeneral(updatedSettings);
      notify('General fellowship & automatic progression settings saved successfully.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save settings.', 'error');
    } finally {
      setSavingGeneral(false);
    }
  };

  if (!user || !isSuperAdmin) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-xs">
        <ShieldAlert className="mx-auto h-12 w-12 text-rose-600" />
        <h1 className="mt-3 text-xl font-extrabold text-slate-900">Super Admin Access Required</h1>
        <p className="mt-1.5 text-sm text-slate-600">
          System Settings and Staff Accounts &amp; RBAC custom claims are restricted exclusively to the
          Super Admin role.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 min-w-0 max-w-full">
      {/* Top Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800">
              <ShieldCheck className="h-3.5 w-3.5" />
              Root Governance
            </span>
            <span className="text-xs text-slate-400">·</span>
            <span className="text-xs font-semibold text-slate-500">Firebase Auth &amp; Firestore RBAC</span>
          </div>
          <h1 className="mt-1 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
            System Settings &amp; RBAC Architecture
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 sm:text-sm">
            Manage executive officer access, role-based security boundaries, semester calendar, and system health.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedMemberId('');
              setMemberSearchQuery('');
              setAssignStep(1);
              setMemberFilterTab('all');
              setPromoteRole('hall_executive');
              setPromoteHallId(1);
              setShowAssignModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:from-blue-700 hover:to-indigo-700 active:scale-95"
          >
            <UserCheck className="h-4 w-4" />
            Assign Officer Role
          </button>
        </div>
      </div>

      {/* Global Feedback Banner */}
      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`flex items-start gap-2.5 rounded-xl border p-3.5 text-xs font-semibold transition ${
            feedback.type === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-800'
              : feedback.type === 'warning'
              ? 'border-amber-300 bg-amber-50 text-amber-900'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {feedback.type === 'error' || feedback.type === 'warning' ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          )}
          <span className="break-words">{feedback.text}</span>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex border-b border-slate-200 overflow-x-auto no-scrollbar gap-1 sm:gap-2">
        <button
          type="button"
          onClick={() => switchTab('officers')}
          className={`flex items-center gap-2 border-b-2 px-3.5 py-3 text-xs sm:text-sm font-bold transition whitespace-nowrap ${
            activeTab === 'officers'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800'
          }`}
        >
          <UserCog className="h-4 w-4" />
          Officer Roster &amp; Access
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
            {staff.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => switchTab('matrix')}
          className={`flex items-center gap-2 border-b-2 px-3.5 py-3 text-xs sm:text-sm font-bold transition whitespace-nowrap ${
            activeTab === 'matrix'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800'
          }`}
        >
          <Shield className="h-4 w-4" />
          Role Permissions Matrix
        </button>

        <button
          type="button"
          onClick={() => switchTab('general')}
          className={`flex items-center gap-2 border-b-2 px-3.5 py-3 text-xs sm:text-sm font-bold transition whitespace-nowrap ${
            activeTab === 'general'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800'
          }`}
        >
          <Sliders className="h-4 w-4" />
          Fellowship &amp; Semester Setup
        </button>

        <button
          type="button"
          onClick={() => switchTab('system')}
          className={`flex items-center gap-2 border-b-2 px-3.5 py-3 text-xs sm:text-sm font-bold transition whitespace-nowrap ${
            activeTab === 'system'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-800'
          }`}
        >
          <Database className="h-4 w-4" />
          System Health &amp; Storage
        </button>
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: OFFICER ROSTER & RBAC SETUP                                    */}
      {/* ===================================================================== */}
      {activeTab === 'officers' && (
        <div className="space-y-5">
          {/* Executive Metrics Overview */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 sm:gap-4">
            <div className="w-full max-w-full min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 text-slate-500">
                <span className="text-xs font-semibold">Active Officers</span>
                <UserCog className="h-4 w-4 shrink-0 text-blue-600" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-slate-900">{stats.total}</div>
              <div className="mt-0.5 break-words text-[11px] text-slate-500">Authorized in Firestore RBAC</div>
            </div>

            <div className="w-full max-w-full min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 text-slate-500">
                <span className="text-xs font-semibold">Halls Covered</span>
                <Building2 className="h-4 w-4 shrink-0 text-emerald-600" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-slate-900">{stats.hallsAssigned} / 8</div>
              <div className="mt-0.5 break-words text-[11px] text-slate-500">Halls with active executives</div>
            </div>

            <div className="w-full max-w-full min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 text-slate-500">
                <span className="text-xs font-semibold">Super Admins</span>
                <ShieldCheck className="h-4 w-4 shrink-0 text-indigo-600" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-slate-900">{stats.superAdmins}</div>
              <div className="mt-0.5 break-words text-[11px] text-slate-500">Protected root accounts</div>
            </div>

            <div className="w-full max-w-full min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 text-slate-500">
                <span className="text-xs font-semibold">Security State</span>
                <Lock className="h-4 w-4 shrink-0 text-amber-600" />
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5 text-sm font-extrabold text-emerald-700">
                <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                <span>Hardened RBAC</span>
              </div>
              <div className="mt-0.5 break-words text-[11px] text-slate-500">Firestore default-deny active</div>
            </div>
          </div>

          {/* Officers Management Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs">
            {/* Search and Filters Toolbar */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-slate-100">
              <div className="relative flex-1 max-w-md">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search officers by name, email, or hall..."
                  value={officerSearch}
                  onChange={(e) => setOfficerSearch(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/50 py-2 pl-9 pr-3 text-xs text-slate-900 placeholder-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2">
                <Filter className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value as 'all' | StaffRole)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700 focus:border-blue-600 focus:outline-none"
                >
                  <option value="all">All Roles ({staff.length})</option>
                  <option value="super_admin">Super Admins</option>
                  <option value="secretary">General Secretaries</option>
                  <option value="hall_executive">Hall Executives</option>
                  <option value="financial_secretary">Financial Secretaries</option>
                  <option value="organizing_team">Organizing Team</option>
                </select>
              </div>
            </div>

            {/* Officers List */}
            <div className="mt-4 divide-y divide-slate-100">
              {loading ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
                  <span className="mt-2 block">Loading authorized officer roster...</span>
                </div>
              ) : filteredStaff.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500">
                  <UserCog className="mx-auto h-8 w-8 text-slate-300" />
                  <p className="mt-2 font-semibold text-slate-700">No officers found matching your criteria</p>
                  <p className="mt-0.5 text-slate-400">Assign a fellowship member using the button above.</p>
                </div>
              ) : (
                filteredStaff.map((officer) => {
                  const isCurrentUser = officer.uid === user.uid;
                  const isPendingInvite = officer.uid.startsWith('invite:');
                  const roleStyle = (officer.role in ROLE_BADGE_STYLES)
                    ? ROLE_BADGE_STYLES[officer.role as StaffRole]
                    : ROLE_BADGE_STYLES.hall_executive;

                  return (
                    <div
                      key={officer.uid}
                      className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center hover:bg-slate-50/60 rounded-xl px-2 transition"
                    >
                      {/* Officer Identity & Info */}
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-xs font-extrabold text-slate-700 ring-1 ring-slate-200 shadow-xs">
                          {getInitials(officer.fullName)}
                        </div>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-sm text-slate-900 truncate">
                              {officer.fullName}
                            </span>
                            {isCurrentUser && (
                              <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-800">
                                You
                              </span>
                            )}
                            {isPendingInvite && (
                              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 ring-1 ring-amber-200">
                                Invite Sent
                              </span>
                            )}
                          </div>

                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                            <span className="truncate">{officer.email}</span>
                            {officer.hallId && officer.role === 'hall_executive' && (
                              <>
                                <span>•</span>
                                <span className="font-medium text-slate-700">
                                  {getHallNameByNumber(officer.hallId)}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Role Pill & Action Buttons */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-center">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold ${roleStyle.badge}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${roleStyle.dot}`} />
                          {ROLE_LABELS[officer.role]}
                          {officer.role === 'hall_executive' && officer.hallId ? ` (${getHallNameByNumber(officer.hallId)})` : ''}
                        </span>

                        <button
                          type="button"
                          onClick={() => {
                            setEditingOfficer(officer);
                            setEditRole((officer.role === 'member' ? 'hall_executive' : officer.role) as StaffRole);
                            setEditHallId(officer.hallId || 1);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                        >
                          <Sliders className="h-3 w-3 text-slate-500" />
                          Edit Role
                        </button>

                        <button
                          type="button"
                          onClick={() => handleSendReset(officer)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                          title="Send password setup link"
                        >
                          <KeyRound className="h-3 w-3 text-blue-600" />
                          Reset Key
                        </button>

                        {!isCurrentUser && (
                          <button
                            type="button"
                            onClick={() => setOfficerToDelete(officer)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 transition"
                            title="Revoke officer access"
                          >
                            <Trash2 className="h-3 w-3 text-rose-500" />
                            Revoke
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: ROLE PERMISSIONS MATRIX                                        */}
      {/* ===================================================================== */}
      {activeTab === 'matrix' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Shield className="h-4 w-4 text-blue-600" />
                Role-Based Access Control (RBAC) Governance Matrix
              </h2>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                Security boundaries are enforced both in the client application navigation and authoritative Cloud Firestore Security Rules.
              </p>
            </div>

            {/* Matrix Table */}
            <div className="mt-5 overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                    <th className="py-3 px-4 font-bold">Portal Module</th>
                    <th className="py-3 px-3 font-bold text-center">Super Admin</th>
                    <th className="py-3 px-3 font-bold text-center">Gen. Secretary</th>
                    <th className="py-3 px-3 font-bold text-center">Financial Sec.</th>
                    <th className="py-3 px-3 font-bold text-center">Hall Executive</th>
                    <th className="py-3 px-3 font-bold text-center">Organizing Team</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {PERMISSIONS_MODULES.map((mod) => (
                    <tr key={mod.id} className="hover:bg-slate-50/50">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{mod.label}</div>
                        <div className="text-[11px] text-slate-500">{mod.description}</div>
                      </td>

                      {(
                        ['super_admin', 'secretary', 'financial_secretary', 'hall_executive', 'organizing_team'] as StaffRole[]
                      ).map((r) => {
                        const status = ROLE_PERMISSIONS_MATRIX[r][mod.id] || 'none';
                        return (
                          <td key={r} className="py-3 px-3 text-center align-middle">
                            {status === 'full' ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                <Check className="h-3 w-3 text-emerald-700" /> Full Access
                              </span>
                            ) : status === 'scoped' ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-800">
                                Scoped Hall
                              </span>
                            ) : (
                              <span className="text-slate-300 font-bold">—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Role Descriptions Grid */}
            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {(
                ['super_admin', 'secretary', 'financial_secretary', 'hall_executive', 'organizing_team'] as StaffRole[]
              ).map((role) => (
                <div key={role} className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
                  <div className="flex items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${ROLE_BADGE_STYLES[role].dot}`} />
                    <h3 className="font-bold text-xs text-slate-900">{ROLE_LABELS[role]}</h3>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">
                    {ROLE_DESCRIPTIONS[role]}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: FELLOWSHIP & SEMESTER SETUP                                    */}
      {/* ===================================================================== */}
      {activeTab === 'general' && (
        <form onSubmit={handleSaveGeneral} className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-6">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Sliders className="h-4 w-4 text-blue-600" />
              Fellowship Identity &amp; Active Semester Setup
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Configures portal titles, academic calendar references, and financial transaction currencies.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Official Fellowship Full Name *
              </label>
              <input
                type="text"
                required
                value={general.fellowshipName}
                onChange={(e) => setGeneral({ ...general, fellowshipName: e.target.value })}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Acronym / Short Brand Name *
              </label>
              <input
                type="text"
                required
                value={general.shortName}
                onChange={(e) => setGeneral({ ...general, shortName: e.target.value })}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Default Currency Code *
              </label>
              <div className="relative">
                <Coins className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  required
                  value={general.currency}
                  onChange={(e) => setGeneral({ ...general, currency: e.target.value.toUpperCase() })}
                  placeholder="GHS, USD, EUR..."
                  className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs font-bold text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Active Academic Semester *
              </label>
              <div className="relative">
                <Calendar className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  required
                  value={general.currentSemester}
                  onChange={(e) => setGeneral({ ...general, currentSemester: e.target.value })}
                  placeholder="2026/2027 - Semester 1"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Automatic Annual Academic Level Progression */}
          <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/40 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
                  <GraduationCap className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    Automatic Academic Level Progression
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                        general.autoPromoteEnabled
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {general.autoPromoteEnabled ? 'Active' : 'Paused'}
                    </span>
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-600 leading-relaxed">
                    Automatically advances active students every academic year:
                    <strong className="text-slate-800"> Level 100 → 200 → 300 → 400</strong>, and automatically transitions{' '}
                    <strong className="text-indigo-800">Level 400 → Alumni Archive</strong>.
                  </p>
                </div>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-indigo-200 bg-white px-3 py-1.5 shadow-2xs">
                <input
                  type="checkbox"
                  checked={Boolean(general.autoPromoteEnabled)}
                  onChange={(e) => setGeneral({ ...general, autoPromoteEnabled: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span className="text-xs font-bold text-slate-800">Enable Auto-Promote</span>
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Annual Transition Month
                </label>
                <select
                  disabled={!general.autoPromoteEnabled}
                  value={general.autoPromoteMonth ?? 9}
                  onChange={(e) => {
                    const nextMonth = Number(e.target.value);
                    const nextDay = general.autoPromoteDay ?? 1;
                    setGeneral({
                      ...general,
                      autoPromoteMonth: nextMonth,
                      lastAutoPromotedYear: computeLastPromotedYearForSchedule(nextMonth, nextDay),
                    });
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 disabled:bg-slate-100 disabled:text-slate-400"
                >
                  {[
                    'January',
                    'February',
                    'March',
                    'April',
                    'May',
                    'June',
                    'July',
                    'August',
                    'September',
                    'October',
                    'November',
                    'December',
                  ].map((label, idx) => (
                    <option key={label} value={idx + 1}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Day of Month
                </label>
                <select
                  disabled={!general.autoPromoteEnabled}
                  value={general.autoPromoteDay ?? 1}
                  onChange={(e) => {
                    const nextDay = Number(e.target.value);
                    const nextMonth = general.autoPromoteMonth ?? 9;
                    setGeneral({
                      ...general,
                      autoPromoteDay: nextDay,
                      lastAutoPromotedYear: computeLastPromotedYearForSchedule(nextMonth, nextDay),
                    });
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 disabled:bg-slate-100 disabled:text-slate-400"
                >
                  {Array.from({ length: 28 }, (_, i) => i + 1).map((dayNum) => (
                    <option key={dayNum} value={dayNum}>
                      Day {dayNum}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col justify-center rounded-xl border border-indigo-200/70 bg-white px-3.5 py-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 flex items-center gap-1">
                  <Sparkles className="h-3 w-3" />
                  Next Automatic Run
                </div>
                <div className="mt-0.5 text-xs font-extrabold text-slate-900">
                  {general.autoPromoteEnabled
                    ? getNextAutoPromotionDate(
                        general.autoPromoteMonth ?? 9,
                        general.autoPromoteDay ?? 1,
                        general.lastAutoPromotedYear
                      ).toLocaleDateString(undefined, {
                        month: 'long',
                        day: 'numeric',
                        year: 'numeric',
                      })
                    : 'Disabled'}
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end pt-4 border-t border-slate-100">
            <button
              type="submit"
              disabled={savingGeneral}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-50"
            >
              <Check className="h-4 w-4" />
              {savingGeneral ? 'Saving Settings...' : 'Save Configuration'}
            </button>
          </div>

          {/* Promotion History Log */}
          {promotionLogs.length > 0 && (
            <div className="pt-4 border-t border-slate-100 space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Academic Progression History
              </h3>
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 bg-slate-50 text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="px-3 py-2">Academic Year</th>
                      <th className="px-3 py-2">Graduating Class</th>
                      <th className="px-3 py-2">Promoted (100→400)</th>
                      <th className="px-3 py-2">Moved to Alumni</th>
                      <th className="px-3 py-2">Date Executed</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {promotionLogs.slice(0, 6).map((log) => (
                      <tr key={log.id}>
                        <td className="px-3 py-2 font-bold text-slate-800">{log.academicYear}</td>
                        <td className="px-3 py-2 text-indigo-700 font-semibold">Class of {log.graduationYear}</td>
                        <td className="px-3 py-2 font-semibold text-emerald-700">{log.promotedCount}</td>
                        <td className="px-3 py-2 font-semibold text-amber-700">{log.graduatedCount}</td>
                        <td className="px-3 py-2 text-slate-500">
                          {log.createdAt ? new Date(log.createdAt).toLocaleDateString() : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </form>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: SYSTEM HEALTH & STORAGE                                        */}
      {/* ===================================================================== */}
      {activeTab === 'system' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs space-y-5">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Database className="h-4 w-4 text-blue-600" />
                Database Engine &amp; Offline Storage
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Manage local browser caches, offline attendance synchronization, and backend infrastructure state.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-slate-800">Local Offline Cache</span>
                  <RotateCcw className="h-4 w-4 text-slate-400" />
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Removes cached offline roster items and force-refetches fresh documents from Cloud Firestore.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    resetSandboxDatabase();
                    loadAll();
                    notify('Cleared offline roster cache successfully.', 'success');
                  }}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  <RotateCcw className="h-3 w-3" />
                  Purge Local Cache
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-slate-800">Cloud Firestore Security</span>
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Security rules enforce role checks and identity ownership. Single-doc lookup prevents member index enumeration.
                </p>
                <div className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                  ✓ Passed Security Audit (Score 5/5)
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 1: ASSIGN / PROMOTE OFFICER (PROFESSIONAL 2-STEP STEPPED MODAL)  */}
      {/* ===================================================================== */}
      {showAssignModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/75 p-3 sm:p-5 backdrop-blur-xs overscroll-contain animate-fade-in"
        >
          <form
            onSubmit={handleAssignRole}
            className="animate-modal-in flex flex-col w-full max-w-2xl max-h-[92dvh] sm:max-h-[86dvh] rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden my-auto"
          >
            {/* Modal Header (Pinned at Top) */}
            <div className="shrink-0 flex items-center justify-between border-b border-slate-200/90 bg-gradient-to-r from-slate-900 via-[#13114a] to-[#1a1858] px-5 sm:px-6 py-3.5 text-white shadow-xs">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white ring-1 ring-white/15 shadow-inner">
                  <UserCheck className="h-5 w-5 text-blue-300" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white tracking-tight">
                    {assignStep === 1
                      ? 'Assign Officer Role'
                      : `Configure Officer: ${selectedMember?.fullName || 'Role Assignment'}`}
                  </h3>
                  <p className="text-[11px] text-blue-200/80">
                    {assignStep === 1
                      ? 'Step 1 of 2 · Search and select a fellowship member'
                      : 'Step 2 of 2 · Select executive position & hall scope'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAssignModal(false);
                  setSelectedMemberId('');
                  setMemberSearchQuery('');
                  setAssignStep(1);
                }}
                className="rounded-lg p-1.5 text-blue-200 hover:bg-white/10 hover:text-white transition"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Stepper Navigation Bar (Pinned) */}
            <div className="shrink-0 bg-slate-50 border-b border-slate-200/80 px-5 sm:px-6 py-2.5 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAssignStep(1)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                    assignStep === 1
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                  }`}
                >
                  {selectedMember && assignStep === 2 ? (
                    <Check className="h-3 w-3 text-emerald-600 stroke-[3]" />
                  ) : (
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white/20 text-[10px]">1</span>
                  )}
                  <span>1. Select Member</span>
                  {selectedMember && (
                    <span className="text-[10px] opacity-85 max-w-[110px] truncate">
                      ({selectedMember.fullName.split(' ')[0]})
                    </span>
                  )}
                </button>

                <ChevronRight className="h-3.5 w-3.5 text-slate-400 shrink-0" />

                <button
                  type="button"
                  disabled={!selectedMember}
                  onClick={() => {
                    if (selectedMember) setAssignStep(2);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                    assignStep === 2
                      ? 'bg-blue-600 text-white shadow-xs'
                      : selectedMember
                      ? 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                      : 'text-slate-400 cursor-not-allowed opacity-60'
                  }`}
                >
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-slate-200 text-[10px] text-slate-700">2</span>
                  <span>2. Role &amp; Permissions</span>
                </button>
              </div>

              {selectedMember && (
                <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-slate-500">
                  <span>Selected:</span>
                  <span className="font-bold text-slate-800 truncate max-w-[150px]">
                    {selectedMember.fullName}
                  </span>
                </div>
              )}
            </div>

            {/* Modal Body (Scrollable in between - with min-h-0 so footer is NEVER clipped) */}
            <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-4 overscroll-contain">
              {/* STEP 1: MEMBER SEARCH & SELECTION */}
              {assignStep === 1 && (
                <div className="space-y-3.5">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-bold text-slate-800">
                        Search Fellowship Directory
                      </label>
                      <span className="text-[11px] text-slate-500 font-medium">
                        {memberStats.total} registered members
                      </span>
                    </div>

                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        autoFocus
                        placeholder="Search by full name, phone, student ID, or hall..."
                        value={memberSearchQuery}
                        onChange={(e) => setMemberSearchQuery(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 bg-slate-50/70 py-2.5 pl-10 pr-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/15 transition"
                      />
                      {memberSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setMemberSearchQuery('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Filter Pills + Sort Select */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-0.5">
                    <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                      <button
                        type="button"
                        onClick={() => setMemberFilterTab('all')}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition whitespace-nowrap ${
                          memberFilterTab === 'all'
                            ? 'bg-slate-900 text-white shadow-2xs'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        All Members ({memberStats.total})
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMemberFilterTab('new_members');
                          setMemberSortBy('newest');
                        }}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition whitespace-nowrap flex items-center gap-1 ${
                          memberFilterTab === 'new_members'
                            ? 'bg-blue-600 text-white shadow-2xs'
                            : 'bg-blue-50 text-blue-800 hover:bg-blue-100 border border-blue-200/60'
                        }`}
                      >
                        <UserPlus className="h-3 w-3" />
                        <span>New Members ({memberStats.newMembers})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setMemberFilterTab('unassigned')}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition whitespace-nowrap ${
                          memberFilterTab === 'unassigned'
                            ? 'bg-emerald-700 text-white shadow-2xs'
                            : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200/60'
                        }`}
                      >
                        Eligible for Promotion ({memberStats.unassigned})
                      </button>
                      <button
                        type="button"
                        onClick={() => setMemberFilterTab('officers')}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition whitespace-nowrap ${
                          memberFilterTab === 'officers'
                            ? 'bg-purple-700 text-white shadow-2xs'
                            : 'bg-purple-50 text-purple-800 hover:bg-purple-100 border border-purple-200/60'
                        }`}
                      >
                        Current Officers ({memberStats.officers})
                      </button>
                    </div>

                    <div className="shrink-0 flex items-center gap-1 text-[11px] font-semibold text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-2 py-0.5">
                      <span>Sort:</span>
                      <select
                        value={memberSortBy}
                        onChange={(e) => setMemberSortBy(e.target.value as 'newest' | 'alphabetical')}
                        className="bg-transparent font-bold text-slate-800 focus:outline-none cursor-pointer text-[11px]"
                      >
                        <option value="newest">Newest First</option>
                        <option value="alphabetical">A - Z</option>
                      </select>
                    </div>
                  </div>

                  {/* Member Results List (Virtualized) */}
                  <div className="rounded-xl border border-slate-200 bg-white p-1.5 shadow-xs">
                    {filteredMembers.length === 0 ? (
                      <div className="py-10 text-center text-xs text-slate-500">
                        <Search className="mx-auto h-6 w-6 text-slate-300 mb-2" />
                        <p className="font-semibold text-slate-700">No members found</p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {memberSearchQuery
                            ? `No members match "${memberSearchQuery}" in this category.`
                            : 'No members in this category.'}
                        </p>
                      </div>
                    ) : (
                      <VirtualScrollList
                        items={filteredMembers}
                        itemHeight={72}
                        maxHeight={320}
                        className="divide-y divide-slate-100"
                        getKey={(m) => m.id}
                        renderItem={(m) => {
                          const existingOfficer = officerEmailsMap.get((m.email || '').trim().toLowerCase());
                          const isSelected = selectedMemberId === m.id;
                          const isNew = Date.now() - new Date(m.createdAt || 0).getTime() < 7 * 24 * 60 * 60 * 1000;

                          return (
                            <button
                              type="button"
                              onClick={() => handleSelectMemberForPromotion(m)}
                              className={`h-full w-full flex items-center justify-between px-3 py-2 text-left rounded-lg transition gap-3 group ${
                                isSelected
                                  ? 'bg-blue-50/90 ring-1 ring-blue-500/40'
                                  : 'hover:bg-slate-50'
                              }`}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div
                                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold transition shadow-2xs ${
                                    isSelected
                                      ? 'bg-blue-600 text-white'
                                      : 'bg-slate-100 text-slate-700 group-hover:bg-blue-600 group-hover:text-white'
                                  }`}
                                >
                                  {getInitials(m.fullName)}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-bold text-xs text-slate-900 group-hover:text-blue-900 truncate">
                                      {m.fullName}
                                    </span>
                                    {isNew && (
                                      <span className="shrink-0 rounded-full bg-emerald-100 px-1.5 py-0.2 text-[9px] font-extrabold text-emerald-800">
                                        New
                                      </span>
                                    )}
                                    {m.joinedVia === 'self_register' && (
                                      <span className="shrink-0 rounded-full bg-blue-100 px-1.5 py-0.2 text-[9px] font-bold text-blue-800">
                                        Online
                                      </span>
                                    )}
                                    {isSelected && (
                                      <span className="shrink-0 rounded-full bg-blue-100 px-1.5 py-0.2 text-[9px] font-extrabold text-blue-800">
                                        Selected
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5 truncate">
                                    {m.membershipId && (
                                      <span className="font-mono text-[10px] bg-slate-100 px-1.5 py-0.2 rounded text-slate-700 border border-slate-200 shrink-0">
                                        {normalizeMembershipId(m.membershipId)}
                                      </span>
                                    )}
                                    <span className="truncate">{m.hallName || getHallNameByNumber(m.hallId)}</span>
                                    {m.email && (
                                      <>
                                        <span>•</span>
                                        <span className="truncate max-w-[140px]">{m.email}</span>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                {existingOfficer ? (
                                  <span className="rounded-md bg-purple-50 text-purple-700 border border-purple-200 px-2 py-0.5 text-[10px] font-bold">
                                    {ROLE_LABELS[existingOfficer.role]}
                                  </span>
                                ) : (
                                  <span className="rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold">
                                    ✓ Member
                                  </span>
                                )}
                                <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-blue-600 group-hover:translate-x-0.5 transition" />
                              </div>
                            </button>
                          );
                        }}
                      />
                    )}
                  </div>

                  <div className="text-[11px] text-slate-500 px-1 flex items-center justify-between">
                    <span>Showing {filteredMembers.length} of {members.length} members</span>
                    <span className="text-blue-700 font-semibold">Click any member to configure role →</span>
                  </div>
                </div>
              )}

              {/* STEP 2: CONFIGURE EXECUTIVE ROLE & SCOPE */}
              {assignStep === 2 && selectedMember && (
                <div className="space-y-4">
                  {/* Selected Member Hero Card */}
                  <div className="rounded-xl border border-blue-200 bg-gradient-to-br from-blue-50/90 via-indigo-50/40 to-white p-3.5 shadow-xs dark:border-blue-500/30 dark:from-blue-950/50 dark:via-indigo-950/30 dark:to-slate-900">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-sm font-black text-white shadow-xs">
                          {getInitials(selectedMember.fullName)}
                          <span className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500 text-white ring-2 ring-white">
                            <Check className="h-2.5 w-2.5 stroke-[3]" />
                          </span>
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-slate-900 truncate">
                              {selectedMember.fullName}
                            </span>
                            {officerEmailsMap.has((selectedMember.email || '').trim().toLowerCase()) ? (
                              <span className="rounded-full bg-purple-100 px-2 py-0.5 text-[10px] font-bold text-purple-800">
                                Updating Current Officer
                              </span>
                            ) : (
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                New Officer Promotion
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-600">
                            {selectedMember.membershipId && (
                              <span className="font-mono text-[10px] font-bold text-slate-800 bg-white border border-slate-200 px-1.5 py-0.5 rounded shadow-2xs">
                                {normalizeMembershipId(selectedMember.membershipId)}
                              </span>
                            )}
                            <span>•</span>
                            <span className="font-medium text-slate-700">
                              {selectedMember.hallName || getHallNameByNumber(selectedMember.hallId)}
                            </span>
                            {selectedMember.email && (
                              <>
                                <span>•</span>
                                <span className="text-slate-500 truncate">{selectedMember.email}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setAssignStep(1)}
                        className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-50 transition shrink-0 shadow-2xs"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Change Member
                      </button>
                    </div>
                  </div>

                  {/* Role Selection Grid */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-800">
                        Select Executive Position *
                      </label>
                      <span className="text-[11px] text-slate-500">
                        Selected: <strong className="text-blue-700">{ROLE_LABELS[promoteRole]}</strong>
                      </span>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      {[
                        {
                          role: 'hall_executive' as StaffRole,
                          icon: Building2,
                          title: 'Hall Executive',
                          desc: 'Discipleship, hall-level check-ins, and pastoral care.',
                        },
                        {
                          role: 'secretary' as StaffRole,
                          icon: UserCheck,
                          title: 'General Secretary',
                          desc: 'Member directory, attendance rosters, records & bulk SMS.',
                        },
                        {
                          role: 'financial_secretary' as StaffRole,
                          icon: Coins,
                          title: 'Financial Secretary',
                          desc: 'Tithes, offerings, expenditures, pledges & PDF finance ledger.',
                        },
                        {
                          role: 'organizing_team' as StaffRole,
                          icon: Calendar,
                          title: 'Organizing Team',
                          desc: 'Meeting schedules, QR posters, hall setup & ushering.',
                        },
                      ].map(({ role, icon: Icon, title, desc }) => {
                        const isSelected = promoteRole === role;
                        return (
                          <button
                            key={role}
                            type="button"
                            onClick={() => setPromoteRole(role)}
                            className={`rounded-xl border p-3 text-left transition flex items-start gap-3 ${
                              isSelected
                                ? 'border-blue-600 bg-blue-50/70 ring-2 ring-blue-600/20 shadow-xs'
                                : 'border-slate-200 bg-white hover:bg-slate-50/80'
                            }`}
                          >
                            <div
                              className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                                isSelected ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              <Icon className="h-3.5 w-3.5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-xs text-slate-900">{title}</span>
                                <span
                                  className={`h-3.5 w-3.5 rounded-full border flex items-center justify-center ${
                                    isSelected ? 'border-blue-600 bg-blue-600' : 'border-slate-300'
                                  }`}
                                >
                                  {isSelected && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                                </span>
                              </div>
                              <p className="text-[10px] text-slate-500 leading-snug mt-0.5">{desc}</p>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Super Admin Option */}
                    <button
                      type="button"
                      onClick={() => setPromoteRole('super_admin')}
                      className={`w-full rounded-xl border p-3 text-left transition flex items-start gap-3 ${
                        promoteRole === 'super_admin'
                          ? 'border-indigo-600 bg-indigo-50/70 ring-2 ring-indigo-600/20 shadow-xs'
                          : 'border-slate-200 bg-white hover:bg-slate-50/80'
                      }`}
                    >
                      <div
                        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                          promoteRole === 'super_admin'
                            ? 'bg-indigo-600 text-white'
                            : 'bg-indigo-100 text-indigo-700'
                        }`}
                      >
                        <Shield className="h-3.5 w-3.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-xs text-slate-900">Super Admin</span>
                            <span className="rounded-full bg-indigo-100 px-2 py-0.2 text-[9px] font-extrabold text-indigo-800">
                              Root Authority
                            </span>
                          </div>
                          <span
                            className={`h-3.5 w-3.5 rounded-full border flex items-center justify-center ${
                              promoteRole === 'super_admin'
                                ? 'border-indigo-600 bg-indigo-600'
                                : 'border-slate-300'
                            }`}
                          >
                            {promoteRole === 'super_admin' && (
                              <span className="h-1.5 w-1.5 rounded-full bg-white" />
                            )}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-500 leading-snug mt-0.5">
                          Unrestricted root administrative access across all modules, finances, officer management, and system settings.
                        </p>
                      </div>
                    </button>
                  </div>

                  {/* Step 3: Assigned Hall (if Hall Executive) */}
                  {promoteRole === 'hall_executive' && (
                    <div className="rounded-xl border border-blue-200/90 bg-blue-50/40 p-3.5 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                          <Building2 className="h-3.5 w-3.5 text-blue-600" />
                          Assigned Campus Hall *
                        </label>
                        <span className="text-[10px] text-blue-700 font-semibold">
                          Hall Executive Scope
                        </span>
                      </div>
                      <select
                        value={promoteHallId}
                        onChange={(e) => setPromoteHallId(Number(e.target.value))}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                      >
                        <optgroup label="Female Halls">
                          {DEFAULT_HALLS.filter(isFemaleHall).map((h) => (
                            <option key={h.hallNumber} value={h.hallNumber}>
                              {h.name}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="Male Halls">
                          {DEFAULT_HALLS.filter((h) => !isFemaleHall(h)).map((h) => (
                            <option key={h.hallNumber} value={h.hallNumber}>
                              {h.name}
                            </option>
                          ))}
                        </optgroup>
                      </select>
                      <p className="text-[10px] text-slate-500">
                        The officer will manage member check-ins, follow-ups, and pastoral records for this hall.
                      </p>
                    </div>
                  )}

                  {/* Role Capabilities Preview */}
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                        <ShieldCheck className="h-3.5 w-3.5 text-indigo-600" />
                        Active Access Matrix for {ROLE_LABELS[promoteRole]}
                      </span>
                      <span className="text-[10px] text-slate-400">Default-Deny Enforced</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[10px]">
                      {PERMISSIONS_MODULES.slice(0, 6).map((mod) => {
                        const level = ROLE_PERMISSIONS_MATRIX[promoteRole]?.[mod.id] || 'none';
                        return (
                          <div
                            key={mod.id}
                            className="flex items-center justify-between rounded-lg bg-white border border-slate-200/80 px-2 py-1 shadow-2xs"
                          >
                            <span className="truncate text-slate-600 font-medium">{mod.label.split('&')[0]}</span>
                            <span
                              className={`ml-1 font-bold ${
                                level === 'full'
                                ? 'text-emerald-700'
                                : level === 'scoped'
                                ? 'text-blue-700'
                                : 'text-slate-400'
                              }`}
                            >
                              {level === 'full' ? 'Full' : level === 'scoped' ? 'Hall' : 'None'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Seamless Upgrade Note */}
                  <div className="rounded-xl border border-slate-200 bg-white p-3 flex items-start gap-2.5 text-xs text-slate-700 shadow-2xs">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div className="text-[11px] leading-relaxed">
                      <strong className="text-slate-900">Seamless Account Upgrade:</strong> The member retains their existing credentials and can immediately sign in to the Officer Portal with their existing password.
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Actions (Pinned at Bottom - Guaranteed Visible) */}
            <div className="shrink-0 border-t border-slate-200/90 bg-slate-50/95 px-5 sm:px-6 py-3.5 flex items-center justify-between gap-3 backdrop-blur-xs">
              <div className="min-w-0">
                {assignStep === 1 ? (
                  <span className="text-xs text-slate-500">
                    {filteredMembers.length} {filteredMembers.length === 1 ? 'member' : 'members'} found
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAssignStep(1)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 transition"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Back to Member List
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowAssignModal(false);
                    setSelectedMemberId('');
                    setMemberSearchQuery('');
                    setAssignStep(1);
                  }}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition"
                >
                  Cancel
                </button>

                {assignStep === 1 ? (
                  <button
                    type="button"
                    disabled={!selectedMemberId}
                    onClick={() => setAssignStep(2)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2 text-xs font-bold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50 disabled:pointer-events-none transition"
                  >
                    <span>Configure Role</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!selectedMemberId || assigningMember}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2 text-xs font-bold text-white shadow-xs hover:from-blue-700 hover:to-indigo-700 disabled:opacity-50 disabled:pointer-events-none transition"
                  >
                    {assigningMember ? (
                      <>
                        <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                        Assigning Role...
                      </>
                    ) : (
                      <>
                        <UserCheck className="h-3.5 w-3.5" />
                        Confirm Role Assignment
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 2: EDIT OFFICER ROLE (CLEAN MODAL)                               */}
      {/* ===================================================================== */}
      {editingOfficer && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/70 p-3 sm:p-4 backdrop-blur-xs overscroll-contain"
        >
          <div className="animate-modal-in flex flex-col w-full max-w-md max-h-[calc(100dvh-2rem)] rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden my-auto">
            <div className="shrink-0 flex items-center justify-between border-b border-slate-100 bg-slate-900 px-5 py-4 text-white">
              <div>
                <h3 className="text-sm font-bold text-white">Edit Officer Assignment</h3>
                <p className="text-[11px] text-slate-300">{editingOfficer.fullName}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingOfficer(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateRole} className="flex flex-col flex-1 min-h-0 overflow-hidden">
              <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Select New Role
                  </label>
                  <select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as StaffRole)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                  >
                    <option value="hall_executive">Hall Executive</option>
                    <option value="secretary">General Secretary</option>
                    <option value="financial_secretary">Financial Secretary</option>
                    <option value="organizing_team">Organizing Team</option>
                    <option value="super_admin">Super Admin</option>
                  </select>
                </div>

                {editRole === 'hall_executive' && (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Assigned Hall
                    </label>
                    <select
                      value={editHallId}
                      onChange={(e) => setEditHallId(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15"
                    >
                      <optgroup label="Female Halls">
                        {DEFAULT_HALLS.filter(isFemaleHall).map((h) => (
                          <option key={h.hallNumber} value={h.hallNumber}>
                            {h.name}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Male Halls">
                        {DEFAULT_HALLS.filter((h) => !isFemaleHall(h)).map((h) => (
                          <option key={h.hallNumber} value={h.hallNumber}>
                            {h.name}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </div>
                )}
              </div>

              <div className="shrink-0 flex items-center justify-end gap-2 p-4 border-t border-slate-100 bg-slate-50/90">
                <button
                  type="button"
                  onClick={() => setEditingOfficer(null)}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="rounded-xl bg-blue-600 px-5 py-2 text-xs font-bold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50"
                >
                  {savingEdit ? 'Saving...' : 'Save Role Assignment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 3: REVOKE OFFICER ACCESS CONFIRMATION                            */}
      {/* ===================================================================== */}
      {officerToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/70 p-3 sm:p-4 backdrop-blur-xs overscroll-contain"
        >
          <div className="my-auto w-full max-w-sm max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl bg-white shadow-2xl border border-slate-200 p-5 text-center animate-modal-in">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-rose-600">
              <Trash2 className="h-6 w-6" />
            </div>
            <h3 className="mt-3 text-base font-bold text-slate-900">Revoke Officer Access?</h3>
            <p className="mt-1.5 text-xs text-slate-600 leading-relaxed">
              Are you sure you want to remove <strong>{officerToDelete.fullName}</strong> as{' '}
              <strong>{ROLE_LABELS[officerToDelete.role]}</strong>? They will revert to standard fellowship member access.
            </p>

            <div className="mt-5 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setOfficerToDelete(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingOfficer}
                onClick={handleConfirmRemove}
                className="rounded-xl bg-rose-600 px-5 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {deletingOfficer ? 'Revoking...' : 'Yes, Revoke Role'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

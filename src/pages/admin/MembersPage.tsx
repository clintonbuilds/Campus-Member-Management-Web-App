import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  ArrowUpDown,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  FileSpreadsheet,
  Globe,
  GraduationCap,
  HeartHandshake,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  downloadMemberImportTemplateCsv,
  downloadMemberImportTemplateExcel,
  exportAlumniToCsv,
  exportFirstTimersToCsv,
  exportMembersToExcel,
} from '../../lib/exportReports';
import {
  addAlumni,
  backfillMissingMembershipIds,
  bulkImportMembers,
  bulkPromoteMembers,
  bulkReversePromoteMembers,
  computeLastPromotedYearForSchedule,
  convertFirstTimerToMember,
  createMember,
  deleteMember,
  demoteSingleMember,
  fetchAlumni,
  fetchFirstTimers,
  fetchGeneralSettings,
  fetchHalls,
  fetchMembers,
  fetchPromotionLogs,
  getNextAutoPromotionDate,
  normalizeMembershipId,
  promoteSingleMember,
  restoreAlumniToMember,
  subscribeToMembers,
  updateFirstTimerStatus,
  updateGeneralSettings,
  updateMember,
} from '../../lib/dataService';
import {
  parseSpreadsheetFile,
  SpreadsheetParseResult,
} from '../../lib/spreadsheetImport';
import { DEFAULT_HALLS, getHallNameByNumber, isFemaleHall } from '../../lib/seedData';
import {
  AcademicLevel,
  AlumniDoc,
  FirstTimerDoc,
  GeneralSettingsDoc,
  HallDoc,
  MemberDoc,
  PromotionLogDoc,
} from '../../types/aposa';
import { ToastBanner } from '../../components/ToastBanner';
import { StatCard } from '../../components/StatCard';
import { WindowedListFooter } from '../../components/WindowedListFooter';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';
import { useWindowedItems } from '../../hooks/useWindowedItems';

function formatJoinedDate(isoString?: string): string {
  if (!isoString) return '—';
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return '—';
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
    return '—';
  }
}

type TabMode = 'members' | 'first-timers' | 'alumni';

export function MembersPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as TabMode) || 'members';

  const [tab, setTab] = useState<TabMode>(initialTab);
  const [halls, setHalls] = useState<HallDoc[]>(DEFAULT_HALLS);
  const [members, setMembers] = useState<MemberDoc[]>([]);
  const [firstTimers, setFirstTimers] = useState<FirstTimerDoc[]>([]);
  const [alumni, setAlumni] = useState<AlumniDoc[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState(() => searchParams.get('search') || '');
  const [hallFilter, setHallFilter] = useState<number | 'all'>('all');
  const [levelFilter, setLevelFilter] = useState<AcademicLevel | 'all'>('all');
  const [sortBy, setSortBy] = useState<'alphabetical' | 'newest'>(() => {
    return searchParams.get('sort') === 'newest' ? 'newest' : 'alphabetical';
  });
  const [sourceFilter, setSourceFilter] = useState<
    'all' | 'new_recent' | 'self_register' | 'first_timer_conversion' | 'admin'
  >('all');

  // Add / Edit Member modal
  const [showMemberModal, setShowMemberModal] = useState(false);
  const [editingMember, setEditingMember] = useState<MemberDoc | null>(null);
  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formLevel, setFormLevel] = useState<AcademicLevel | 'alumni'>(100);
  const [formHallId, setFormHallId] = useState<number>(1);
  const [formProgram, setFormProgram] = useState('');
  const [formDob, setFormDob] = useState('');
  const [formError, setFormError] = useState('');
  const [savingMember, setSavingMember] = useState(false);

  // Add Alumni modal state
  const [showAddAlumniModal, setShowAddAlumniModal] = useState(false);
  const [alumniName, setAlumniName] = useState('');
  const [alumniPhone, setAlumniPhone] = useState('');
  const [alumniEmail, setAlumniEmail] = useState('');
  const [alumniHallId, setAlumniHallId] = useState<number>(1);
  const [alumniGradYear, setAlumniGradYear] = useState<number>(() => new Date().getFullYear());
  const [alumniProgram, setAlumniProgram] = useState('');
  const [alumniDob, setAlumniDob] = useState('');
  const [alumniError, setAlumniError] = useState('');
  const [savingAlumni, setSavingAlumni] = useState(false);

  // Spreadsheet Import state
  const [showImportModal, setShowImportModal] = useState(false);
  const [parsingSpreadsheet, setParsingSpreadsheet] = useState(false);
  const [parseResult, setParseResult] = useState<SpreadsheetParseResult | null>(null);
  const [parseError, setParseError] = useState('');
  const [defaultImportHallId, setDefaultImportHallId] = useState<number>(1);
  const [defaultImportLevel, setDefaultImportLevel] = useState<AcademicLevel>(100);
  const [previewFilter, setPreviewFilter] = useState<'all' | 'valid' | 'invalid'>('all');
  const [importingMembers, setImportingMembers] = useState(false);
  const [importProgress, setImportProgress] = useState<{
    current: number;
    total: number;
    currentName: string;
  } | null>(null);
  const [importSummary, setImportSummary] = useState<{
    successCount: number;
    failureCount: number;
    errors: { row: number; name: string; error: string }[];
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Member Deletion state
  const [memberToDelete, setMemberToDelete] = useState<MemberDoc | null>(null);
  const [deletingMember, setDeletingMember] = useState(false);

  // Individual Member Level Promotion / Graduation / Demotion state
  const [memberToPromote, setMemberToPromote] = useState<MemberDoc | null>(null);
  const [singleGradYear, setSingleGradYear] = useState<number>(() => new Date().getFullYear());
  const [promotingSingle, setPromotingSingle] = useState(false);
  const [memberToDemote, setMemberToDemote] = useState<MemberDoc | null>(null);
  const [demotingSingle, setDemotingSingle] = useState(false);
  const [alumniToRestore, setAlumniToRestore] = useState<AlumniDoc | null>(null);
  const [restoringAlumni, setRestoringAlumni] = useState(false);

  // Auto & Bulk Promotion / Reverse modal
  const [showPromoteModal, setShowPromoteModal] = useState(false);
  const [promoteModalTab, setPromoteModalTab] = useState<'auto' | 'manual' | 'reverse'>('auto');
  const [generalSettings, setGeneralSettings] = useState<GeneralSettingsDoc | null>(null);
  const [autoEnabled, setAutoEnabled] = useState(true);
  const [autoMonth, setAutoMonth] = useState(9);
  const [autoDay, setAutoDay] = useState(1);
  const [savingAutoSchedule, setSavingAutoSchedule] = useState(false);
  const [promotionLogs, setPromotionLogs] = useState<PromotionLogDoc[]>([]);
  const [academicYear, setAcademicYear] = useState(() => {
    const yr = new Date().getFullYear();
    return `${yr}/${yr + 1}`;
  });
  const [graduationYear, setGraduationYear] = useState(() => new Date().getFullYear());
  const [promoting, setPromoting] = useState(false);
  const [reverseIncludeAlumni, setReverseIncludeAlumni] = useState(true);
  const [reverseGradYear, setReverseGradYear] = useState(() => new Date().getFullYear());
  const [reversing, setReversing] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) window.clearTimeout(copiedTimerRef.current);
    };
  }, []);

  const handleCopyId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      if (copiedTimerRef.current) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard write error
    }
  };

  const loadAll = async (options?: { includeMembers?: boolean }) => {
    if (!user) return;
    const includeMembers = options?.includeMembers ?? true;
    setLoading(true);
    try {
      const [hList, mList, ftList, aList, genSettings, logsList] = await Promise.all([
        fetchHalls(),
        includeMembers ? fetchMembers(user.role, user.hallId) : Promise.resolve<MemberDoc[] | null>(null),
        fetchFirstTimers(user.role, user.hallId),
        fetchAlumni(user.role, user.hallId),
        fetchGeneralSettings().catch(() => null),
        user.role === 'super_admin' || user.role === 'secretary'
          ? fetchPromotionLogs()
          : Promise.resolve([]),
      ]);
      setHalls(hList);
      if (mList !== null) setMembers(mList);
      setFirstTimers(ftList);
      setAlumni(aList);
      setPromotionLogs(logsList);
      if (genSettings) {
        setGeneralSettings(genSettings);
        setAutoEnabled(genSettings.autoPromoteEnabled ?? true);
        setAutoMonth(genSettings.autoPromoteMonth ?? 9);
        setAutoDay(genSettings.autoPromoteDay ?? 1);
      }
      if (user.role === 'hall_executive' && user.hallId) {
        setHallFilter(user.hallId);
        setFormHallId(user.hallId);
      }
      if (user.role !== 'member') {
        backfillMissingMembershipIds().catch((err) => {
          console.warn('Membership ID background backfill:', err);
        });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    void loadAll({ includeMembers: false });
    const unsub = subscribeToMembers(
      user.role,
      user.hallId,
      (liveMembers) => {
        setMembers(liveMembers);
      },
      (err) => {
        console.warn('Realtime members listener:', err);
      }
    );
    return () => unsub();
  }, [user]);

  useEffect(() => {
    if (
      !showMemberModal &&
      !showPromoteModal &&
      !showAddAlumniModal &&
      !showImportModal &&
      !memberToPromote &&
      !memberToDemote &&
      !alumniToRestore
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeMemberModal();
        if (!promoting && !savingAutoSchedule && !reversing) setShowPromoteModal(false);
        closeAddAlumniModal();
        if (!importingMembers) closeImportModal();
        if (!promotingSingle) setMemberToPromote(null);
        if (!demotingSingle) setMemberToDemote(null);
        if (!restoringAlumni) setAlumniToRestore(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showMemberModal,
    showPromoteModal,
    showAddAlumniModal,
    showImportModal,
    memberToPromote,
    memberToDemote,
    alumniToRestore,
    importingMembers,
    promoting,
    savingAutoSchedule,
    reversing,
    promotingSingle,
    demotingSingle,
    restoringAlumni,
  ]);

  useEffect(() => {
    const requestedTab = searchParams.get('tab') as TabMode | null;
    if (requestedTab === 'members' || requestedTab === 'first-timers' || requestedTab === 'alumni') {
      setTab(requestedTab);
    }
    const requestedSort = searchParams.get('sort');
    if (requestedSort === 'newest' || requestedSort === 'alphabetical') {
      setSortBy(requestedSort);
    }
    const requestedSearch = searchParams.get('search');
    if (requestedSearch) {
      setSearch(requestedSearch);
    }
    if (searchParams.get('action') === 'add' && user) {
      setTab('members');
      setEditingMember(null);
      setFormName('');
      setFormPhone('');
      setFormEmail('');
      setFormLevel(100);
      setFormHallId(user.role === 'hall_executive' && user.hallId ? user.hallId : 1);
      setFormProgram('');
      setFormDob('');
      setShowMemberModal(true);
    }
  }, [searchParams, user]);

  if (!user) return null;

  const isHallExec = user.role === 'hall_executive' && Boolean(user.hallId);
  const isSuperAdmin = user.role === 'super_admin';
  const canManageAlumni = user.role === 'super_admin' || user.role === 'secretary';

  const switchTab = (next: TabMode) => {
    setTab(next);
    setSearchParams({ tab: next });
  };

  const openAddAlumniModal = () => {
    setAlumniName('');
    setAlumniPhone('');
    setAlumniEmail('');
    setAlumniHallId(isHallExec && user.hallId ? user.hallId : 1);
    setAlumniGradYear(new Date().getFullYear());
    setAlumniProgram('');
    setAlumniDob('');
    setAlumniError('');
    setShowAddAlumniModal(true);
  };

  const closeAddAlumniModal = () => {
    setShowAddAlumniModal(false);
    setAlumniError('');
  };

  const handleSaveAlumni = async (e: FormEvent) => {
    e.preventDefault();
    setAlumniError('');
    setSavingAlumni(true);
    try {
      const effectiveHallId = isHallExec && user.hallId ? user.hallId : alumniHallId;
      const hallName =
        halls.find((h) => h.hallNumber === effectiveHallId)?.name ||
        getHallNameByNumber(effectiveHallId, halls);

      await addAlumni({
        fullName: alumniName,
        phone: alumniPhone,
        email: alumniEmail,
        hallId: effectiveHallId,
        hallName,
        graduationYear: Number(alumniGradYear),
        programOfStudy: alumniProgram,
        dateOfBirth: alumniDob,
        actorUid: user.uid,
      });

      closeAddAlumniModal();
      setStatusNotice({
        type: 'success',
        text: `Successfully added ${alumniName.trim()} to the Alumni Archive (Class of ${alumniGradYear}).`,
      });
      await loadAll();
    } catch (err) {
      setAlumniError(err instanceof Error ? err.message : 'Unable to add alumni record.');
    } finally {
      setSavingAlumni(false);
    }
  };

  const openImportModal = () => {
    setParseResult(null);
    setParseError('');
    setDefaultImportHallId(isHallExec && user.hallId ? user.hallId : 1);
    setDefaultImportLevel(100);
    setPreviewFilter('all');
    setImportProgress(null);
    setImportSummary(null);
    setShowImportModal(true);
  };

  const closeImportModal = () => {
    setShowImportModal(false);
    setParseResult(null);
    setParseError('');
    setImportProgress(null);
    setImportSummary(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleProcessFile = async (file: File, hallId?: number, level?: AcademicLevel) => {
    setParseError('');
    setParsingSpreadsheet(true);
    setParseResult(null);
    setImportSummary(null);
    try {
      const activeHall = hallId ?? (isHallExec && user.hallId ? user.hallId : defaultImportHallId);
      const activeLevel = level ?? defaultImportLevel;
      const res = await parseSpreadsheetFile(file, halls, activeHall, activeLevel);
      setParseResult(res);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Failed to parse spreadsheet file.');
    } finally {
      setParsingSpreadsheet(false);
    }
  };

  const handleExecuteImport = async () => {
    if (!parseResult || parseResult.validRows.length === 0) return;
    setImportingMembers(true);
    setImportProgress({ current: 0, total: parseResult.validRows.length, currentName: '' });
    setImportSummary(null);
    try {
      const recordsToImport = parseResult.validRows.map((r) => ({
        fullName: r.fullName,
        phone: r.phone,
        email: r.email,
        academicLevel: r.academicLevel,
        hallId: r.hallId,
        hallName: r.hallName,
        gender: r.gender,
        programOfStudy: r.programOfStudy,
        dateOfBirth: r.dateOfBirth,
        roomNumber: r.roomNumber,
      }));

      const res = await bulkImportMembers({
        records: recordsToImport,
        actorRole: user.role,
        actorHallId: user.hallId,
        onProgress: (p) => setImportProgress(p),
      });

      setImportSummary({
        successCount: res.successCount,
        failureCount: res.failureCount,
        errors: res.errors,
      });

      if (res.successCount > 0) {
        setStatusNotice({
          type: 'success',
          text: `Spreadsheet Import Complete: Successfully imported ${res.successCount} ${
            res.successCount === 1 ? 'member' : 'members'
          } into the Fellowship directory!`,
        });
        await loadAll();
      }
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Import failed unexpectedly.');
    } finally {
      setImportingMembers(false);
    }
  };

  const openAddModal = () => {
    setEditingMember(null);
    setFormName('');
    setFormPhone('');
    setFormEmail('');
    setFormLevel(100);
    setFormHallId(isHallExec && user.hallId ? user.hallId : 1);
    setFormProgram('');
    setFormDob('');
    setFormError('');
    setShowMemberModal(true);
  };

  const closeMemberModal = () => {
    setShowMemberModal(false);
    if (searchParams.get('action')) {
      const next = new URLSearchParams(searchParams);
      next.delete('action');
      setSearchParams(next, { replace: true });
    }
  };

  const openEditModal = (m: MemberDoc) => {
    setEditingMember(m);
    setFormName(m.fullName);
    setFormPhone(m.phone);
    setFormEmail(m.email);
    setFormLevel(m.academicLevel);
    setFormHallId(m.hallId);
    setFormProgram(m.programOfStudy || '');
    setFormDob(m.dateOfBirth || '');
    setFormError('');
    setShowMemberModal(true);
  };

  const handleSaveMember = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSavingMember(true);
    try {
      const effectiveHallId = isHallExec && user.hallId ? user.hallId : formHallId;
      const hallName =
        halls.find((h) => h.hallNumber === effectiveHallId)?.name ||
        getHallNameByNumber(effectiveHallId, halls);

      if (editingMember) {
        if (formLevel === 'alumni') {
          await promoteSingleMember({
            member: {
              ...editingMember,
              fullName: formName.trim() || editingMember.fullName,
              phone: formPhone.trim() || editingMember.phone,
              email: formEmail.trim(),
              academicLevel: 400,
              hallId: effectiveHallId,
              hallName,
              programOfStudy: formProgram,
              dateOfBirth: formDob,
            },
            actorRole: user.role,
            actorUid: user.uid,
            graduationYear: new Date().getFullYear(),
          });
          setStatusNotice({
            type: 'success',
            text: `${formName.trim() || editingMember.fullName} has been automatically transitioned into the Alumni Archive (Class of ${new Date().getFullYear()}).`,
          });
        } else {
          await updateMember(editingMember.id, {
            fullName: formName,
            phone: formPhone,
            email: formEmail,
            academicLevel: formLevel,
            hallId: effectiveHallId,
            hallName,
            roomNumber: '',
            programOfStudy: formProgram,
            dateOfBirth: formDob,
          });
        }
      } else {
        await createMember({
          fullName: formName,
          phone: formPhone,
          email: formEmail,
          academicLevel: formLevel === 'alumni' ? 400 : formLevel,
          hallId: effectiveHallId,
          hallName,
          roomNumber: '',
          programOfStudy: formProgram,
          dateOfBirth: formDob,
        });
      }
      closeMemberModal();
      await loadAll();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save member.');
    } finally {
      setSavingMember(false);
    }
  };

  const handleSaveAutoSchedule = async () => {
    if (!isSuperAdmin) return;
    setSavingAutoSchedule(true);
    try {
      const base: GeneralSettingsDoc = generalSettings || {
        fellowshipName: 'APOCASA — Campus Fellowship',
        shortName: 'APOCASA',
        currency: 'GHS',
        currentSemester: `${academicYear} - Semester 1`,
      };
      const updated: GeneralSettingsDoc = {
        ...base,
        autoPromoteEnabled: autoEnabled,
        autoPromoteMonth: autoMonth,
        autoPromoteDay: autoDay,
        lastAutoPromotedYear: computeLastPromotedYearForSchedule(autoMonth, autoDay),
      };
      await updateGeneralSettings(updated);
      setGeneralSettings(updated);
      const nextDate = getNextAutoPromotionDate(
        autoMonth,
        autoDay,
        updated.lastAutoPromotedYear
      ).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });
      setStatusNotice({
        type: 'success',
        text: autoEnabled
          ? `Automatic Annual Level Progression is ACTIVE. Next automatic progression: ${nextDate}.`
          : 'Automatic Annual Level Progression has been paused.',
      });
      setShowPromoteModal(false);
    } catch (err) {
      setStatusNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save automatic progression schedule.',
      });
    } finally {
      setSavingAutoSchedule(false);
    }
  };

  const handlePromoteSingleMember = async () => {
    if (!memberToPromote || !user) return;
    setPromotingSingle(true);
    setStatusNotice(null);
    try {
      const res = await promoteSingleMember({
        member: memberToPromote,
        actorRole: user.role,
        actorUid: user.uid,
        graduationYear: singleGradYear,
      });
      if (res.action === 'graduated') {
        setStatusNotice({
          type: 'success',
          text: `${memberToPromote.fullName} graduated from Level 400 and moved automatically into the Alumni Archive (Class of ${res.graduationYear}).`,
        });
      } else {
        setStatusNotice({
          type: 'success',
          text: `${memberToPromote.fullName} has been promoted from Level ${res.previousLevel} → Level ${res.nextLevel}.`,
        });
      }
      setMemberToPromote(null);
      await loadAll();
    } catch (err) {
      setStatusNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to promote member.',
      });
    } finally {
      setPromotingSingle(false);
    }
  };

  const handleDemoteSingleMember = async () => {
    if (!memberToDemote || !user) return;
    setDemotingSingle(true);
    setStatusNotice(null);
    try {
      const res = await demoteSingleMember({ member: memberToDemote });
      setStatusNotice({
        type: 'success',
        text: `${memberToDemote.fullName} has been reversed from Level ${res.previousLevel} → Level ${res.nextLevel}.`,
      });
      setMemberToDemote(null);
      await loadAll();
    } catch (err) {
      setStatusNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to reverse member level.',
      });
    } finally {
      setDemotingSingle(false);
    }
  };

  const handleRestoreAlumni = async () => {
    if (!alumniToRestore || !user) return;
    setRestoringAlumni(true);
    setStatusNotice(null);
    try {
      await restoreAlumniToMember({
        alumnus: alumniToRestore,
        actorRole: user.role,
      });
      setStatusNotice({
        type: 'success',
        text: `${alumniToRestore.fullName} has been restored from the Alumni Archive back to Active Members (Level 400).`,
      });
      setAlumniToRestore(null);
      await loadAll();
    } catch (err) {
      setStatusNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to restore alumnus to Level 400.',
      });
    } finally {
      setRestoringAlumni(false);
    }
  };

  const handleBulkReversePromote = async () => {
    setReversing(true);
    setStatusNotice(null);
    try {
      const res = await bulkReversePromoteMembers({
        academicYear,
        restoreGraduationYear: reverseIncludeAlumni ? reverseGradYear : null,
        actorUid: user.uid,
      });
      setStatusNotice({
        type: 'success',
        text: `Reverse Progression Complete: Moved ${res.demotedCount} members back a level (400→300→200→100)${
          reverseIncludeAlumni
            ? ` and restored ${res.restoredAlumniCount} Class of ${reverseGradYear} Alumni back to Level 400.`
            : '.'
        }`,
      });
      setShowPromoteModal(false);
      await loadAll();
    } catch (err) {
      setStatusNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to run reverse level progression.',
      });
    } finally {
      setReversing(false);
    }
  };

  const handleBulkPromote = async () => {
    setPromoting(true);
    try {
      const res = await bulkPromoteMembers({
        academicYear,
        graduationYear,
        actorUid: user.uid,
      });
      setStatusNotice({
        type: 'success',
        text: `Promoted ${res.promotedCount} members (100→200→300→400) and transitioned ${res.graduatedCount} Level 400 graduates into the Alumni archive.`,
      });
      setShowPromoteModal(false);
      await loadAll();
    } catch (err) {
      setStatusNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to run bulk promotion.',
      });
    } finally {
      setPromoting(false);
    }
  };

  const handleDeleteMember = async () => {
    if (!memberToDelete || !user || user.role !== 'super_admin') return;
    setDeletingMember(true);
    setStatusNotice(null);
    try {
      await deleteMember({
        memberId: memberToDelete.id,
        member: memberToDelete,
        actorRole: user.role,
        actorUid: user.uid,
        actorEmail: user.email,
      });
      setStatusNotice({
        type: 'success',
        text: `Successfully removed ${memberToDelete.fullName} (${normalizeMembershipId(memberToDelete.membershipId)}) from the Fellowship directory and Firebase Authentication.`,
      });
      setMemberToDelete(null);
      await loadAll();
    } catch (err) {
      setStatusNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to remove member. Please try again.',
      });
    } finally {
      setDeletingMember(false);
    }
  };

  const handleConvertFirstTimer = async (slip: FirstTimerDoc) => {
    try {
      await convertFirstTimerToMember(slip);
      await loadAll();
      setStatusNotice({
        type: 'success',
        text: `Converted ${slip.fullName} into an active member under ${slip.hallName}.`,
      });
    } catch (err) {
      setStatusNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to convert first-timer slip.',
      });
    }
  };

  const memberCounts = useMemo(() => {
    const fourteenDaysAgo = Date.now() - 14 * 24 * 60 * 60 * 1000;
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    let recentPast14Days = 0;
    let recentPast7Days = 0;
    let selfRegistered = 0;
    let ftConversions = 0;
    let adminAdded = 0;

    for (const m of members) {
      const time = new Date(m.createdAt || 0).getTime();
      if (time >= fourteenDaysAgo) recentPast14Days++;
      if (time >= sevenDaysAgo) recentPast7Days++;
      if (m.joinedVia === 'self_register') selfRegistered++;
      else if (m.joinedVia === 'first_timer_conversion') ftConversions++;
      else adminAdded++;
    }

    return {
      total: members.length,
      recentPast14Days,
      recentPast7Days,
      selfRegistered,
      ftConversions,
      adminAdded,
    };
  }, [members]);

  const debouncedSearch = useDebouncedValue(search, 180);
  const sevenDaysAgoMs = useMemo(
    () => Date.now() - 7 * 24 * 60 * 60 * 1000,
    [members]
  );

  const filteredMembers = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    const fourteenDaysAgo = Date.now() - 14 * 24 * 60 * 60 * 1000;

    return members
      .filter((m) => {
        const matchesQuery =
          !q ||
          m.fullName.toLowerCase().includes(q) ||
          m.phone.includes(q) ||
          m.email.toLowerCase().includes(q) ||
          (m.membershipId && m.membershipId.toLowerCase().includes(q));
        const matchesHall = hallFilter === 'all' || m.hallId === hallFilter;
        const matchesLevel = levelFilter === 'all' || m.academicLevel === levelFilter;

        let matchesSource = true;
        if (sourceFilter === 'new_recent') {
          matchesSource = new Date(m.createdAt || 0).getTime() >= fourteenDaysAgo;
        } else if (sourceFilter === 'self_register') {
          matchesSource = m.joinedVia === 'self_register';
        } else if (sourceFilter === 'first_timer_conversion') {
          matchesSource = m.joinedVia === 'first_timer_conversion';
        } else if (sourceFilter === 'admin') {
          matchesSource = m.joinedVia === 'admin' || !m.joinedVia;
        }

        return matchesQuery && matchesHall && matchesLevel && matchesSource;
      })
      .sort((a, b) => {
        if (sortBy === 'newest') {
          return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
        }
        return a.fullName.localeCompare(b.fullName);
      });
  }, [members, debouncedSearch, hallFilter, levelFilter, sourceFilter, sortBy]);

  const filteredFirstTimers = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return firstTimers.filter((f) => {
      const matchesQuery =
        !q || f.fullName.toLowerCase().includes(q) || f.phone.includes(q);
      const matchesHall = hallFilter === 'all' || f.hallId === hallFilter;
      return matchesQuery && matchesHall;
    });
  }, [firstTimers, debouncedSearch, hallFilter]);

  const filteredAlumni = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return alumni.filter((a) => {
      const matchesQuery =
        !q ||
        a.fullName.toLowerCase().includes(q) ||
        a.phone.includes(q) ||
        a.email.toLowerCase().includes(q) ||
        (a.membershipId && a.membershipId.toLowerCase().includes(q));
      const matchesHall = hallFilter === 'all' || a.hallId === hallFilter;
      return matchesQuery && matchesHall;
    });
  }, [alumni, debouncedSearch, hallFilter]);

  const membersWindow = useWindowedItems(filteredMembers, {
    initialCount: 30,
    step: 30,
    resetKey: `${tab}|${debouncedSearch}|${hallFilter}|${levelFilter}|${sourceFilter}|${sortBy}`,
  });

  const firstTimersWindow = useWindowedItems(filteredFirstTimers, {
    initialCount: 30,
    step: 30,
    resetKey: `${tab}|${debouncedSearch}|${hallFilter}`,
  });

  const alumniWindow = useWindowedItems(filteredAlumni, {
    initialCount: 30,
    step: 30,
    resetKey: `${tab}|${debouncedSearch}|${hallFilter}`,
  });

  return (
    <div className="mx-auto w-full min-w-0 max-w-full space-y-5 sm:space-y-6">
      <ToastBanner notice={statusNotice} onDismiss={() => setStatusNotice(null)} durationMs={4500} />

      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#0b1c48]">
            Members — Directory, First-Timers &amp; Alumni
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {isHallExec
              ? `Showing records strictly scoped to ${getHallNameByNumber(user.hallId, halls)}.`
              : 'Add and manage members across all 8 campus halls (Female & Male Halls), first-timer integration, and alumni lifecycle.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              if (tab === 'members') void exportMembersToExcel(filteredMembers, 'wesco_members_directory');
              else if (tab === 'first-timers') exportFirstTimersToCsv(filteredFirstTimers);
              else exportAlumniToCsv(filteredAlumni);
            }}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-2xs hover:bg-slate-50 transition"
            title="Export to Excel / CSV"
          >
            <Download className="h-4 w-4 text-blue-600" />
            Export {tab === 'members' ? 'Members (Excel)' : tab === 'first-timers' ? 'First-Timers (CSV)' : 'Alumni (CSV)'}
          </button>
          {tab === 'members' && (
            <button
              type="button"
              onClick={openImportModal}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-900 shadow-2xs hover:bg-emerald-100 transition active:scale-[0.98]"
              title="Import Members from Excel or CSV spreadsheet"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
              Import Spreadsheet
            </button>
          )}
          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => {
                setPromoteModalTab('auto');
                setShowPromoteModal(true);
              }}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 transition active:scale-[0.98]"
              title="Configure automatic annual level progression or run bulk promotion now"
            >
              <ArrowUpCircle className="h-4 w-4 text-amber-600" />
              Auto &amp; Bulk Promote
              {generalSettings?.autoPromoteEnabled && (
                <span
                  className="ml-0.5 inline-block h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-emerald-200"
                  title="Automatic annual promotion is active"
                />
              )}
            </button>
          )}
          {tab === 'alumni' ? (
            canManageAlumni && (
              <button
                type="button"
                onClick={openAddAlumniModal}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#0b1c48] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#1e3a8a] transition active:scale-[0.98]"
              >
                <GraduationCap className="h-4 w-4" />
                Add Alumni
              </button>
            )
          ) : (
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#0b1c48] to-[#2563eb] px-4 py-2 text-xs font-bold text-white shadow-xs hover:brightness-110 transition active:scale-[0.98]"
            >
              <Plus className="h-4 w-4" />
              Add Member
            </button>
          )}
        </div>
      </div>

      {/* Directory Executive KPI Summary Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label="Active Members"
          value={members.length}
          sublabel={isHallExec ? 'Assigned hall members' : 'Across all 8 halls'}
          icon={<Users className="h-5 w-5" />}
          accent="blue"
          loading={loading}
          onClick={() => switchTab('members')}
          active={tab === 'members'}
        />
        <StatCard
          label="First-Timer Slips"
          value={firstTimers.length}
          sublabel={`${firstTimers.filter((f) => f.followUpStatus !== 'integrated').length} awaiting follow-up`}
          icon={<HeartHandshake className="h-5 w-5" />}
          accent="gold"
          loading={loading}
          onClick={() => switchTab('first-timers')}
          active={tab === 'first-timers'}
        />
        <StatCard
          label="Recent / Online Joins"
          value={members.filter((m) => Date.now() - new Date(m.createdAt || 0).getTime() < 7 * 24 * 60 * 60 * 1000).length}
          sublabel="Joined within 7 days"
          icon={<Sparkles className="h-5 w-5" />}
          accent="emerald"
          loading={loading}
          onClick={() => {
            switchTab('members');
            setSourceFilter('new_recent');
          }}
        />
        <StatCard
          label="Alumni Archive"
          value={alumni.length}
          sublabel="Graduated fellowship classes"
          icon={<GraduationCap className="h-5 w-5" />}
          accent="navy"
          loading={loading}
          onClick={() => switchTab('alumni')}
          active={tab === 'alumni'}
        />
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => switchTab('members')}
          className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition sm:gap-2 sm:px-4 sm:text-sm ${
            tab === 'members'
              ? 'bg-[#0b1c48] text-white shadow-xs'
              : 'bg-white text-slate-600 ring-1 ring-slate-200/80 hover:bg-slate-100'
          }`}
        >
          <Users className="h-4 w-4" />
          Active Members ({members.length})
        </button>
        <button
          type="button"
          onClick={() => switchTab('first-timers')}
          className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition sm:gap-2 sm:px-4 sm:text-sm ${
            tab === 'first-timers'
              ? 'bg-amber-400 font-bold text-[#0b1c48] dark:text-[#0b1c48] shadow-xs'
              : 'bg-white text-slate-600 ring-1 ring-slate-200/80 hover:bg-slate-100'
          }`}
        >
          <HeartHandshake className="h-4 w-4" />
          First-Timer Slips ({firstTimers.length})
        </button>
        <button
          type="button"
          onClick={() => switchTab('alumni')}
          className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition sm:gap-2 sm:px-4 sm:text-sm ${
            tab === 'alumni'
              ? 'bg-[#0b1c48] text-white shadow-xs'
              : 'bg-white text-slate-600 ring-1 ring-slate-200/80 hover:bg-slate-100'
          }`}
        >
          <GraduationCap className="h-4 w-4" />
          Alumni Archive ({alumni.length})
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, ID (e.g. EJFWESCO000526), phone, or email..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3.5 pl-9 text-sm"
          />
        </div>

        <select
          disabled={isHallExec}
          value={hallFilter}
          onChange={(e) =>
            setHallFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))
          }
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm disabled:bg-slate-100"
        >
          {!isHallExec && <option value="all">All 8 Campus Halls</option>}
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

        {tab === 'members' && (
          <select
            value={levelFilter}
            onChange={(e) =>
              setLevelFilter(
                e.target.value === 'all' ? 'all' : (Number(e.target.value) as AcademicLevel)
              )
            }
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm"
          >
            <option value="all">All Levels (100–400)</option>
            <option value={100}>Level 100</option>
            <option value={200}>Level 200</option>
            <option value={300}>Level 300</option>
            <option value={400}>Level 400</option>
          </select>
        )}

        {tab === 'members' && (
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-2xs">
            <ArrowUpDown className="h-4 w-4 text-slate-400 shrink-0" />
            <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">Sort:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'alphabetical' | 'newest')}
              className="bg-transparent font-bold text-xs text-slate-900 focus:outline-none cursor-pointer"
            >
              <option value="alphabetical">Alphabetical (A → Z)</option>
              <option value="newest">Recently Joined (Newest First)</option>
            </select>
          </div>
        )}
      </div>

      {/* Join Source / Recent Filter Pills */}
      {tab === 'members' && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 text-xs">
          <button
            type="button"
            onClick={() => setSourceFilter('all')}
            className={`rounded-xl px-3 py-1.5 font-bold transition whitespace-nowrap shadow-2xs ${
              sourceFilter === 'all'
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            All Members ({memberCounts.total})
          </button>
          <button
            type="button"
            onClick={() => {
              setSourceFilter('new_recent');
              setSortBy('newest');
            }}
            className={`rounded-xl px-3 py-1.5 font-bold transition whitespace-nowrap shadow-2xs inline-flex items-center gap-1.5 ${
              sourceFilter === 'new_recent'
                ? 'bg-blue-600 text-white'
                : 'bg-blue-50 text-blue-800 hover:bg-blue-100 border border-blue-200/70'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Joined Recently (Past 14 Days)</span>
            <span
              className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                sourceFilter === 'new_recent'
                  ? 'bg-white/20 text-white'
                  : 'bg-blue-200 text-blue-900'
              }`}
            >
              {memberCounts.recentPast14Days}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSourceFilter('self_register')}
            className={`rounded-xl px-3 py-1.5 font-bold transition whitespace-nowrap shadow-2xs inline-flex items-center gap-1.5 ${
              sourceFilter === 'self_register'
                ? 'bg-indigo-600 text-white'
                : 'bg-indigo-50 text-indigo-800 hover:bg-indigo-100 border border-indigo-200/70'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            <span>Self-Registered</span>
            <span
              className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                sourceFilter === 'self_register'
                  ? 'bg-white/20 text-white'
                  : 'bg-indigo-200 text-indigo-900'
              }`}
            >
              {memberCounts.selfRegistered}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSourceFilter('first_timer_conversion')}
            className={`rounded-xl px-3 py-1.5 font-bold transition whitespace-nowrap shadow-2xs inline-flex items-center gap-1.5 ${
              sourceFilter === 'first_timer_conversion'
                ? 'bg-emerald-600 text-white'
                : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200/70'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>First-Timer Conversions</span>
            <span
              className={`rounded-full px-1.5 py-0.2 text-[10px] ${
                sourceFilter === 'first_timer_conversion'
                  ? 'bg-white/20 text-white'
                  : 'bg-emerald-200 text-emerald-900'
              }`}
            >
              {memberCounts.ftConversions}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSourceFilter('admin')}
            className={`rounded-xl px-3 py-1.5 font-bold transition whitespace-nowrap shadow-2xs ${
              sourceFilter === 'admin'
                ? 'bg-slate-700 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Admin Added ({memberCounts.adminAdded})
          </button>
        </div>
      )}

      {/* Active Members View */}
      {tab === 'members' && (
        <div className="space-y-4">
          {/* Mobile View: High-Performance Touch Cards (sm:hidden) */}
          <div className="space-y-3 sm:hidden pb-4">
            {membersWindow.visibleItems.map((m) => (
              <div
                key={m.id}
                className="cv-row w-full max-w-full min-w-0 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-3"
              >
                {/* Card Header: Name + Hall */}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="break-words font-bold text-slate-900 text-sm">{m.fullName}</div>
                    {m.programOfStudy && (
                      <div className="break-words text-xs text-slate-500 font-medium">{m.programOfStudy}</div>
                    )}
                  </div>
                  <span className="max-w-full shrink-0 inline-flex items-center rounded-lg bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 border border-slate-200/80 break-words">
                    {m.hallName}
                  </span>
                </div>

                {/* Card Meta Pills */}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {(m.createdAt ? new Date(m.createdAt).getTime() >= sevenDaysAgoMs : false) && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      New Member
                    </span>
                  )}
                  {m.membershipId ? (
                    <button
                      type="button"
                      onClick={() => handleCopyId(normalizeMembershipId(m.membershipId))}
                      className="inline-flex max-w-full items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50/70 px-2 py-0.5 font-mono text-[11px] font-bold text-indigo-700 break-all active:scale-95"
                    >
                      <span className="break-all">{normalizeMembershipId(m.membershipId)}</span>
                      {copiedId === normalizeMembershipId(m.membershipId) ? (
                        <Check className="h-3 w-3 shrink-0 text-emerald-600" />
                      ) : (
                        <Copy className="h-3 w-3 shrink-0 text-indigo-400" />
                      )}
                    </button>
                  ) : null}
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700 text-[11px]">
                    Level {m.academicLevel}
                  </span>
                  {m.joinedVia === 'self_register' && (
                    <span className="rounded-md bg-blue-50 px-2 py-0.5 font-bold text-blue-700 text-[10px] border border-blue-200">
                      Online
                    </span>
                  )}
                  {m.joinedVia === 'first_timer_conversion' && (
                    <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700 text-[10px] border border-emerald-200">
                      First-Timer
                    </span>
                  )}
                  <span className="text-[10px] text-slate-400 font-medium">
                    Joined {formatJoinedDate(m.createdAt)}
                  </span>
                </div>

                {/* Contact Information with Direct Tap-to-Call */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-1 border-t border-slate-100 min-w-0">
                  <a
                    href={`tel:${m.phone}`}
                    className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-blue-700 hover:text-blue-900 break-all active:scale-95"
                  >
                    <Phone className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                    <span>{m.phone}</span>
                  </a>
                  <span className="min-w-0 break-all text-[11px] text-slate-500">
                    {m.email || 'No email'}
                  </span>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => openEditModal(m)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 active:scale-95"
                  >
                    <Edit3 className="h-3.5 w-3.5 text-slate-500" />
                    Edit
                  </button>
                  {m.academicLevel > 100 && (
                    <button
                      type="button"
                      onClick={() => setMemberToDemote(m)}
                      className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-slate-700 transition hover:bg-slate-100 active:scale-95"
                      title={`Reverse ${m.fullName} back to Level ${m.academicLevel - 100}`}
                    >
                      <ArrowDownCircle className="h-3.5 w-3.5 text-slate-500" />
                      <span>L{m.academicLevel - 100}</span>
                    </button>
                  )}
                  {(m.academicLevel < 400 || isSuperAdmin) && (
                    <button
                      type="button"
                      onClick={() => {
                        setSingleGradYear(new Date().getFullYear());
                        setMemberToPromote(m);
                      }}
                      className={`inline-flex items-center justify-center gap-1 rounded-xl border px-3 py-2 text-xs font-bold transition active:scale-95 ${
                        m.academicLevel === 400
                          ? 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                          : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                      }`}
                      title={
                        m.academicLevel === 400
                          ? `Graduate ${m.fullName} to Alumni Archive`
                          : `Promote ${m.fullName} to Level ${m.academicLevel + 100}`
                      }
                    >
                      {m.academicLevel === 400 ? (
                        <>
                          <GraduationCap className="h-3.5 w-3.5 text-indigo-600" />
                          <span>Alumni</span>
                        </>
                      ) : (
                        <>
                          <ArrowUpCircle className="h-3.5 w-3.5 text-amber-600" />
                          <span>L{m.academicLevel + 100}</span>
                        </>
                      )}
                    </button>
                  )}
                  {user?.role === 'super_admin' && (
                    <button
                      type="button"
                      onClick={() => setMemberToDelete(m)}
                      className="inline-flex items-center justify-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100 active:scale-95"
                      title={`Remove ${m.fullName}`}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
            {loading && filteredMembers.length === 0 && (
              <div className="space-y-3">
                {[0, 1, 2].map((idx) => (
                  <div
                    key={idx}
                    className="w-full max-w-full min-w-0 rounded-2xl border border-slate-200/80 bg-white p-4 space-y-2.5 shadow-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="skeleton-shimmer h-4 w-40 rounded" />
                      <div className="skeleton-shimmer h-5 w-16 rounded-full" />
                    </div>
                    <div className="skeleton-shimmer h-3.5 w-32 rounded" />
                    <div className="skeleton-shimmer h-9 w-full rounded-xl" />
                  </div>
                ))}
              </div>
            )}
            {!loading && filteredMembers.length === 0 && (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-[#1e3a8a]">
                  <Users className="h-6 w-6" />
                </div>
                <p className="font-display text-sm font-bold text-[#0b1c48]">No members match your filters</p>
                <p className="mt-1 text-xs text-slate-500">
                  Adjust your hall, level, or search query, or add a new member to the directory.
                </p>
              </div>
            )}
          </div>

          {/* Desktop & Tablet Table (hidden sm:block) */}
          <div className="hidden sm:block overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200/80 bg-slate-50/90 text-[11px] font-bold tracking-wider uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3.5">Name</th>
                  <th className="px-4 py-3.5">Membership ID</th>
                  <th className="px-4 py-3.5">Phone &amp; Email</th>
                  <th className="px-4 py-3.5">Hall</th>
                  <th className="px-4 py-3.5">Level</th>
                  <th className="px-4 py-3.5">Birthday</th>
                  <th className="px-4 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {membersWindow.visibleItems.map((m) => (
                  <tr key={m.id} className="cv-row hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-slate-900">{m.fullName}</span>
                        {(m.createdAt ? new Date(m.createdAt).getTime() >= sevenDaysAgoMs : false) && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                            New Member
                          </span>
                        )}
                        {m.joinedVia === 'self_register' && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700 border border-blue-200/80">
                            <Globe className="h-2.5 w-2.5" />
                            Joined Online
                          </span>
                        )}
                        {m.joinedVia === 'first_timer_conversion' && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 border border-emerald-200/80">
                            <Sparkles className="h-2.5 w-2.5" />
                            First-Timer
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5 text-xs text-slate-500 font-medium">
                        {m.programOfStudy && <span>{m.programOfStudy}</span>}
                        {m.programOfStudy && <span>•</span>}
                        <span className="text-[11px] text-slate-400">
                          Joined {formatJoinedDate(m.createdAt)}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {m.membershipId ? (
                        <button
                          type="button"
                          onClick={() => handleCopyId(normalizeMembershipId(m.membershipId))}
                          title="Click to copy Membership ID"
                          className="group inline-flex items-center gap-1.5 rounded-lg border border-slate-200/90 bg-slate-50/80 px-2.5 py-1 text-xs font-semibold text-slate-800 transition hover:border-indigo-400 hover:bg-white hover:text-indigo-900 active:scale-[0.98] shadow-2xs cursor-pointer"
                        >
                          <span className="font-mono text-[12px] font-semibold tracking-wider text-slate-800 group-hover:text-indigo-900 select-all">
                            {normalizeMembershipId(m.membershipId)}
                          </span>
                          {copiedId === normalizeMembershipId(m.membershipId) ? (
                            <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-emerald-600">
                              <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                              <span className="text-[10px] uppercase font-sans">Copied</span>
                            </span>
                          ) : (
                            <Copy className="h-3 w-3 text-slate-400 opacity-60 group-hover:opacity-100 group-hover:text-indigo-600 shrink-0 transition" />
                          )}
                        </button>
                      ) : (
                        <span className="font-mono text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-xs font-semibold text-slate-800">{m.phone}</div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[200px]">{m.email || '—'}</div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="inline-flex items-center rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 border border-slate-200/70 whitespace-nowrap">
                        {m.hallName}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-xs font-semibold text-slate-800">
                      Level {m.academicLevel}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{m.dateOfBirth || '—'}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {m.academicLevel > 100 && (
                          <button
                            type="button"
                            onClick={() => setMemberToDemote(m)}
                            title={`Reverse ${m.fullName} back to Level ${m.academicLevel - 100}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold text-slate-600 shadow-2xs transition hover:bg-slate-100 hover:text-slate-900 active:scale-[0.98]"
                          >
                            <ArrowDownCircle className="h-3.5 w-3.5 text-slate-500" />
                            <span>← L{m.academicLevel - 100}</span>
                          </button>
                        )}
                        {(m.academicLevel < 400 || isSuperAdmin) && (
                          <button
                            type="button"
                            onClick={() => {
                              setSingleGradYear(new Date().getFullYear());
                              setMemberToPromote(m);
                            }}
                            title={
                              m.academicLevel === 400
                                ? `Graduate ${m.fullName} to Alumni Archive`
                                : `Promote ${m.fullName} to Level ${m.academicLevel + 100}`
                            }
                            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-semibold shadow-2xs transition active:scale-[0.98] ${
                              m.academicLevel === 400
                                ? 'border-indigo-200 bg-indigo-50/70 text-indigo-700 hover:bg-indigo-100'
                                : 'border-amber-200 bg-amber-50/70 text-amber-800 hover:bg-amber-100'
                            }`}
                          >
                            {m.academicLevel === 400 ? (
                              <>
                                <GraduationCap className="h-3.5 w-3.5 text-indigo-600" />
                                <span>Graduate</span>
                              </>
                            ) : (
                              <>
                                <ArrowUpCircle className="h-3.5 w-3.5 text-amber-600" />
                                <span>→ L{m.academicLevel + 100}</span>
                              </>
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEditModal(m)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 hover:text-slate-900 active:scale-[0.98]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        {user?.role === 'super_admin' && (
                          <button
                            type="button"
                            onClick={() => setMemberToDelete(m)}
                            title={`Remove ${m.fullName}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2 py-1 text-xs font-semibold text-rose-600 shadow-2xs transition hover:bg-rose-50 hover:border-rose-300 active:scale-[0.98]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span className="sr-only sm:not-sr-only">Remove</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {loading && filteredMembers.length === 0 ? (
                  [0, 1, 2, 3, 4].map((idx) => (
                    <tr key={idx}>
                      <td className="px-4 py-3.5"><div className="skeleton-shimmer h-4 w-36 rounded" /></td>
                      <td className="px-4 py-3.5"><div className="skeleton-shimmer h-6 w-28 rounded-lg" /></td>
                      <td className="px-4 py-3.5"><div className="skeleton-shimmer h-4 w-32 rounded" /></td>
                      <td className="px-4 py-3.5"><div className="skeleton-shimmer h-4 w-24 rounded" /></td>
                      <td className="px-4 py-3.5"><div className="skeleton-shimmer h-5 w-14 rounded-full" /></td>
                      <td className="px-4 py-3.5"><div className="skeleton-shimmer h-4 w-16 rounded" /></td>
                      <td className="px-4 py-3.5"><div className="skeleton-shimmer ml-auto h-7 w-20 rounded-lg" /></td>
                    </tr>
                  ))
                ) : (
                  filteredMembers.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-12 text-center">
                        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-[#1e3a8a]">
                          <Users className="h-6 w-6" />
                        </div>
                        <p className="font-display text-sm font-bold text-[#0b1c48]">
                          No members match your filters
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          Try clearing your search or hall/level filter, or click Add Member above.
                        </p>
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>
        </div>
        <WindowedListFooter
          sentinelRef={membersWindow.sentinelRef}
          shownCount={membersWindow.shownCount}
          totalCount={membersWindow.totalCount}
          hasMore={membersWindow.hasMore}
          onLoadMore={membersWindow.loadMore}
          itemLabel="members"
        />
        </div>
      )}

      {/* First-Timers Table */}
      {tab === 'first-timers' && (
        <div className="space-y-3">
          {firstTimersWindow.visibleItems.map((ft) => (
            <div
              key={ft.id}
              className="cv-row flex w-full max-w-full min-w-0 flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:p-5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="break-words text-base font-bold text-slate-900">{ft.fullName}</span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700 break-words">
                    {ft.hallName} • L{ft.academicLevel}
                  </span>
                  <span
                    className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                      ft.welcomeSmsSent
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    Welcome SMS: {ft.welcomeSmsStatus}
                  </span>
                </div>
                <div className="mt-1 break-all text-xs text-slate-600">
                  {ft.phone} {ft.email ? `• ${ft.email}` : ''}
                </div>
                {ft.prayerRequest && (
                  <div className="mt-2 break-words rounded-lg bg-amber-50/70 px-3 py-1.5 text-xs text-amber-900">
                    Prayer / Note: {ft.prayerRequest}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={ft.followUpStatus}
                  onChange={async (e) => {
                    await updateFirstTimerStatus(
                      ft.id,
                      e.target.value as FirstTimerDoc['followUpStatus']
                    );
                    await loadAll();
                  }}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold"
                >
                  <option value="new">New</option>
                  <option value="contacted">Contacted</option>
                  <option value="integrated">Integrated</option>
                </select>

                {!ft.convertedMemberId ? (
                  <button
                    type="button"
                    onClick={() => handleConvertFirstTimer(ft)}
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500"
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                    Convert to Member
                  </button>
                ) : (
                  <span className="rounded-xl bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700">
                    Member Added
                  </span>
                )}
              </div>
            </div>
          ))}
          {!loading && filteredFirstTimers.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
              No first-timer slips found.
            </div>
          )}
          <WindowedListFooter
            sentinelRef={firstTimersWindow.sentinelRef}
            shownCount={firstTimersWindow.shownCount}
            totalCount={firstTimersWindow.totalCount}
            hasMore={firstTimersWindow.hasMore}
            onLoadMore={firstTimersWindow.loadMore}
            itemLabel="first-timers"
          />
        </div>
      )}

      {/* Alumni Table */}
      {tab === 'alumni' && (
        <div className="space-y-3">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Alumnus Name</th>
                  <th className="px-4 py-3">Membership ID</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Former Hall</th>
                  <th className="px-4 py-3">Graduation Year</th>
                  {isSuperAdmin && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {alumniWindow.visibleItems.map((a) => (
                  <tr key={a.id} className="cv-row">
                    <td className="px-4 py-3">
                      <div className="font-bold text-slate-900">{a.fullName}</div>
                      {a.programOfStudy && (
                        <div className="text-xs text-slate-500">{a.programOfStudy}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {a.membershipId ? (
                        <button
                          type="button"
                          onClick={() => handleCopyId(normalizeMembershipId(a.membershipId))}
                          title="Click to copy Membership ID"
                          className="group inline-flex items-center gap-1.5 rounded-lg border border-slate-200/90 bg-slate-50/80 px-2.5 py-1 text-xs font-semibold text-slate-800 transition hover:border-indigo-400 hover:bg-white hover:text-indigo-900 active:scale-[0.98] shadow-2xs cursor-pointer"
                        >
                          <span className="font-mono text-[12px] font-semibold tracking-wider text-slate-800 group-hover:text-indigo-900 select-all">
                            {normalizeMembershipId(a.membershipId)}
                          </span>
                          {copiedId === normalizeMembershipId(a.membershipId) ? (
                            <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-emerald-600">
                              <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                              <span className="text-[10px] uppercase font-sans">Copied</span>
                            </span>
                          ) : (
                            <Copy className="h-3 w-3 text-slate-400 opacity-60 group-hover:opacity-100 group-hover:text-indigo-600 shrink-0 transition" />
                          )}
                        </button>
                      ) : (
                        <span className="font-mono text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      <div>{a.phone}</div>
                      <div className="text-slate-500">{a.email}</div>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-700">{a.hallName}</td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-700">
                        Class of {a.graduationYear}
                      </span>
                    </td>
                    {isSuperAdmin && (
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setAlumniToRestore(a)}
                          title={`Restore ${a.fullName} back to Active Members (Level 400)`}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50/80 px-2.5 py-1 text-xs font-semibold text-amber-900 shadow-2xs transition hover:bg-amber-100 active:scale-[0.98]"
                        >
                          <RotateCcw className="h-3.5 w-3.5 text-amber-700" />
                          <span>Restore → L400</span>
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
                {!loading && filteredAlumni.length === 0 && (
                  <tr>
                    <td colSpan={isSuperAdmin ? 6 : 5} className="px-4 py-12 text-center text-slate-500">
                      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 mb-3">
                        <GraduationCap className="h-6 w-6" />
                      </div>
                      <p className="font-semibold text-slate-800">No Alumni Records Found</p>
                      <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
                        Level 400 graduates appear here automatically after bulk promotion, or you can record alumni manually.
                      </p>
                      {canManageAlumni && (
                        <button
                          type="button"
                          onClick={openAddAlumniModal}
                          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-indigo-700 transition active:scale-[0.98]"
                        >
                          <Plus className="h-4 w-4" />
                          Add First Alumnus
                        </button>
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        <WindowedListFooter
          sentinelRef={alumniWindow.sentinelRef}
          shownCount={alumniWindow.shownCount}
          totalCount={alumniWindow.totalCount}
          hasMore={alumniWindow.hasMore}
          onLoadMore={alumniWindow.loadMore}
          itemLabel="alumni"
        />
        </div>
      )}

      {/* Add/Edit Member Modal */}
      {showMemberModal && (
        <div
          className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto overscroll-contain bg-slate-950/65 p-3 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeMemberModal();
          }}
        >
          <div className="animate-modal-in my-auto max-h-[calc(100dvh-1.5rem)] w-full max-w-lg overflow-y-auto overscroll-contain rounded-2xl bg-white p-4 shadow-xl sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-lg font-bold text-slate-900">
                {editingMember ? 'Edit Member' : 'Add Fellowship Member'}
              </h3>
              <button
                type="button"
                aria-label="Close member modal"
                onClick={closeMemberModal}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {editingMember?.membershipId && (
              <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 shadow-2xs">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Official Membership ID
                </div>
                <div className="mt-1.5 inline-flex items-center gap-2 rounded-lg bg-white px-3 py-1.5 border border-slate-200/90 font-mono text-base font-bold tracking-wider text-slate-900 shadow-2xs">
                  {normalizeMembershipId(editingMember.membershipId)}
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  Canonical Format: &lt;Initials&gt;WESCO&lt;Sequence&gt;&lt;YY&gt; (e.g. EJFWESCO000526)
                </div>
              </div>
            )}
            {formError && (
              <div className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {formError}
              </div>
            )}
            <form onSubmit={handleSaveMember} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                    Phone *
                  </label>
                  <input
                    type="tel"
                    required
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                    Email
                  </label>
                  <input
                    type="email"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                    Hall Residence *
                  </label>
                  <select
                    disabled={isHallExec}
                    value={formHallId}
                    onChange={(e) => setFormHallId(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100"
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
                  <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                    Academic Level *
                  </label>
                  <select
                    value={formLevel}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormLevel(val === 'alumni' ? 'alumni' : (Number(val) as AcademicLevel));
                    }}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value={100}>Level 100</option>
                    <option value={200}>Level 200</option>
                    <option value={300}>Level 300</option>
                    <option value={400}>Level 400</option>
                    {editingMember && isSuperAdmin && (
                      <option value="alumni">🎓 Graduate → Move to Alumni Archive</option>
                    )}
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                  Date of Birth
                </label>
                <input
                  type="date"
                  value={formDob}
                  onChange={(e) => setFormDob(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                  Program of Study
                </label>
                <input
                  type="text"
                  value={formProgram}
                  onChange={(e) => setFormProgram(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                {editingMember && user?.role === 'super_admin' ? (
                  <button
                    type="button"
                    onClick={() => {
                      const target = editingMember;
                      closeMemberModal();
                      setMemberToDelete(target);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100 hover:border-rose-300 active:scale-[0.98]"
                  >
                    <Trash2 className="h-4 w-4 text-rose-600" />
                    Delete Member
                  </button>
                ) : (
                  <div />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={closeMemberModal}
                    className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingMember}
                    className="rounded-xl bg-slate-900 px-5 py-2 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {savingMember ? 'Saving...' : 'Save Member'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Auto & Bulk Level Progression Modal */}
      {showPromoteModal && (
        <div
          className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto overscroll-contain bg-slate-950/65 p-3 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !promoting && !savingAutoSchedule && !reversing) {
              setShowPromoteModal(false);
            }
          }}
        >
          <div className="animate-modal-in my-auto max-h-[calc(100dvh-1.5rem)] w-full max-w-lg overflow-y-auto overscroll-contain rounded-2xl bg-white p-4 shadow-xl sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                    promoteModalTab === 'reverse'
                      ? 'bg-rose-50 text-rose-600'
                      : 'bg-amber-50 text-amber-600'
                  }`}
                >
                  {promoteModalTab === 'reverse' ? (
                    <RotateCcw className="h-5 w-5" />
                  ) : (
                    <ArrowUpCircle className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900">
                    Academic Level Progression
                  </h3>
                  <p className="text-xs text-slate-500">
                    {promoteModalTab === 'reverse'
                      ? 'Reverse order rollback (Alumni → 400 → 300 → 200 → 100)'
                      : 'Automatic & manual progression (100 → 200 → 300 → 400 → Alumni)'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close level progression modal"
                disabled={promoting || savingAutoSchedule || reversing}
                onClick={() => setShowPromoteModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Mode Switcher Tabs */}
            <div className="mt-4 grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setPromoteModalTab('auto')}
                className={`inline-flex items-center justify-center gap-1 rounded-lg py-2 text-[11px] sm:text-xs font-bold transition ${
                  promoteModalTab === 'auto'
                    ? 'bg-white text-indigo-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span>Auto Schedule</span>
              </button>
              <button
                type="button"
                onClick={() => setPromoteModalTab('manual')}
                className={`inline-flex items-center justify-center gap-1 rounded-lg py-2 text-[11px] sm:text-xs font-bold transition ${
                  promoteModalTab === 'manual'
                    ? 'bg-white text-amber-800 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ArrowUpCircle className="h-3.5 w-3.5 shrink-0" />
                <span>Promote Now</span>
              </button>
              <button
                type="button"
                onClick={() => setPromoteModalTab('reverse')}
                className={`inline-flex items-center justify-center gap-1 rounded-lg py-2 text-[11px] sm:text-xs font-bold transition ${
                  promoteModalTab === 'reverse'
                    ? 'bg-white text-rose-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                <span>Reverse Order</span>
              </button>
            </div>

            {/* Progression Visual Pipeline */}
            {promoteModalTab === 'reverse' ? (
              <div className="mt-4 grid grid-cols-4 gap-1.5 text-center">
                {[
                  {
                    from: 'Alumni',
                    to: 'L400',
                    count: reverseIncludeAlumni
                      ? alumni.filter((a) => a.graduationYear === reverseGradYear).length
                      : 0,
                    style: 'bg-rose-50 border-rose-200 text-rose-900',
                  },
                  {
                    from: 'L400',
                    to: 'L300',
                    count: members.filter((m) => m.academicLevel === 400 && m.status === 'active').length,
                    style: 'bg-amber-50 border-amber-200 text-amber-900',
                  },
                  {
                    from: 'L300',
                    to: 'L200',
                    count: members.filter((m) => m.academicLevel === 300 && m.status === 'active').length,
                    style: 'bg-orange-50 border-orange-200 text-orange-900',
                  },
                  {
                    from: 'L200',
                    to: 'L100',
                    count: members.filter((m) => m.academicLevel === 200 && m.status === 'active').length,
                    style: 'bg-slate-50 border-slate-200 text-slate-900',
                  },
                ].map((step) => (
                  <div key={step.from} className={`rounded-xl border p-2 ${step.style}`}>
                    <div className="text-[10px] font-bold uppercase tracking-tight">
                      {step.from} → {step.to}
                    </div>
                    <div className="mt-0.5 text-base font-extrabold">{step.count}</div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-4 gap-1.5 text-center">
                {[
                  { from: 'L100', to: 'L200', count: members.filter((m) => m.academicLevel === 100 && m.status === 'active').length, style: 'bg-sky-50 border-sky-200 text-sky-900' },
                  { from: 'L200', to: 'L300', count: members.filter((m) => m.academicLevel === 200 && m.status === 'active').length, style: 'bg-blue-50 border-blue-200 text-blue-900' },
                  { from: 'L300', to: 'L400', count: members.filter((m) => m.academicLevel === 300 && m.status === 'active').length, style: 'bg-violet-50 border-violet-200 text-violet-900' },
                  { from: 'L400', to: 'Alumni', count: members.filter((m) => m.academicLevel === 400 && m.status === 'active').length, style: 'bg-indigo-50 border-indigo-200 text-indigo-900' },
                ].map((step) => (
                  <div key={step.from} className={`rounded-xl border p-2 ${step.style}`}>
                    <div className="text-[10px] font-bold uppercase tracking-tight">
                      {step.from} → {step.to}
                    </div>
                    <div className="mt-0.5 text-base font-extrabold">{step.count}</div>
                  </div>
                ))}
              </div>
            )}

            {promoteModalTab === 'auto' ? (
              <div className="mt-4 space-y-4">
                <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/50 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-extrabold text-slate-900">
                        Automatic Annual Progression
                      </div>
                      <div className="text-[11px] text-slate-600">
                        System automatically promotes all levels &amp; moves Level 400 to Alumni every year.
                      </div>
                    </div>
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5">
                      <input
                        type="checkbox"
                        checked={autoEnabled}
                        onChange={(e) => setAutoEnabled(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                      />
                      <span className="text-xs font-bold text-slate-800">
                        {autoEnabled ? 'ON' : 'OFF'}
                      </span>
                    </label>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-700">
                        Transition Month
                      </label>
                      <select
                        disabled={!autoEnabled}
                        value={autoMonth}
                        onChange={(e) => setAutoMonth(Number(e.target.value))}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 disabled:bg-slate-100"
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
                        disabled={!autoEnabled}
                        value={autoDay}
                        onChange={(e) => setAutoDay(Number(e.target.value))}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 disabled:bg-slate-100"
                      >
                        {Array.from({ length: 28 }, (_, i) => i + 1).map((dayNum) => (
                          <option key={dayNum} value={dayNum}>
                            Day {dayNum}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="rounded-lg border border-indigo-200/70 bg-white px-3 py-2 text-xs flex items-center justify-between">
                    <span className="text-slate-500 font-medium">Next Automatic Progression:</span>
                    <span className="font-extrabold text-indigo-800">
                      {autoEnabled
                        ? getNextAutoPromotionDate(
                            autoMonth,
                            autoDay,
                            computeLastPromotedYearForSchedule(autoMonth, autoDay)
                          ).toLocaleDateString(undefined, {
                            month: 'long',
                            day: 'numeric',
                            year: 'numeric',
                          })
                        : 'Paused'}
                    </span>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={savingAutoSchedule}
                    onClick={() => setShowPromoteModal(false)}
                    className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={savingAutoSchedule}
                    onClick={handleSaveAutoSchedule}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Check className="h-4 w-4" />
                    {savingAutoSchedule ? 'Saving Schedule...' : 'Save Automatic Schedule'}
                  </button>
                </div>
              </div>
            ) : promoteModalTab === 'manual' ? (
              <div className="mt-4 space-y-4">
                <p className="text-xs leading-relaxed text-slate-600">
                  Need to transition levels right away? Running this advances every active member immediately:
                  <br />• <strong>Level 100 → 200</strong>, <strong>200 → 300</strong>, <strong>300 → 400</strong>
                  <br />• <strong>Level 400</strong> graduates move into the <strong>Alumni Archive</strong> (never deleted).
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      New Academic Year
                    </label>
                    <input
                      type="text"
                      value={academicYear}
                      onChange={(e) => setAcademicYear(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Graduation Year
                    </label>
                    <input
                      type="number"
                      value={graduationYear}
                      onChange={(e) => setGraduationYear(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                {promotionLogs.length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Recent Progression History
                    </div>
                    <div className="max-h-28 overflow-y-auto divide-y divide-slate-200/70 text-xs">
                      {promotionLogs.slice(0, 5).map((log) => (
                        <div key={log.id} className="flex items-center justify-between py-1.5">
                          <div>
                            <span className="font-bold text-slate-800">{log.academicYear}</span>
                            <span className="ml-2 text-slate-500">
                              ({log.promotedCount} moved, {log.graduatedCount} alumni)
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-400">
                            {log.createdAt ? new Date(log.createdAt).toLocaleDateString() : '—'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={promoting}
                    onClick={() => setShowPromoteModal(false)}
                    className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={promoting}
                    onClick={handleBulkPromote}
                    className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                  >
                    {promoting ? 'Promoting...' : 'Promote All Levels Now'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <div className="rounded-xl border border-rose-200/80 bg-rose-50/60 p-3.5 text-xs text-rose-900 space-y-1.5">
                  <div className="font-extrabold flex items-center gap-1.5">
                    <RotateCcw className="h-4 w-4 text-rose-600" />
                    Reverse Level Progression (Rollback)
                  </div>
                  <p className="leading-relaxed text-rose-800">
                    Undo a bulk promotion by stepping every member back one level in reverse order:
                    <br />• <strong>Alumni (selected class) → Level 400</strong>
                    <br />• <strong>Level 400 → 300</strong>, <strong>300 → 200</strong>, <strong>200 → 100</strong>
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                  <label className="flex cursor-pointer items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold text-slate-800">
                        Also restore Alumni back to Level 400
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Moves graduates from the chosen class year back into Active Members at Level 400.
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={reverseIncludeAlumni}
                      onChange={(e) => setReverseIncludeAlumni(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-rose-600"
                    />
                  </label>

                  {reverseIncludeAlumni && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-600">
                        Alumni Graduation Year to Restore
                      </label>
                      <input
                        type="number"
                        min={2000}
                        max={2100}
                        value={reverseGradYear}
                        onChange={(e) => setReverseGradYear(Number(e.target.value))}
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                      <p className="mt-1 text-[11px] text-slate-500">
                        Found{' '}
                        <strong className="text-slate-800">
                          {alumni.filter((a) => a.graduationYear === reverseGradYear).length}
                        </strong>{' '}
                        alumnus record(s) in Class of {reverseGradYear}.
                      </p>
                    </div>
                  )}
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    disabled={reversing}
                    onClick={() => setShowPromoteModal(false)}
                    className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={reversing}
                    onClick={handleBulkReversePromote}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-rose-700 disabled:opacity-50"
                  >
                    {reversing ? (
                      <>
                        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        Reversing Levels...
                      </>
                    ) : (
                      <>
                        <RotateCcw className="h-4 w-4" />
                        Reverse All Levels Now
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Single Member Level Promotion / Graduation Confirmation Modal */}
      {memberToPromote && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto overscroll-contain bg-slate-950/65 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget && !promotingSingle) setMemberToPromote(null);
          }}
        >
          <div className="animate-modal-in my-auto max-h-[calc(100dvh-2rem)] overflow-y-auto w-full max-w-md rounded-2xl bg-white p-5 sm:p-6 shadow-2xl border border-slate-200">
            <div className="flex items-start gap-3">
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                  memberToPromote.academicLevel === 400
                    ? 'bg-indigo-100 text-indigo-600'
                    : 'bg-amber-100 text-amber-600'
                }`}
              >
                {memberToPromote.academicLevel === 400 ? (
                  <GraduationCap className="h-6 w-6" />
                ) : (
                  <ArrowUpCircle className="h-6 w-6" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-bold text-slate-900">
                  {memberToPromote.academicLevel === 400
                    ? 'Graduate Member to Alumni Archive'
                    : `Promote Member to Level ${memberToPromote.academicLevel + 100}`}
                </h3>
                <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                  {memberToPromote.academicLevel === 400
                    ? `Moving ${memberToPromote.fullName} past Level 400 will automatically transition their record into the permanent Alumni Archive.`
                    : `Advance ${memberToPromote.fullName} from Level ${memberToPromote.academicLevel} to Level ${
                        memberToPromote.academicLevel + 100
                      }.`}
                </p>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">Member</span>
                <span className="font-bold text-slate-900">{memberToPromote.fullName}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">Campus Hall</span>
                <span className="font-semibold text-slate-800">{memberToPromote.hallName}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">Progression</span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-bold ${
                    memberToPromote.academicLevel === 400
                      ? 'bg-indigo-100 text-indigo-800'
                      : 'bg-amber-100 text-amber-900'
                  }`}
                >
                  Level {memberToPromote.academicLevel} →{' '}
                  {memberToPromote.academicLevel === 400
                    ? 'Alumni Archive'
                    : `Level ${memberToPromote.academicLevel + 100}`}
                </span>
              </div>
            </div>

            {memberToPromote.academicLevel === 400 && (
              <div className="mt-3">
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                  Graduation Year
                </label>
                <input
                  type="number"
                  min={2000}
                  max={2100}
                  value={singleGradYear}
                  onChange={(e) => setSingleGradYear(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            )}

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={promotingSingle}
                onClick={() => setMemberToPromote(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={promotingSingle}
                onClick={handlePromoteSingleMember}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-xs disabled:opacity-50 transition ${
                  memberToPromote.academicLevel === 400
                    ? 'bg-indigo-600 hover:bg-indigo-700'
                    : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                }`}
              >
                {promotingSingle ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    Processing...
                  </>
                ) : memberToPromote.academicLevel === 400 ? (
                  <>
                    <GraduationCap className="h-4 w-4" />
                    Graduate to Alumni
                  </>
                ) : (
                  <>
                    <ArrowUpCircle className="h-4 w-4" />
                    Promote to Level {memberToPromote.academicLevel + 100}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Single Member Reverse / Demote Confirmation Modal */}
      {memberToDemote && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto overscroll-contain bg-slate-950/65 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget && !demotingSingle) setMemberToDemote(null);
          }}
        >
          <div className="animate-modal-in my-auto max-h-[calc(100dvh-2rem)] overflow-y-auto w-full max-w-md rounded-2xl bg-white p-5 sm:p-6 shadow-2xl border border-slate-200">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                <ArrowDownCircle className="h-6 w-6" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-bold text-slate-900">
                  Reverse Member to Level {memberToDemote.academicLevel - 100}
                </h3>
                <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                  Move {memberToDemote.fullName} back one academic level from Level {memberToDemote.academicLevel} to Level{' '}
                  {memberToDemote.academicLevel - 100}.
                </p>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">Member</span>
                <span className="font-bold text-slate-900">{memberToDemote.fullName}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">Campus Hall</span>
                <span className="font-semibold text-slate-800">{memberToDemote.hallName}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">Reverse Step</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-0.5 font-bold text-slate-900">
                  Level {memberToDemote.academicLevel} → Level {memberToDemote.academicLevel - 100}
                </span>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={demotingSingle}
                onClick={() => setMemberToDemote(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={demotingSingle}
                onClick={handleDemoteSingleMember}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-slate-800 disabled:opacity-50 transition"
              >
                {demotingSingle ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    Reversing...
                  </>
                ) : (
                  <>
                    <ArrowDownCircle className="h-4 w-4" />
                    Reverse to Level {memberToDemote.academicLevel - 100}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Restore Alumnus back to Level 400 Confirmation Modal */}
      {alumniToRestore && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto overscroll-contain bg-slate-950/65 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget && !restoringAlumni) setAlumniToRestore(null);
          }}
        >
          <div className="animate-modal-in my-auto max-h-[calc(100dvh-2rem)] overflow-y-auto w-full max-w-md rounded-2xl bg-white p-5 sm:p-6 shadow-2xl border border-amber-200">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                <RotateCcw className="h-6 w-6" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-bold text-slate-900">
                  Restore Alumnus to Level 400
                </h3>
                <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                  Move {alumniToRestore.fullName} out of the Alumni Archive back into the Active Members directory at Level 400 with full QR check-in access.
                </p>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">Alumnus</span>
                <span className="font-bold text-slate-900">{alumniToRestore.fullName}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">Campus Hall</span>
                <span className="font-semibold text-slate-800">{alumniToRestore.hallName}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 font-medium">Transition</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 font-bold text-amber-900">
                  Alumni (Class of {alumniToRestore.graduationYear}) → Level 400
                </span>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={restoringAlumni}
                onClick={() => setAlumniToRestore(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={restoringAlumni}
                onClick={handleRestoreAlumni}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 shadow-xs hover:bg-amber-400 disabled:opacity-50 transition"
              >
                {restoringAlumni ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    Restoring...
                  </>
                ) : (
                  <>
                    <RotateCcw className="h-4 w-4" />
                    Restore to Level 400
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Member Confirmation Modal */}
      {memberToDelete && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto overscroll-contain bg-slate-950/65 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deletingMember) setMemberToDelete(null);
          }}
        >
          <div className="animate-modal-in my-auto max-h-[calc(100dvh-2rem)] overflow-y-auto w-full max-w-md rounded-2xl bg-white p-5 sm:p-6 shadow-2xl border border-rose-100">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-600">
                <Trash2 className="h-6 w-6" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-bold text-slate-900">
                  Remove Fellowship Member
                </h3>
                <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                  Are you sure you want to permanently remove this member from the APOCASA Fellowship directory?
                </p>
              </div>
            </div>

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500 font-medium">Full Name</span>
                <span className="font-bold text-slate-900">{memberToDelete.fullName}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500 font-medium">Membership ID</span>
                <span className="font-mono font-bold text-slate-900">
                  {normalizeMembershipId(memberToDelete.membershipId)}
                </span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500 font-medium">Campus Hall</span>
                <span className="font-semibold text-slate-800">{memberToDelete.hallName}</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500 font-medium">Phone</span>
                <span className="font-semibold text-slate-800">{memberToDelete.phone}</span>
              </div>
            </div>

            <div className="mt-3 rounded-lg bg-amber-50 border border-amber-200/80 p-2.5 text-[11px] text-amber-800 leading-relaxed">
              <strong>Notice:</strong> This action is permanent. Their QR check-in and lookup index will also be cleared.
            </div>

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={deletingMember}
                onClick={() => setMemberToDelete(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingMember}
                onClick={handleDeleteMember}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white shadow-xs hover:bg-rose-700 disabled:opacity-50"
              >
                {deletingMember ? (
                  <>
                    <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    Removing...
                  </>
                ) : (
                  <>
                    <Trash2 className="h-4 w-4" />
                    Yes, Remove Member
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Alumni Modal */}
      {showAddAlumniModal && (
        <div
          className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto overscroll-contain bg-slate-950/65 p-3 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingAlumni) closeAddAlumniModal();
          }}
        >
          <div className="animate-modal-in my-auto max-h-[calc(100dvh-1.5rem)] w-full max-w-lg overflow-y-auto overscroll-contain rounded-2xl bg-white p-4 shadow-xl sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                  <GraduationCap className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Add Alumnus to Archive</h3>
                  <p className="text-xs text-slate-500">Record a past graduate into the Fellowship alumni directory</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close alumni modal"
                disabled={savingAlumni}
                onClick={closeAddAlumniModal}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {alumniError && (
              <div className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {alumniError}
              </div>
            )}

            <form onSubmit={handleSaveAlumni} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Samuel Osei-Mensah"
                  value={alumniName}
                  onChange={(e) => setAlumniName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-hidden"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                    Phone Number *
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="e.g. 024 123 4567"
                    value={alumniPhone}
                    onChange={(e) => setAlumniPhone(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                    Email Address
                  </label>
                  <input
                    type="email"
                    placeholder="alumnus@example.com"
                    value={alumniEmail}
                    onChange={(e) => setAlumniEmail(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-hidden"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                    Former Campus Hall *
                  </label>
                  <select
                    disabled={isHallExec}
                    value={alumniHallId}
                    onChange={(e) => setAlumniHallId(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-hidden disabled:bg-slate-100"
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
                  <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                    Graduation Year *
                  </label>
                  <input
                    type="number"
                    required
                    min={2000}
                    max={2100}
                    value={alumniGradYear}
                    onChange={(e) => setAlumniGradYear(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                  Program of Study
                </label>
                <input
                  type="text"
                  placeholder="e.g. BSc Computer Science, BEd Mathematics"
                  value={alumniProgram}
                  onChange={(e) => setAlumniProgram(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                  Date of Birth
                </label>
                <input
                  type="date"
                  value={alumniDob}
                  onChange={(e) => setAlumniDob(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-hidden"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={savingAlumni}
                  onClick={closeAddAlumniModal}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingAlumni}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-60 transition shadow-xs"
                >
                  {savingAlumni ? (
                    <>
                      <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                      Saving Alumnus...
                    </>
                  ) : (
                    <>
                      <Check className="h-4 w-4" />
                      Add to Archive
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Import Members via Spreadsheet Modal */}
      {showImportModal && (
        <div
          className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto overscroll-contain bg-slate-950/65 p-3 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !importingMembers) closeImportModal();
          }}
        >
          <div className="animate-modal-in my-auto max-h-[calc(100dvh-1.5rem)] w-full max-w-2xl overflow-y-auto overscroll-contain rounded-2xl bg-white p-4 shadow-xl sm:p-6">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                  <FileSpreadsheet className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">Import Members via Spreadsheet</h3>
                  <p className="text-xs text-slate-500">
                    Batch upload fellowship members from an Excel (.xlsx, .xls) or CSV file
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close import modal"
                disabled={importingMembers}
                onClick={closeImportModal}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* If import has finished, show completion summary */}
            {importSummary ? (
              <div className="mt-5 space-y-4">
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-5 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700 mb-3">
                    <CheckCircle2 className="h-7 w-7" />
                  </div>
                  <h4 className="text-lg font-extrabold text-emerald-950">
                    Import Completed!
                  </h4>
                  <p className="mt-1 text-xs text-emerald-800">
                    {importSummary.successCount > 0
                      ? `Successfully imported ${importSummary.successCount} member${
                          importSummary.successCount === 1 ? '' : 's'
                        } with official Membership IDs and privacy-safe lookup indexes.`
                      : 'No new members were added.'}
                  </p>

                  <div className="mt-4 flex justify-center gap-3">
                    <div className="rounded-xl border border-emerald-200 bg-white px-4 py-2 text-center">
                      <div className="text-xs text-slate-500 font-medium">Successfully Added</div>
                      <div className="text-xl font-bold text-emerald-700">{importSummary.successCount}</div>
                    </div>
                    {importSummary.failureCount > 0 && (
                      <div className="rounded-xl border border-rose-200 bg-white px-4 py-2 text-center">
                        <div className="text-xs text-slate-500 font-medium">Failed / Skipped</div>
                        <div className="text-xl font-bold text-rose-700">{importSummary.failureCount}</div>
                      </div>
                    )}
                  </div>
                </div>

                {importSummary.errors.length > 0 && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3.5 space-y-2">
                    <div className="text-xs font-bold text-rose-900 flex items-center gap-1.5">
                      <AlertTriangle className="h-4 w-4 text-rose-600" />
                      Some rows could not be saved:
                    </div>
                    <ul className="max-h-36 overflow-y-auto space-y-1 text-xs text-rose-800">
                      {importSummary.errors.map((err, i) => (
                        <li key={i} className="flex items-start gap-1">
                          <span className="font-semibold">Row {err.row} ({err.name}):</span>
                          <span>{err.error}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={closeImportModal}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-slate-800 transition"
                  >
                    Done &amp; View Directory
                  </button>
                </div>
              </div>
            ) : !parseResult ? (
              /* Step 1: Upload and Template Download */
              <div className="mt-4 space-y-4">
                {/* Download Sample Templates Banner */}
                <div className="rounded-2xl border border-emerald-200/90 bg-emerald-50/70 p-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-900">
                        Need a spreadsheet template?
                      </div>
                      <p className="mt-0.5 text-xs text-emerald-800/90 leading-relaxed">
                        Download our sample file containing standard headers: Full Name, Phone, Email, Campus Hall, Academic Level, Gender, Program of Study, Date of Birth.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void downloadMemberImportTemplateExcel()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-800 shadow-2xs hover:bg-emerald-100 transition active:scale-[0.98]"
                      >
                        <Download className="h-3.5 w-3.5 text-emerald-600" />
                        Excel Template (.xlsx)
                      </button>
                      <button
                        type="button"
                        onClick={downloadMemberImportTemplateCsv}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-800 shadow-2xs hover:bg-emerald-100 transition active:scale-[0.98]"
                      >
                        <Download className="h-3.5 w-3.5 text-emerald-600" />
                        CSV Template (.csv)
                      </button>
                    </div>
                  </div>
                </div>

                {/* Default Fallback Settings */}
                <div className="grid gap-3 sm:grid-cols-2 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
                  <div>
                    <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                      Default Hall (if not in file)
                    </label>
                    <select
                      disabled={isHallExec}
                      value={defaultImportHallId}
                      onChange={(e) => setDefaultImportHallId(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800 disabled:bg-slate-100"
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
                    <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                      Default Academic Level (if not in file)
                    </label>
                    <select
                      value={defaultImportLevel}
                      onChange={(e) => setDefaultImportLevel(Number(e.target.value) as AcademicLevel)}
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
                    >
                      <option value={100}>Level 100</option>
                      <option value={200}>Level 200</option>
                      <option value={300}>Level 300</option>
                      <option value={400}>Level 400</option>
                    </select>
                  </div>
                </div>

                {parseError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{parseError}</span>
                  </div>
                )}

                {/* Drag and Drop Zone */}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleProcessFile(f);
                  }}
                />

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    const f = e.dataTransfer.files?.[0];
                    if (f) handleProcessFile(f);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`group relative flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition ${
                    isDragging
                      ? 'border-emerald-500 bg-emerald-50/60'
                      : 'border-slate-300 bg-white hover:border-emerald-400 hover:bg-slate-50/70'
                  }`}
                >
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 group-hover:scale-105 transition">
                    {parsingSpreadsheet ? (
                      <RefreshCw className="h-7 w-7 animate-spin" />
                    ) : (
                      <Upload className="h-7 w-7" />
                    )}
                  </div>
                  <div className="mt-3">
                    <p className="text-sm font-bold text-slate-800">
                      {parsingSpreadsheet
                        ? 'Reading and validating spreadsheet...'
                        : 'Choose a spreadsheet or drag & drop here'}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Accepts Microsoft Excel (.xlsx, .xls) and CSV (.csv) files
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              /* Step 2: Spreadsheet Preview & Import Confirmation */
              <div className="mt-4 space-y-4">
                {/* File info bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2">
                  <div className="flex items-center gap-2">
                    <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                    <span className="text-xs font-bold text-slate-800">{parseResult.fileName}</span>
                    <span className="text-xs text-slate-500">({parseResult.totalRows} rows detected)</span>
                  </div>
                  <button
                    type="button"
                    disabled={importingMembers}
                    onClick={() => {
                      setParseResult(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="text-xs font-bold text-indigo-600 hover:text-indigo-800 disabled:opacity-50"
                  >
                    Change File
                  </button>
                </div>

                {/* Validation KPI Badges */}
                <div className="grid grid-cols-3 gap-2 sm:gap-3 text-center">
                  <div className="rounded-xl border border-slate-200 bg-white p-2.5 shadow-2xs">
                    <div className="text-[11px] font-semibold text-slate-500">Total Rows</div>
                    <div className="text-base font-extrabold text-slate-800">{parseResult.totalRows}</div>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-2.5 shadow-2xs">
                    <div className="text-[11px] font-semibold text-emerald-700">Ready to Import</div>
                    <div className="text-base font-extrabold text-emerald-800">
                      {parseResult.validRows.length}
                    </div>
                  </div>
                  <div
                    className={`rounded-xl border p-2.5 shadow-2xs ${
                      parseResult.invalidRows.length > 0
                        ? 'border-rose-200 bg-rose-50/60'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div
                      className={`text-[11px] font-semibold ${
                        parseResult.invalidRows.length > 0 ? 'text-rose-700' : 'text-slate-500'
                      }`}
                    >
                      Skipped / Incomplete
                    </div>
                    <div
                      className={`text-base font-extrabold ${
                        parseResult.invalidRows.length > 0 ? 'text-rose-800' : 'text-slate-800'
                      }`}
                    >
                      {parseResult.invalidRows.length}
                    </div>
                  </div>
                </div>

                {/* Preview Filter Tabs */}
                <div className="flex gap-2 border-b border-slate-100 pb-2">
                  <button
                    type="button"
                    onClick={() => setPreviewFilter('all')}
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                      previewFilter === 'all'
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    All ({parseResult.totalRows})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewFilter('valid')}
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                      previewFilter === 'valid'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    Ready ({parseResult.validRows.length})
                  </button>
                  {parseResult.invalidRows.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setPreviewFilter('invalid')}
                      className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                        previewFilter === 'invalid'
                          ? 'bg-rose-600 text-white'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      Issues ({parseResult.invalidRows.length})
                    </button>
                  )}
                </div>

                {/* Preview Table */}
                <div className="overflow-hidden rounded-xl border border-slate-200 max-h-56 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 font-bold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Row</th>
                        <th className="px-3 py-2">Full Name</th>
                        <th className="px-3 py-2">Phone</th>
                        <th className="px-3 py-2">Campus Hall</th>
                        <th className="px-3 py-2">Level</th>
                        <th className="px-3 py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(previewFilter === 'valid'
                        ? parseResult.validRows
                        : previewFilter === 'invalid'
                        ? parseResult.invalidRows
                        : parseResult.allRows
                      ).map((row) => (
                        <tr
                          key={row.rowNumber}
                          className={row.isValid ? 'hover:bg-slate-50/50' : 'bg-rose-50/30'}
                        >
                          <td className="px-3 py-2 font-mono text-slate-400">{row.rowNumber}</td>
                          <td className="px-3 py-2 font-semibold text-slate-900">{row.fullName || '—'}</td>
                          <td className="px-3 py-2 text-slate-600">{row.phone || '—'}</td>
                          <td className="px-3 py-2 text-slate-600">{row.hallName}</td>
                          <td className="px-3 py-2 text-slate-600">Level {row.academicLevel}</td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            {row.isValid ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                                <CheckCircle2 className="h-3 w-3" />
                                Ready
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-700" title={row.validationError}>
                                <AlertTriangle className="h-3 w-3" />
                                {row.validationError}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Progress bar during active import */}
                {importingMembers && importProgress && (
                  <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
                    <div className="flex items-center justify-between text-xs font-bold text-emerald-950">
                      <span>
                        Importing {importProgress.current} of {importProgress.total} members...
                      </span>
                      <span>
                        {Math.round((importProgress.current / Math.max(1, importProgress.total)) * 100)}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-emerald-200">
                      <div
                        className="h-full bg-emerald-600 transition-all duration-150"
                        style={{
                          width: `${Math.round(
                            (importProgress.current / Math.max(1, importProgress.total)) * 100
                          )}%`,
                        }}
                      />
                    </div>
                    <div className="truncate text-[11px] text-emerald-800">
                      Currently saving: <strong>{importProgress.currentName}</strong>
                    </div>
                  </div>
                )}

                {parseError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800">
                    {parseError}
                  </div>
                )}

                {/* Action buttons */}
                <div className="flex items-center justify-end gap-2.5 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    disabled={importingMembers}
                    onClick={closeImportModal}
                    className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={importingMembers || parseResult.validRows.length === 0}
                    onClick={handleExecuteImport}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50 transition active:scale-[0.98]"
                  >
                    {importingMembers ? (
                      <>
                        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        Importing Members...
                      </>
                    ) : (
                      <>
                        <Check className="h-4 w-4" />
                        Import {parseResult.validRows.length} Valid Member{parseResult.validRows.length === 1 ? '' : 's'}
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}


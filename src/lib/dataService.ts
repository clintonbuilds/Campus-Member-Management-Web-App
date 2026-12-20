import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { deleteApp, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, firebaseConfig, generateQrToken, normalizePhone } from './firebase';
import { DEFAULT_HALLS, getHallNameByNumber } from './seedData';
import { ALL_STARTER_DEVOTIONS } from './devotionsSeed';
import {
  AcademicLevel,
  AlumniDoc,
  AttendanceRecordDoc,
  DevotionDoc,
  DevotionStatus,
  DevotionType,
  EventDoc,
  EventType,
  ExpenseCategory,
  FinanceCategory,
  FinanceTransactionDoc,
  FirstTimerDoc,
  GeneralSettingsDoc,
  HallDoc,
  IncomeCategory,
  MemberDoc,
  OfflineAttendanceQueueItem,
  PaymentMethod,
  PledgeDoc,
  PromotionLogDoc,
  PublicEventDoc,
  QrCheckInResponse,
  SmsCampaignDoc,
  SmsConfigDoc,
  SmsLogDoc,
  SmsProviderType,
  StaffRole,
  StaffUserDoc,
  TransactionType,
  UserRole,
} from '../types/aposa';

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Honorarium / Guest Speaker',
  'Logistics & Transportation',
  'Refreshments & Food',
  'Welfare Support / Benevolence',
  'Sound & Media Equipment',
  'Hall Rental & Venues',
  'Stationery & Printing',
  'Other Expense',
];

export const INCOME_CATEGORIES: IncomeCategory[] = [
  'General Offering',
  'Welfare Dues',
  'Pledges',
  'Special Donation',
  'Other Income',
];

const OFFLINE_QUEUE_KEY = 'apocasa_offline_attendance_queue_v1';
const OFFLINE_ROSTER_CACHE_KEY = 'apocasa_offline_roster_cache_v1';
const ARKESEL_KEY_STORAGE_KEY = 'apocasa_arkesel_api_key_v1';

// ============================================================================
// TIMESTAMP & LOOKUP HELPERS
// ============================================================================

function tsToIso(val: unknown, fallback = new Date().toISOString()): string {
  if (!val) return fallback;
  if (typeof val === 'string') return val;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'object' && val !== null && 'toDate' in val) {
    try {
      return (val as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return fallback;
    }
  }
  return fallback;
}

function parseBirthParts(dob?: string): { birthMonth: number | null; birthDay: number | null } {
  if (!dob || !/^\d{4}-\d{2}-\d{2}$/.test(dob)) return { birthMonth: null, birthDay: null };
  const [, mm, dd] = dob.split('-').map(Number);
  return { birthMonth: mm || null, birthDay: dd || null };
}

function phoneIndexDocId(rawOrNormalizedPhone: string): string {
  const normalized = normalizePhone(rawOrNormalizedPhone).replace(/[^\d+]/g, '');
  return `p_${normalized}`;
}

function emailIndexDocId(email: string): string {
  return `e_${email.trim().toLowerCase()}`;
}

export function membershipIndexDocId(membershipId: string): string {
  const clean = membershipId.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  return `m_${clean}`;
}

export function generateInitials(fullName: string): string {
  const words = (fullName || '')
    .trim()
    .replace(/[^a-zA-Z\s]/g, '')
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'WM';
  const initials = words.map((w) => w[0].toUpperCase()).slice(0, 3).join('');
  return initials || 'WM';
}

export function formatMembershipId(
  initials: string,
  sequenceNumber: number,
  year: number = new Date().getFullYear()
): string {
  const cleanInitials = (initials || 'WM').toUpperCase().replace(/[^A-Z]/g, '') || 'WM';
  const paddedSeq = String(Math.max(1, Math.floor(sequenceNumber))).padStart(4, '0');
  const safeYear = Number(year) > 2000 ? year : new Date().getFullYear();
  const twoDigitYear = String(safeYear).slice(-2);
  return `${cleanInitials}WESCO${paddedSeq}${twoDigitYear}`;
}

/**
 * Normalizes any membership ID (legacy hyphenated e.g. "EJF-WESCO-0005-2026",
 * 4-digit year e.g. "EJFWESCO00052026", or variations) into canonical compact format:
 * <INITIALS>WESCO<SEQUENCE><YY> (e.g. "EJFWESCO000526").
 */
export function normalizeMembershipId(id?: string | null): string {
  if (!id) return '';
  const raw = id.trim().toUpperCase();
  // Match forms like EJF-WESCO-0005-2026, CA-WESCO-0006-2026, J-WESCO-0004-2026, EJFWESCO00052026, EJFWESCO000526
  const match = raw.match(/^([A-Z]+)[-_]?WESCO[-_]?(\d{1,6})[-_]?(?:20)?(\d{2})$/);
  if (match) {
    const initials = match[1];
    const seq = match[2].padStart(4, '0');
    const yy = match[3];
    return `${initials}WESCO${seq}${yy}`;
  }
  // Strip hyphens and underscores
  const stripped = raw.replace(/[-_\s]/g, '');
  // If ends with 20YY (e.g. 2026), strip the '20'
  if (/^([A-Z]+WESCO\d{4})20(\d{2})$/.test(stripped)) {
    return stripped.replace(/^([A-Z]+WESCO\d{4})20(\d{2})$/, '$1$2');
  }
  return stripped;
}

export async function assignNextMembershipId(
  fullName: string,
  year: number = new Date().getFullYear()
): Promise<string> {
  const counterRef = doc(db, 'systemCounters', 'membershipId');
  const initials = generateInitials(fullName);

  let initialSeed = 0;
  try {
    const counterSnap = await getDoc(counterRef);
    if (!counterSnap.exists()) {
      const membersSnap = await getDocs(collection(db, 'members'));
      initialSeed = membersSnap.size;
    }
  } catch {
    initialSeed = 0;
  }

  const assigned = await runTransaction(db, async (txn) => {
    const snap = await txn.get(counterRef);
    let nextSeq = 1;
    if (snap.exists()) {
      const data = snap.data();
      const curr = Number(data.currentSequence || 0);
      nextSeq = curr + 1;
    } else {
      nextSeq = Math.max(1, initialSeed + 1);
    }

    const generatedId = formatMembershipId(initials, nextSeq, year);

    txn.set(
      counterRef,
      {
        currentSequence: nextSeq,
        lastAssignedId: generatedId,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );

    return generatedId;
  });

  return assigned;
}

/**
 * Resolves a login identifier (which can either be a standard email address or an official
 * Membership ID such as "EJFWESCO000526") into the account's registered email address
 * for Firebase Authentication sign-in.
 */
/**
 * Maps a login identifier (canonical or legacy Membership ID, Phone Number, or Email)
 * to the corresponding registered email address in memberIndex
 * for Firebase Authentication sign-in.
 */
export async function resolveEmailForLogin(identifier: string): Promise<string> {
  const trimmed = (identifier || '').trim();
  if (!trimmed) {
    throw new Error('Please enter your Membership ID, Phone Number, or Email address.');
  }

  // If input is an email address, return lowercase normalized email
  if (trimmed.includes('@')) {
    return trimmed.toLowerCase();
  }

  // Build candidate docKeys to check in memberIndex
  const cleanWithDashes = trimmed.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const cleanAlphaNum = trimmed.toUpperCase().replace(/[^A-Z0-9]/g, '');

  const candidateKeys = new Set<string>();
  candidateKeys.add(`m_${cleanWithDashes}`);
  candidateKeys.add(`m_${cleanAlphaNum}`);

  // Check if input might be a phone number
  const normPhone = normalizePhone(trimmed);
  if (normPhone && normPhone.length >= 9) {
    candidateKeys.add(phoneIndexDocId(normPhone));
  }

  // If ends with 2-digit year (e.g. 26), also test 4-digit (2026)
  if (/-(\d{4})-(\d{2})$/.test(cleanWithDashes)) {
    candidateKeys.add(`m_${cleanWithDashes.replace(/-(\d{2})$/, '-20$1')}`);
  }
  // If ends with 4-digit year (e.g. 2026), also test 2-digit (26)
  if (/-(\d{4})-(20\d{2})$/.test(cleanWithDashes)) {
    candidateKeys.add(`m_${cleanWithDashes.replace(/-20(\d{2})$/, '-$1')}`);
  }
  // Also alphanumeric variants
  if (/20\d{2}$/.test(cleanAlphaNum)) {
    candidateKeys.add(`m_${cleanAlphaNum.replace(/20(\d{2})$/, '$1')}`);
  }
  if (/\d{2}$/.test(cleanAlphaNum) && !/\d{4}$/.test(cleanAlphaNum)) {
    candidateKeys.add(`m_${cleanAlphaNum.replace(/(\d{2})$/, '20$1')}`);
  }

  let docFoundWithoutEmail = false;

  for (const docKey of candidateKeys) {
    try {
      const snap = await getDoc(doc(db, 'memberIndex', docKey));
      if (snap.exists()) {
        const data = snap.data();
        const resolvedEmail =
          typeof data?.email === 'string' ? data.email.trim().toLowerCase() : '';
        if (resolvedEmail) {
          return resolvedEmail;
        }
        docFoundWithoutEmail = true;
      }
    } catch (err: any) {
      console.warn('Membership ID / Phone login resolution warning:', err);
    }
  }

  if (docFoundWithoutEmail) {
    throw new Error(
      `A fellowship record was found for "${trimmed}", but it does not have a registered email address yet. Please ask your General Secretary or Hall Executive to add your email, or create an account.`
    );
  }

  throw new Error(
    `No account found matching "${trimmed}". Please double-check your Membership ID, phone number, or sign in using your registered email address.`
  );
}

// ============================================================================
// OFFLINE ATTENDANCE LOCAL CACHE & SYNC QUEUE
// ============================================================================

export interface CachedAttendanceBundle {
  cachedAt: string;
  members: MemberDoc[];
  events: EventDoc[];
  attendanceByEvent: Record<string, AttendanceRecordDoc[]>;
}

export function saveOfflineAttendanceBundle(bundle: CachedAttendanceBundle): void {
  try {
    localStorage.setItem(OFFLINE_ROSTER_CACHE_KEY, JSON.stringify(bundle));
  } catch {
    // Ignore storage quota warnings
  }
}

export function loadOfflineAttendanceBundle(): CachedAttendanceBundle | null {
  try {
    const raw = localStorage.getItem(OFFLINE_ROSTER_CACHE_KEY);
    return raw ? (JSON.parse(raw) as CachedAttendanceBundle) : null;
  } catch {
    return null;
  }
}

export function getOfflineAttendanceQueue(): OfflineAttendanceQueueItem[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    return raw ? (JSON.parse(raw) as OfflineAttendanceQueueItem[]) : [];
  } catch {
    return [];
  }
}

function setOfflineAttendanceQueue(items: OfflineAttendanceQueueItem[]): void {
  localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items));
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('apocasa:offline-queue-changed'));
  }
}

export function enqueueOfflineAttendance(item: OfflineAttendanceQueueItem): OfflineAttendanceQueueItem[] {
  const current = getOfflineAttendanceQueue();
  const filtered = current.filter(
    (q) => !(q.eventId === item.eventId && q.memberId === item.memberId)
  );
  const next = [...filtered, item];
  setOfflineAttendanceQueue(next);
  return next;
}

// ============================================================================
// FIRST-RUN SYSTEM BOOTSTRAP & ROLE RESOLUTION
// ============================================================================

export async function isSystemBootstrapped(): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'bootstrap'));
    return snap.exists();
  } catch {
    return true;
  }
}

export async function fetchProvisionedStaffProfile(
  uid: string,
  email?: string
): Promise<{
  uid: string;
  email: string;
  fullName: string;
  role: UserRole;
  hallId: number | null;
  bootstrappedNow: boolean;
} | null> {
  const staffRef = doc(db, 'staffUsers', uid);
  const staffSnap = await getDoc(staffRef);
  if (staffSnap.exists()) {
    const data = staffSnap.data() as StaffUserDoc;
    const isSuperAdmin = data.role === 'super_admin';
    if (!isSuperAdmin && data.isActive === false) {
      throw new Error('This officer account has been disabled by the Super Admin.');
    }
    return {
      uid,
      email: data.email || email || '',
      fullName: data.fullName || data.email || 'APOCASA Officer',
      role: data.role,
      hallId: data.role === 'hall_executive' ? data.hallId : null,
      bootstrappedNow: false,
    };
  }

  // Check pending staffInvites by email
  const cleanEmail = (email || '').trim().toLowerCase();
  if (cleanEmail) {
    const inviteRef = doc(db, 'staffInvites', cleanEmail);
    try {
      const inviteSnap = await getDoc(inviteRef);
      if (inviteSnap.exists()) {
        const inv = inviteSnap.data() as {
          fullName?: string;
          role: StaffRole;
          hallId?: number | null;
          isActive?: boolean;
        };
        if (inv.isActive === false) {
          throw new Error('This officer invitation has been disabled by the Super Admin.');
        }
        const assignedHallId = inv.role === 'hall_executive' ? inv.hallId ?? 1 : null;
        await setDoc(staffRef, {
          uid,
          fullName: inv.fullName || cleanEmail,
          email: cleanEmail,
          role: inv.role,
          hallId: assignedHallId,
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await deleteDoc(inviteRef).catch(() => {});
        return {
          uid,
          email: cleanEmail,
          fullName: inv.fullName || cleanEmail,
          role: inv.role,
          hallId: assignedHallId,
          bootstrappedNow: false,
        };
      }
    } catch (err: any) {
      if (err?.message?.includes('disabled')) throw err;
    }
  }

  return null;
}

export async function resolveAuthenticatedProfile(params: {
  uid: string;
  email: string;
  displayName?: string | null;
}): Promise<{
  uid: string;
  email: string;
  fullName: string;
  role: UserRole;
  hallId: number | null;
  bootstrappedNow: boolean;
  membershipId?: string;
}> {
  const cleanEmail = params.email.trim().toLowerCase();
  const fallbackName = params.displayName?.trim() || cleanEmail || 'APOCASA User';

  // 1. Existing active/disabled staff document
  const staffRef = doc(db, 'staffUsers', params.uid);
  const staffSnap = await getDoc(staffRef);
  if (staffSnap.exists()) {
    const data = staffSnap.data() as StaffUserDoc;
    const isSuperAdmin = data.role === 'super_admin';
    if (!isSuperAdmin && data.isActive === false) {
      throw new Error('This officer account has been disabled by the Super Admin.');
    }
    return {
      uid: params.uid,
      email: data.email || cleanEmail,
      fullName: data.fullName || fallbackName,
      role: data.role,
      hallId: data.role === 'hall_executive' ? data.hallId : null,
      bootstrappedNow: false,
    };
  }

  // 2. Pending staff invite by verified email
  if (cleanEmail) {
    const inviteRef = doc(db, 'staffInvites', cleanEmail);
    let inviteSnap: Awaited<ReturnType<typeof getDoc>> | null = null;
    try {
      inviteSnap = await getDoc(inviteRef);
    } catch {
      inviteSnap = null;
    }

    if (inviteSnap && inviteSnap.exists()) {
      const inv = inviteSnap.data() as {
        fullName?: string;
        role: StaffRole;
        hallId?: number | null;
        isActive?: boolean;
      };
      if (inv.isActive === false) {
        throw new Error('This officer invitation has been disabled by the Super Admin.');
      }
      const assignedHallId = inv.role === 'hall_executive' ? inv.hallId ?? 1 : null;
      await setDoc(staffRef, {
        uid: params.uid,
        fullName: inv.fullName || fallbackName,
        email: cleanEmail,
        role: inv.role,
        hallId: assignedHallId,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await deleteDoc(inviteRef).catch(() => {});
      return {
        uid: params.uid,
        email: cleanEmail,
        fullName: inv.fullName || fallbackName,
        role: inv.role,
        hallId: assignedHallId,
        bootstrappedNow: false,
      };
    }
  }

  // 3. First-time system bootstrap (only if settings/bootstrap does not exist yet)
  const bootstrapRef = doc(db, 'settings', 'bootstrap');
  const bootstrapSnap = await getDoc(bootstrapRef);
  if (!bootstrapSnap.exists()) {
    const batch = writeBatch(db);
    batch.set(bootstrapRef, {
      initialized: true,
      initializedByUid: params.uid,
      initializedAt: serverTimestamp(),
    });
    batch.set(staffRef, {
      uid: params.uid,
      fullName: fallbackName,
      email: cleanEmail,
      role: 'super_admin',
      hallId: null,
      isActive: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const hall of DEFAULT_HALLS) {
      batch.set(doc(db, 'halls', String(hall.hallNumber)), {
        hallNumber: hall.hallNumber,
        name: hall.name,
        description: hall.description,
        genderCategory: hall.genderCategory || (hall.hallNumber <= 4 ? 'female' : 'male'),
        isActive: hall.isActive,
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'settings', 'general'), {
      fellowshipName: 'APOCASA — Campus Fellowship',
      shortName: 'APOCASA',
      currency: 'GHS',
      currentSemester: '2026/2027 - Semester 1',
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'settings', 'smsConfig'), {
      activeProvider: 'arkesel',
      senderId: 'APOCASA',
      welcomeSmsEnabled: true,
      welcomeSmsTemplate:
        'Welcome to APOCASA, {{firstName}}! We are blessed to have you worship with us. Your {{hallName}} Executive will reach out shortly.',
      birthdaySmsEnabled: true,
      birthdaySmsTemplate:
        'Happy Birthday {{firstName}}! APOCASA Campus Fellowship celebrates God’s grace over your life today.',
      hasArkeselKey: false,
      hasHubtelKeys: false,
      hasTwilioKeys: false,
      updatedByUid: params.uid,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    return {
      uid: params.uid,
      email: cleanEmail,
      fullName: fallbackName,
      role: 'super_admin',
      hallId: null,
      bootstrappedNow: true,
    };
  }

  // 4. Regular verified Fellowship Member
  let memberName = fallbackName;
  let memberHallId: number | null = null;
  let membershipId: string | undefined = undefined;
  try {
    const mem = await fetchMemberProfileForUser(params.uid, cleanEmail);
    if (mem) {
      memberName = mem.fullName || fallbackName;
      memberHallId = mem.hallId;
      membershipId = mem.membershipId;
    }
  } catch {
    // Continue with fallback profile
  }

  return {
    uid: params.uid,
    email: cleanEmail,
    fullName: memberName,
    role: 'member',
    hallId: memberHallId,
    bootstrappedNow: false,
    membershipId,
  };
}

// ============================================================================
// HALLS & GENERAL SETTINGS (with short-TTL in-memory cache + promise deduplication)
// ============================================================================

const HALLS_CACHE_TTL_MS = 5 * 60_000;
const SETTINGS_CACHE_TTL_MS = 2 * 60_000;

let cachedHallsEntry: { data: HallDoc[]; expiresAt: number } | null = null;
let hallsInFlight: Promise<HallDoc[]> | null = null;

let cachedSettingsEntry: { data: GeneralSettingsDoc; expiresAt: number } | null = null;
let settingsInFlight: Promise<GeneralSettingsDoc> | null = null;

export function invalidateReferenceCaches(): void {
  cachedHallsEntry = null;
  hallsInFlight = null;
  cachedSettingsEntry = null;
  settingsInFlight = null;
}

export async function fetchHalls(forceRefresh: boolean = false): Promise<HallDoc[]> {
  const now = Date.now();
  if (!forceRefresh && cachedHallsEntry && cachedHallsEntry.expiresAt > now) {
    return cachedHallsEntry.data;
  }
  if (!forceRefresh && hallsInFlight) {
    return hallsInFlight;
  }

  hallsInFlight = (async () => {
    try {
      const snap = await getDocs(collection(db, 'halls'));
      if (snap.empty) {
        cachedHallsEntry = { data: DEFAULT_HALLS, expiresAt: Date.now() + 60_000 };
        return DEFAULT_HALLS;
      }
      const list = snap.docs
        .map((d) => {
          const data = d.data();
          const num = Number(data.hallNumber || d.id);
          return {
            id: d.id,
            hallNumber: num,
            name: String(data.name || getHallNameByNumber(num)),
            description: String(data.description || ''),
            genderCategory:
              data.genderCategory === 'female' || data.genderCategory === 'male'
                ? data.genderCategory
                : num <= 4
                ? 'female'
                : 'male',
            isActive: data.isActive !== false,
            updatedAt: tsToIso(data.updatedAt),
          } as HallDoc;
        })
        .sort((a, b) => a.hallNumber - b.hallNumber);

      cachedHallsEntry = { data: list, expiresAt: Date.now() + HALLS_CACHE_TTL_MS };
      return list;
    } catch {
      return DEFAULT_HALLS;
    } finally {
      hallsInFlight = null;
    }
  })();

  return hallsInFlight;
}

export function getNextAutoPromotionDate(
  month: number = 9,
  day: number = 1,
  lastAutoPromotedYear?: number | null
): Date {
  const now = new Date();
  const currentYear = now.getFullYear();
  const makeDate = (yr: number) => {
    const safeMonth = Math.min(12, Math.max(1, Math.round(month)));
    const maxDay = new Date(yr, safeMonth, 0).getDate();
    return new Date(yr, safeMonth - 1, Math.min(Math.max(1, Math.round(day)), maxDay), 0, 0, 0, 0);
  };

  if (typeof lastAutoPromotedYear === 'number' && lastAutoPromotedYear >= currentYear) {
    return makeDate(lastAutoPromotedYear + 1);
  }
  return makeDate(currentYear);
}

/**
 * Computes a safe `lastAutoPromotedYear` value when saving a new auto-promotion schedule:
 * - If the selected Month/Day is strictly in the future this calendar year -> returns `currentYear - 1`
 *   so the schedule fires automatically later this year.
 * - If the selected Month/Day is today or already passed this calendar year -> returns `currentYear`
 *   so saving settings never unexpectedly graduates members mid-semester; next run is next year.
 */
export function computeLastPromotedYearForSchedule(month: number, day: number): number {
  const now = new Date();
  const currentYear = now.getFullYear();
  const todayStart = new Date(currentYear, now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const safeMonth = Math.min(12, Math.max(1, Math.round(month)));
  const maxDay = new Date(currentYear, safeMonth, 0).getDate();
  const thisYearRun = new Date(
    currentYear,
    safeMonth - 1,
    Math.min(Math.max(1, Math.round(day)), maxDay),
    0,
    0,
    0,
    0
  );
  return thisYearRun.getTime() > todayStart.getTime() ? currentYear - 1 : currentYear;
}

export async function fetchGeneralSettings(
  forceRefresh: boolean = false
): Promise<GeneralSettingsDoc> {
  const now = Date.now();
  if (!forceRefresh && cachedSettingsEntry && cachedSettingsEntry.expiresAt > now) {
    return cachedSettingsEntry.data;
  }
  if (!forceRefresh && settingsInFlight) {
    return settingsInFlight;
  }

  settingsInFlight = (async () => {
    try {
      const snap = await getDoc(doc(db, 'settings', 'general'));
      const currentYear = new Date().getFullYear();
      const defaultLastYear = computeLastPromotedYearForSchedule(9, 1);

      let result: GeneralSettingsDoc;
      if (!snap.exists()) {
        result = {
          fellowshipName: 'APOCASA — Campus Fellowship',
          shortName: 'APOCASA',
          currency: 'GHS',
          currentSemester: `${currentYear}/${currentYear + 1} - Semester 1`,
          autoPromoteEnabled: true,
          autoPromoteMonth: 9,
          autoPromoteDay: 1,
          lastAutoPromotedYear: defaultLastYear,
        };
      } else {
        const d = snap.data();
        const month =
          typeof d.autoPromoteMonth === 'number' &&
          d.autoPromoteMonth >= 1 &&
          d.autoPromoteMonth <= 12
            ? d.autoPromoteMonth
            : 9;
        const day =
          typeof d.autoPromoteDay === 'number' && d.autoPromoteDay >= 1 && d.autoPromoteDay <= 31
            ? d.autoPromoteDay
            : 1;
        result = {
          fellowshipName: String(d.fellowshipName || 'APOCASA — Campus Fellowship'),
          shortName: String(d.shortName || 'APOCASA'),
          currency: String(d.currency || 'GHS'),
          currentSemester: String(
            d.currentSemester || `${currentYear}/${currentYear + 1} - Semester 1`
          ),
          autoPromoteEnabled:
            typeof d.autoPromoteEnabled === 'boolean' ? d.autoPromoteEnabled : true,
          autoPromoteMonth: month,
          autoPromoteDay: day,
          lastAutoPromotedYear:
            typeof d.lastAutoPromotedYear === 'number'
              ? d.lastAutoPromotedYear
              : d.lastAutoPromotedYear === null
              ? null
              : computeLastPromotedYearForSchedule(month, day),
        };
      }

      cachedSettingsEntry = { data: result, expiresAt: Date.now() + SETTINGS_CACHE_TTL_MS };
      return result;
    } finally {
      settingsInFlight = null;
    }
  })();

  return settingsInFlight;
}

export async function updateGeneralSettings(settings: GeneralSettingsDoc): Promise<void> {
  const payload: Record<string, any> = {
    fellowshipName: settings.fellowshipName.trim(),
    shortName: settings.shortName.trim(),
    currency: settings.currency.trim(),
    currentSemester: settings.currentSemester.trim(),
    updatedAt: serverTimestamp(),
  };

  if (typeof settings.autoPromoteEnabled === 'boolean') {
    payload.autoPromoteEnabled = settings.autoPromoteEnabled;
  }
  if (typeof settings.autoPromoteMonth === 'number') {
    payload.autoPromoteMonth = Math.min(12, Math.max(1, Math.round(settings.autoPromoteMonth)));
  }
  if (typeof settings.autoPromoteDay === 'number') {
    payload.autoPromoteDay = Math.min(31, Math.max(1, Math.round(settings.autoPromoteDay)));
  }
  if (settings.lastAutoPromotedYear !== undefined) {
    payload.lastAutoPromotedYear =
      settings.lastAutoPromotedYear === null
        ? null
        : Math.min(2100, Math.max(2000, Math.round(settings.lastAutoPromotedYear)));
  }

  await setDoc(doc(db, 'settings', 'general'), payload, { merge: true });
  cachedSettingsEntry = null;
  settingsInFlight = null;
}

// ============================================================================
// STAFF USERS & RBAC (SUPER ADMIN ONLY)
// ============================================================================

export async function fetchStaffUsers(actorRole: UserRole): Promise<StaffUserDoc[]> {
  if (actorRole !== 'super_admin') {
    throw new Error('Only Super Admin can view Staff Accounts & RBAC.');
  }
  const [staffSnap, invitesSnap] = await Promise.all([
    getDocs(collection(db, 'staffUsers')),
    getDocs(collection(db, 'staffInvites')),
  ]);

  const rawActiveStaff: StaffUserDoc[] = staffSnap.docs.map((d) => {
    const data = d.data();
    return {
      uid: d.id,
      fullName: String(data.fullName || ''),
      email: String(data.email || '').trim().toLowerCase(),
      role: data.role as StaffRole,
      hallId: data.role === 'hall_executive' ? Number(data.hallId || 1) : null,
      isActive: data.isActive !== false,
      createdAt: tsToIso(data.createdAt),
    };
  });

  // Deduplicate active staff by email to avoid visual duplicates
  const activeStaff: StaffUserDoc[] = [];
  const seenEmails = new Set<string>();
  for (const s of rawActiveStaff) {
    if (s.email && seenEmails.has(s.email)) continue;
    if (s.email) seenEmails.add(s.email);
    activeStaff.push(s);
  }

  // Exclude invites for emails that already have an active staff record or duplicate invites
  const pendingInvites: StaffUserDoc[] = invitesSnap.docs
    .filter((d) => {
      const inviteEmail = String(d.data()?.email || d.id).trim().toLowerCase();
      if (!inviteEmail || seenEmails.has(inviteEmail)) {
        deleteDoc(d.ref).catch(() => {});
        return false;
      }
      seenEmails.add(inviteEmail);
      return true;
    })
    .map((d) => {
      const data = d.data();
      return {
        uid: `invite:${d.id}`,
        fullName: `${String(data.fullName || d.id)} (Pending Sign-In)`,
        email: String(data.email || d.id),
        role: data.role as StaffRole,
        hallId: data.role === 'hall_executive' ? Number(data.hallId || 1) : null,
        isActive: data.isActive !== false,
        createdAt: tsToIso(data.createdAt),
      };
    });

  return [...activeStaff, ...pendingInvites].sort((a, b) =>
    a.fullName.localeCompare(b.fullName)
  );
}

export interface StaffMutationResult {
  outcome: 'created_direct' | 'invited_existing_auth' | 'updated';
  email?: string;
  resetEmailSent?: boolean;
}

export async function createOrUpdateStaffUser(payload: {
  actorRole: UserRole;
  actorUid?: string;
  action: 'create' | 'updateRole' | 'toggleActive' | 'remove';
  uid?: string;
  fullName?: string;
  email?: string;
  password?: string;
  role?: StaffRole;
  hallId?: number | null;
  isActive?: boolean;
}): Promise<StaffMutationResult> {
  if (payload.actorRole !== 'super_admin') {
    throw new Error('Only Super Admin can manage Staff Accounts & RBAC.');
  }

  if (payload.action === 'create') {
    const cleanEmail = (payload.email || '').trim().toLowerCase();
    const cleanName = (payload.fullName || '').trim();
    const assignedRole: StaffRole = payload.role || 'organizing_team';
    const assignedHallId = assignedRole === 'hall_executive' ? payload.hallId ?? 1 : null;

    if (!cleanName) throw new Error('Please enter the officer full name.');
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error('Please enter a valid officer email address.');
    }
    if (!payload.password || payload.password.length < 6) {
      throw new Error('Password must be at least 6 characters.');
    }

    // Check existing staffUsers or pending staffInvites
    const [existingStaffSnap, existingInviteSnap] = await Promise.all([
      getDocs(query(collection(db, 'staffUsers'), where('email', '==', cleanEmail), limit(1))),
      getDoc(doc(db, 'staffInvites', cleanEmail)),
    ]);
    if (!existingStaffSnap.empty) {
      throw new Error(`An officer account with email "${cleanEmail}" already exists.`);
    }
    if (existingInviteSnap.exists()) {
      throw new Error(
        `An officer invitation for "${cleanEmail}" is already pending sign-in. Remove it first if you need to re-add it.`
      );
    }

    // Create Firebase Auth user using a secondary app instance so the Super Admin stays signed in
    const secondaryApp = initializeApp(firebaseConfig, `staff-prov-${Date.now()}`);
    const secondaryAuth = getAuth(secondaryApp);
    try {
      const cred = await createUserWithEmailAndPassword(
        secondaryAuth,
        cleanEmail,
        payload.password
      );
      const createdUid = cred.user.uid;
      await setDoc(doc(db, 'staffUsers', createdUid), {
        uid: createdUid,
        fullName: cleanName,
        email: cleanEmail,
        role: assignedRole,
        hallId: assignedHallId,
        isActive: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await sendEmailVerification(cred.user).catch(() => {});
      await signOut(secondaryAuth).catch(() => {});
      return { outcome: 'created_direct', email: cleanEmail };
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (code === 'auth/email-already-in-use') {
        // User already has a Firebase Auth account — grant role via staffInvites on next sign-in
        // and send a password reset email so they can set a password if needed.
        await setDoc(doc(db, 'staffInvites', cleanEmail), {
          email: cleanEmail,
          fullName: cleanName,
          role: assignedRole,
          hallId: assignedHallId,
          isActive: true,
          createdByUid: payload.actorUid || auth.currentUser?.uid || 'super_admin',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        let resetEmailSent = false;
        try {
          await sendPasswordResetEmail(secondaryAuth, cleanEmail);
          resetEmailSent = true;
        } catch {
          resetEmailSent = false;
        }
        return { outcome: 'invited_existing_auth', email: cleanEmail, resetEmailSent };
      }
      throw err;
    } finally {
      await deleteApp(secondaryApp).catch(() => {});
    }
  }

  if (!payload.uid) return { outcome: 'updated' };
  const isInvite = payload.uid.startsWith('invite:');
  const targetDocRef = isInvite
    ? doc(db, 'staffInvites', payload.uid.replace(/^invite:/, ''))
    : doc(db, 'staffUsers', payload.uid);

  if (payload.action === 'updateRole') {
    const nextRole = payload.role || 'organizing_team';
    await updateDoc(targetDocRef, {
      role: nextRole,
      hallId: nextRole === 'hall_executive' ? payload.hallId ?? 1 : null,
      updatedAt: serverTimestamp(),
    });
  } else if (payload.action === 'toggleActive') {
    if (payload.actorUid && payload.uid === payload.actorUid) {
      throw new Error('You cannot disable your own active account.');
    }
    const currentSnap = await getDoc(targetDocRef);
    if (currentSnap.exists() && currentSnap.data()?.role === 'super_admin') {
      throw new Error('The Super Admin account cannot be disabled.');
    }
    await updateDoc(targetDocRef, {
      isActive: Boolean(payload.isActive),
      updatedAt: serverTimestamp(),
    });
  } else if (payload.action === 'remove') {
    if (!isInvite && payload.actorUid && payload.uid === payload.actorUid) {
      throw new Error('You cannot remove your own active account.');
    }
    // Revoking an officer removes their executive permissions in staffUsers.
    // Their fellowship member profile and login account remain intact so they revert to standard member access.
    await deleteDoc(targetDocRef);
  }
  return { outcome: 'updated' };
}

/**
 * Assigns an executive/officer staff role to an existing registered fellowship member
 * without changing or resetting their password. The member logs in with their existing
 * password (or Membership ID) and immediately accesses their assigned role.
 */
export async function assignStaffRoleToMember(payload: {
  actorRole: UserRole;
  actorUid: string;
  member: MemberDoc;
  role: StaffRole;
  hallId?: number | null;
}): Promise<{ outcome: 'assigned_direct' | 'invited'; email: string }> {
  if (payload.actorRole !== 'super_admin') {
    throw new Error('Only Super Admin can assign Staff Roles & RBAC.');
  }

  const cleanEmail = (payload.member.email || '').trim().toLowerCase();
  const cleanName = (payload.member.fullName || '').trim();
  const assignedRole: StaffRole = payload.role || 'hall_executive';
  const assignedHallId =
    assignedRole === 'hall_executive' ? (payload.hallId ?? payload.member.hallId ?? 1) : null;

  if (!cleanName) throw new Error('Member name is required.');
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error(`Member "${cleanName}" does not have a valid email address on file.`);
  }

  // 1. Check if an active staffUsers doc already exists with this member's ID or email
  const staffRef = doc(db, 'staffUsers', payload.member.id);
  const staffSnap = await getDoc(staffRef);

  if (staffSnap.exists()) {
    await updateDoc(staffRef, {
      fullName: cleanName,
      email: cleanEmail,
      role: assignedRole,
      hallId: assignedHallId,
      isActive: true,
      updatedAt: serverTimestamp(),
    });
    await deleteDoc(doc(db, 'staffInvites', cleanEmail)).catch(() => {});
    return { outcome: 'assigned_direct', email: cleanEmail };
  }

  const emailStaffSnap = await getDocs(
    query(collection(db, 'staffUsers'), where('email', '==', cleanEmail), limit(1))
  );
  if (!emailStaffSnap.empty) {
    const existingDoc = emailStaffSnap.docs[0];
    await updateDoc(existingDoc.ref, {
      fullName: cleanName,
      role: assignedRole,
      hallId: assignedHallId,
      isActive: true,
      updatedAt: serverTimestamp(),
    });
    await deleteDoc(doc(db, 'staffInvites', cleanEmail)).catch(() => {});
    return { outcome: 'assigned_direct', email: cleanEmail };
  }

  // 2. Member does not have a staffUsers doc yet.
  // Direct creation in staffUsers (using member.id as UID)
  let directCreated = false;
  try {
    const now = serverTimestamp();
    await setDoc(staffRef, {
      uid: payload.member.id,
      fullName: cleanName,
      email: cleanEmail,
      role: assignedRole,
      hallId: assignedHallId,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
    directCreated = true;
  } catch (err) {
    console.warn('Direct staffUsers write note:', err);
  }

  // Guarantee staffInvites entry as well so auth claims it on login with their existing password
  const inviteRef = doc(db, 'staffInvites', cleanEmail);
  await setDoc(
    inviteRef,
    {
      email: cleanEmail,
      fullName: cleanName,
      role: assignedRole,
      hallId: assignedHallId,
      isActive: true,
      createdByUid: payload.actorUid || 'super_admin',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  return { outcome: directCreated ? 'assigned_direct' : 'invited', email: cleanEmail };
}

// ============================================================================
// MEMBERS, SELF-REGISTRATION, PROMOTION & ALUMNI
// ============================================================================

function docToMember(id: string, data: Record<string, unknown>): MemberDoc {
  const hallId = Number(data.hallId || 1);
  const rawMembershipId =
    typeof data.membershipId === 'string' && data.membershipId.trim()
      ? data.membershipId.trim()
      : undefined;
  const membershipId = rawMembershipId ? normalizeMembershipId(rawMembershipId) : undefined;

  return {
    id,
    membershipId,
    fullName: String(data.fullName || ''),
    phone: String(data.phone || ''),
    email: String(data.email || ''),
    academicLevel: (Number(data.academicLevel || 100) as AcademicLevel) || 100,
    hallId,
    hallName: String(data.hallName || getHallNameByNumber(hallId)),
    roomNumber: typeof data.roomNumber === 'string' ? data.roomNumber : '',
    gender: data.gender === 'male' || data.gender === 'female' ? data.gender : '',
    programOfStudy: typeof data.programOfStudy === 'string' ? data.programOfStudy : '',
    dateOfBirth: typeof data.dateOfBirth === 'string' ? data.dateOfBirth : '',
    birthMonth: typeof data.birthMonth === 'number' ? data.birthMonth : null,
    birthDay: typeof data.birthDay === 'number' ? data.birthDay : null,
    status: data.status === 'inactive' ? 'inactive' : 'active',
    joinedVia:
      data.joinedVia === 'self_register' || data.joinedVia === 'first_timer_conversion'
        ? data.joinedVia
        : 'admin',
    createdAt: tsToIso(data.createdAt),
    updatedAt: data.updatedAt ? tsToIso(data.updatedAt) : undefined,
  };
}

export async function fetchMembers(role: UserRole, hallId: number | null): Promise<MemberDoc[]> {
  if (role === 'member' || role === 'financial_secretary') return [];
  const membersCol = collection(db, 'members');
  const q =
    role === 'hall_executive' && hallId
      ? query(membersCol, where('hallId', '==', hallId))
      : membersCol;
  const snap = await getDocs(q);
  const list = snap.docs.map((d) => docToMember(d.id, d.data()));
  return list.sort((a, b) => a.fullName.localeCompare(b.fullName));
}

export function subscribeToMembers(
  role: UserRole,
  hallId: number | null,
  onChange: (members: MemberDoc[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (role === 'member' || role === 'financial_secretary') {
    onChange([]);
    return () => {};
  }
  const membersCol = collection(db, 'members');
  const q =
    role === 'hall_executive' && hallId
      ? query(membersCol, where('hallId', '==', hallId))
      : membersCol;
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => docToMember(d.id, d.data()))
        .sort((a, b) => a.fullName.localeCompare(b.fullName));
      onChange(list);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function createMember(input: {
  fullName: string;
  phone: string;
  email: string;
  academicLevel: AcademicLevel;
  hallId: number;
  hallName: string;
  roomNumber?: string;
  gender?: 'male' | 'female' | '';
  programOfStudy?: string;
  dateOfBirth?: string;
  joinedVia?: MemberDoc['joinedVia'];
  customId?: string;
  membershipId?: string;
}): Promise<MemberDoc> {
  const normalizedPhone = normalizePhone(input.phone);
  if (!normalizedPhone || normalizedPhone.length < 10) {
    throw new Error('Please enter a valid phone number.');
  }
  const cleanEmail = input.email.trim().toLowerCase();
  const cleanName = input.fullName.trim();
  const { birthMonth, birthDay } = parseBirthParts(input.dateOfBirth);

  // Index phone in privacy-safe memberIndex (allows shared/reassigned numbers without hard-blocking registration)
  const phoneIdxRef = doc(db, 'memberIndex', phoneIndexDocId(normalizedPhone));

  // Generate or assign official Membership ID in format <INITIALS>WESCO<0001><YY> (e.g. EJFWESCO000526)
  const membershipId =
    input.membershipId?.trim() ||
    (await assignNextMembershipId(cleanName, new Date().getFullYear()));

  const memberRef = input.customId
    ? doc(db, 'members', input.customId)
    : doc(collection(db, 'members'));
  const batch = writeBatch(db);
  const resolvedHallName = input.hallName || getHallNameByNumber(input.hallId);

  batch.set(
    memberRef,
    {
      membershipId,
      fullName: cleanName,
      phone: normalizedPhone,
      email: cleanEmail,
      academicLevel: input.academicLevel,
      hallId: input.hallId,
      hallName: resolvedHallName,
      roomNumber: input.roomNumber?.trim() || '',
      gender: input.gender || '',
      programOfStudy: input.programOfStudy?.trim() || '',
      dateOfBirth: birthMonth ? input.dateOfBirth || '' : '',
      birthMonth,
      birthDay,
      status: 'active',
      joinedVia: input.joinedVia || 'admin',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  const indexPayload: Record<string, any> = {
    memberId: memberRef.id,
    membershipId,
    fullName: cleanName,
    hallId: input.hallId,
    hallName: resolvedHallName,
    academicLevel: input.academicLevel,
    status: 'active',
    updatedAt: serverTimestamp(),
  };
  if (cleanEmail) {
    indexPayload.email = cleanEmail;
  }

  batch.set(phoneIdxRef, indexPayload, { merge: true });

  if (cleanEmail) {
    batch.set(
      doc(db, 'memberIndex', emailIndexDocId(cleanEmail)),
      indexPayload,
      { merge: true }
    );
  }

  // Also register direct membership ID single-doc index for lightning-fast QR / Attendance lookups
  batch.set(
    doc(db, 'memberIndex', membershipIndexDocId(membershipId)),
    indexPayload,
    { merge: true }
  );
  // Also register compact unhyphenated key for convenience
  const compactMembershipKey = `m_${membershipId.toUpperCase().replace(/[^A-Z0-9]/g, '')}`;
  batch.set(
    doc(db, 'memberIndex', compactMembershipKey),
    indexPayload,
    { merge: true }
  );

  await batch.commit();

  return {
    id: memberRef.id,
    membershipId,
    fullName: cleanName,
    phone: normalizedPhone,
    email: cleanEmail,
    academicLevel: input.academicLevel,
    hallId: input.hallId,
    hallName: resolvedHallName,
    roomNumber: input.roomNumber?.trim() || '',
    gender: input.gender || '',
    programOfStudy: input.programOfStudy?.trim() || '',
    dateOfBirth: birthMonth ? input.dateOfBirth || '' : '',
    birthMonth,
    birthDay,
    status: 'active',
    joinedVia: input.joinedVia || 'admin',
    createdAt: new Date().toISOString(),
  };
}

export interface BulkMemberInput {
  fullName: string;
  phone: string;
  email?: string;
  academicLevel: AcademicLevel;
  hallId: number;
  hallName?: string;
  roomNumber?: string;
  gender?: 'male' | 'female' | '';
  programOfStudy?: string;
  dateOfBirth?: string;
}

export interface BulkImportResult {
  total: number;
  successCount: number;
  failureCount: number;
  createdMembers: MemberDoc[];
  errors: { row: number; name: string; error: string }[];
}

export async function bulkImportMembers(params: {
  records: BulkMemberInput[];
  actorRole: UserRole;
  actorHallId: number | null;
  onProgress?: (progress: { current: number; total: number; currentName: string }) => void;
}): Promise<BulkImportResult> {
  const result: BulkImportResult = {
    total: params.records.length,
    successCount: 0,
    failureCount: 0,
    createdMembers: [],
    errors: [],
  };

  for (let i = 0; i < params.records.length; i++) {
    const item = params.records[i];
    params.onProgress?.({
      current: i + 1,
      total: params.records.length,
      currentName: item.fullName || `Row ${i + 1}`,
    });

    try {
      let effectiveHallId = item.hallId;
      if (params.actorRole === 'hall_executive' && params.actorHallId) {
        effectiveHallId = params.actorHallId;
      }
      const effectiveHallName =
        item.hallName || getHallNameByNumber(effectiveHallId);

      const created = await createMember({
        fullName: item.fullName,
        phone: item.phone,
        email: item.email || '',
        academicLevel: item.academicLevel || 100,
        hallId: effectiveHallId,
        hallName: effectiveHallName,
        gender: item.gender || '',
        programOfStudy: item.programOfStudy || '',
        dateOfBirth: item.dateOfBirth || '',
        roomNumber: item.roomNumber || '',
        joinedVia: 'admin',
      });

      result.createdMembers.push(created);
      result.successCount++;
    } catch (err) {
      result.failureCount++;
      result.errors.push({
        row: i + 1,
        name: item.fullName || `Row ${i + 1}`,
        error: err instanceof Error ? err.message : 'Unknown error saving member',
      });
    }
  }

  return result;
}

export async function updateMember(
  memberId: string,
  updates: Partial<Omit<MemberDoc, 'id' | 'createdAt'>>
): Promise<void> {
  const memberRef = doc(db, 'members', memberId);
  const existingSnap = await getDoc(memberRef);
  if (!existingSnap.exists()) throw new Error('Member not found.');
  const prev = docToMember(memberId, existingSnap.data());

  const birthParts =
    updates.dateOfBirth !== undefined ? parseBirthParts(updates.dateOfBirth) : {};
  const nextPhone = updates.phone ? normalizePhone(updates.phone) : prev.phone;
  const nextEmail =
    updates.email !== undefined ? updates.email.trim().toLowerCase() : prev.email;
  const nextName = updates.fullName !== undefined ? updates.fullName.trim() : prev.fullName;
  const nextHallId = updates.hallId ?? prev.hallId;
  const nextHallName = updates.hallName || getHallNameByNumber(nextHallId);
  const nextLevel = updates.academicLevel ?? prev.academicLevel;
  const nextStatus = updates.status ?? prev.status;
  const effectiveMembershipId = prev.membershipId || updates.membershipId;

  const batch = writeBatch(db);
  batch.update(memberRef, {
    ...updates,
    phone: nextPhone,
    email: nextEmail,
    fullName: nextName,
    hallId: nextHallId,
    hallName: nextHallName,
    academicLevel: nextLevel,
    status: nextStatus,
    ...birthParts,
    updatedAt: serverTimestamp(),
  });

  const idxPayload: Record<string, any> = {
    memberId,
    membershipId: effectiveMembershipId,
    fullName: nextName,
    hallId: nextHallId,
    hallName: nextHallName,
    academicLevel: nextLevel,
    status: nextStatus,
    updatedAt: serverTimestamp(),
  };
  if (nextEmail) {
    idxPayload.email = nextEmail;
  }

  if (prev.phone && prev.phone !== nextPhone) {
    batch.delete(doc(db, 'memberIndex', phoneIndexDocId(prev.phone)));
  }
  if (nextPhone) {
    batch.set(doc(db, 'memberIndex', phoneIndexDocId(nextPhone)), idxPayload, { merge: true });
  }

  if (prev.email && prev.email !== nextEmail) {
    batch.delete(doc(db, 'memberIndex', emailIndexDocId(prev.email)));
  }
  if (nextEmail) {
    batch.set(doc(db, 'memberIndex', emailIndexDocId(nextEmail)), idxPayload, { merge: true });
  }

  if (effectiveMembershipId) {
    batch.set(
      doc(db, 'memberIndex', membershipIndexDocId(effectiveMembershipId)),
      idxPayload,
      { merge: true }
    );
    const compactMembershipKey = `m_${effectiveMembershipId.toUpperCase().replace(/[^A-Z0-9]/g, '')}`;
    batch.set(
      doc(db, 'memberIndex', compactMembershipKey),
      idxPayload,
      { merge: true }
    );
  }

  await batch.commit();
}

export async function updateIndividualProfile(input: {
  uid: string;
  fullName: string;
  phone: string;
  hallId: number;
  hallName?: string;
  academicLevel: AcademicLevel;
  roomNumber?: string;
  programOfStudy?: string;
  gender?: 'male' | 'female' | '';
  dateOfBirth?: string;
}): Promise<MemberDoc> {
  const cleanName = input.fullName.trim();
  if (!cleanName || cleanName.length < 2) {
    throw new Error('Please enter your full name (at least 2 characters).');
  }
  const cleanPhone = normalizePhone(input.phone);
  if (!cleanPhone || cleanPhone.length < 10) {
    throw new Error('Please enter a valid phone number (at least 10 digits).');
  }

  const resolvedHallName = input.hallName || getHallNameByNumber(input.hallId);
  const memberRef = doc(db, 'members', input.uid);
  const snap = await getDoc(memberRef);

  if (snap.exists()) {
    await updateMember(input.uid, {
      fullName: cleanName,
      phone: cleanPhone,
      hallId: input.hallId,
      hallName: resolvedHallName,
      academicLevel: input.academicLevel,
      roomNumber: input.roomNumber?.trim() || '',
      programOfStudy: input.programOfStudy?.trim() || '',
      gender: input.gender || '',
      dateOfBirth: input.dateOfBirth || '',
    });
  } else {
    // If user record in members doesn't exist yet, create it
    const email = auth.currentUser?.email || '';
    await createMember({
      customId: input.uid,
      fullName: cleanName,
      phone: cleanPhone,
      email,
      hallId: input.hallId,
      hallName: resolvedHallName,
      academicLevel: input.academicLevel,
      roomNumber: input.roomNumber?.trim() || '',
      programOfStudy: input.programOfStudy?.trim() || '',
      gender: input.gender || '',
      dateOfBirth: input.dateOfBirth || '',
      joinedVia: 'self_register',
    });
  }

  // Update Firebase Auth displayName if available
  if (auth.currentUser) {
    try {
      await updateProfile(auth.currentUser, { displayName: cleanName });
    } catch {
      // Non-blocking
    }
  }

  // Also sync staffUsers profile if user is a staff officer
  try {
    const staffRef = doc(db, 'staffUsers', input.uid);
    const staffSnap = await getDoc(staffRef);
    if (staffSnap.exists()) {
      await updateDoc(staffRef, {
        fullName: cleanName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-blocking for pure members
  }

  const updatedSnap = await getDoc(memberRef);
  if (!updatedSnap.exists()) {
    throw new Error('Failed to retrieve updated member profile.');
  }
  return docToMember(input.uid, updatedSnap.data());
}

export async function deleteUserFromFirebaseAuth(params: {
  uid?: string;
  email?: string;
}): Promise<{ success: boolean; message?: string }> {
  const backendUrl =
    (import.meta as unknown as { env: { VITE_ADMIN_BACKEND_URL?: string } }).env
      .VITE_ADMIN_BACKEND_URL || 'https://admin-auth-service-production.up.railway.app';
  if (!backendUrl) return { success: false, message: 'No backend URL configured.' };

  try {
    const idToken = await auth.currentUser?.getIdToken();
    if (!idToken) return { success: false, message: 'Not authenticated.' };

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 7000);

    const res = await fetch(`${backendUrl.replace(/\/$/, '')}/api/delete-user`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(params),
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      console.warn('Backend Auth deletion note:', data.error || data.message);
      return { success: false, message: data.error || data.message };
    }
    console.log('Firebase Auth deletion response:', data);
    return { success: true, message: data.message };
  } catch (err) {
    console.warn('Backend Auth deletion request failed:', err);
    return { success: false, message: err instanceof Error ? err.message : 'Request failed' };
  }
}

export async function deleteMember(params: {
  memberId: string;
  member: MemberDoc;
  actorRole: UserRole;
  actorUid: string;
  actorEmail?: string;
}): Promise<void> {
  if (params.actorRole !== 'super_admin') {
    throw new Error('Only the Super Admin can permanently remove members from the Fellowship.');
  }

  const batch = writeBatch(db);
  const memRef = doc(db, 'members', params.memberId);
  batch.delete(memRef);

  // Clean up memberIndex lookup documents (phone, email, membership ID)
  if (params.member.phone) {
    const normPhone = normalizePhone(params.member.phone);
    if (normPhone) {
      batch.delete(doc(db, 'memberIndex', phoneIndexDocId(normPhone)));
    }
  }

  if (params.member.email) {
    const cleanEmail = params.member.email.trim().toLowerCase();
    if (cleanEmail) {
      batch.delete(doc(db, 'memberIndex', emailIndexDocId(cleanEmail)));
      batch.delete(doc(db, 'staffUsers', params.memberId));
      batch.delete(doc(db, 'staffInvites', cleanEmail));
    }
  }

  if (params.member.membershipId) {
    const rawId = params.member.membershipId.trim();
    batch.delete(doc(db, 'memberIndex', membershipIndexDocId(rawId)));
    const cleanAlpha = rawId.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleanAlpha) {
      batch.delete(doc(db, 'memberIndex', `m_${cleanAlpha}`));
    }
    const cleanDashes = rawId.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (cleanDashes && cleanDashes !== cleanAlpha) {
      batch.delete(doc(db, 'memberIndex', `m_${cleanDashes}`));
    }
  }

  await batch.commit();

  // Purge user from Firebase Authentication via the admin backend
  try {
    const cleanEmail = params.member.email ? params.member.email.trim().toLowerCase() : undefined;
    await deleteUserFromFirebaseAuth({
      uid: params.memberId,
      email: cleanEmail,
    });
  } catch (err) {
    console.warn('Firebase Auth user deletion notice:', err);
  }
}

export async function backfillMissingMembershipIds(): Promise<number> {
  try {
    const membersSnap = await getDocs(collection(db, 'members'));
    if (membersSnap.empty) return 0;

    let updatedCount = 0;
    for (const d of membersSnap.docs) {
      const data = d.data();
      let membershipId =
        typeof data.membershipId === 'string' && data.membershipId.trim()
          ? data.membershipId.trim()
          : '';
      const name = String(data.fullName || 'Member');
      const email = String(data.email || '').trim().toLowerCase();
      let needsDocUpdate = false;

      const oldId = membershipId;
      const normalized = normalizeMembershipId(membershipId);
      const isCanonicalCompact = /^[A-Z]{1,5}WESCO\d{4}\d{2}$/.test(normalized);

      if (normalized && isCanonicalCompact && normalized !== membershipId) {
        membershipId = normalized;
        needsDocUpdate = true;
      } else if (!membershipId || !isCanonicalCompact) {
        let year = new Date().getFullYear();
        const yearMatch = oldId ? oldId.match(/(20\d{2}|\d{2})$/) : null;
        if (yearMatch) {
          const parsedY = parseInt(yearMatch[1], 10);
          year = parsedY < 100 ? 2000 + parsedY : parsedY;
        } else {
          const createdAtIso = tsToIso(data.createdAt);
          const createdAtDate = new Date(createdAtIso);
          if (!Number.isNaN(createdAtDate.getTime()) && createdAtDate.getFullYear() > 2000) {
            year = createdAtDate.getFullYear();
          }
        }

        const seqMatch = oldId ? oldId.match(/(\d{4})/) : null;
        if (seqMatch) {
          const seq = parseInt(seqMatch[1], 10);
          membershipId = formatMembershipId(generateInitials(name), seq, year);
        } else {
          membershipId = await assignNextMembershipId(name, year);
        }
        needsDocUpdate = true;
      }

      const idxPayload: Record<string, any> = {
        memberId: d.id,
        membershipId,
        fullName: name,
        hallId: Number(data.hallId || 1),
        hallName: String(data.hallName || getHallNameByNumber(Number(data.hallId || 1))),
        academicLevel: Number(data.academicLevel || 100),
        status: data.status === 'inactive' ? 'inactive' : 'active',
        updatedAt: serverTimestamp(),
      };
      if (email) {
        idxPayload.email = email;
      }

      const batch = writeBatch(db);
      if (needsDocUpdate) {
        batch.update(doc(db, 'members', d.id), {
          membershipId,
          updatedAt: serverTimestamp(),
        });
      }

      const phone = normalizePhone(String(data.phone || ''));
      if (phone) {
        batch.set(
          doc(db, 'memberIndex', phoneIndexDocId(phone)),
          { membershipId, ...(email ? { email } : {}), updatedAt: serverTimestamp() },
          { merge: true }
        );
      }

      if (email) {
        batch.set(
          doc(db, 'memberIndex', emailIndexDocId(email)),
          { membershipId, email, updatedAt: serverTimestamp() },
          { merge: true }
        );
      }

      batch.set(
        doc(db, 'memberIndex', membershipIndexDocId(membershipId)),
        idxPayload,
        { merge: true }
      );

      // Also register compact unhyphenated key for convenience
      const compactMembershipKey = `m_${membershipId.toUpperCase().replace(/[^A-Z0-9]/g, '')}`;
      batch.set(
        doc(db, 'memberIndex', compactMembershipKey),
        idxPayload,
        { merge: true }
      );

      // Preserve backwards-compatibility for previously issued ID if updated
      if (oldId && oldId !== membershipId) {
        batch.set(
          doc(db, 'memberIndex', `m_${oldId.toUpperCase().replace(/[^A-Z0-9_-]/g, '')}`),
          idxPayload,
          { merge: true }
        );
      }

      await batch.commit();
      if (needsDocUpdate) {
        updatedCount++;
      }
    }

    return updatedCount;
  } catch (err) {
    console.warn('Membership ID backfill warning:', err);
    return 0;
  }
}

export async function submitPublicSelfRegistration(input: {
  fullName: string;
  phone: string;
  email: string;
  academicLevel: AcademicLevel;
  hallId: number;
  hallName: string;
  roomNumber?: string;
  programOfStudy?: string;
  gender?: 'male' | 'female' | '';
  dateOfBirth?: string;
}): Promise<{ hallName: string }> {
  const created = await createMember({ ...input, joinedVia: 'self_register' });
  return { hallName: created.hallName };
}

export async function registerSelfMember(input: {
  uid: string;
  fullName: string;
  phone: string;
  email: string;
  academicLevel: AcademicLevel;
  hallId: number;
  hallName?: string;
  roomNumber?: string;
  programOfStudy?: string;
  gender?: 'male' | 'female' | '';
  dateOfBirth?: string;
  isFirstTimer?: boolean;
  prayerRequest?: string;
  howHeard?: string;
}): Promise<{ memberId: string; hallName: string }> {
  const resolvedHallName = input.hallName || getHallNameByNumber(input.hallId);
  const created = await createMember({
    fullName: input.fullName,
    phone: input.phone,
    email: input.email,
    academicLevel: input.academicLevel,
    hallId: input.hallId,
    hallName: resolvedHallName,
    roomNumber: input.roomNumber,
    programOfStudy: input.programOfStudy,
    gender: input.gender,
    dateOfBirth: input.dateOfBirth,
    joinedVia: 'self_register',
    customId: input.uid,
  });

  if (input.isFirstTimer) {
    try {
      await submitFirstTimerSlip({
        fullName: input.fullName,
        phone: input.phone,
        email: input.email,
        academicLevel: input.academicLevel,
        hallId: input.hallId,
        hallName: resolvedHallName,
        roomNumber: input.roomNumber,
        dateOfBirth: input.dateOfBirth,
        howHeard: input.howHeard || 'Fellowship Self-Registration',
        prayerRequest: input.prayerRequest,
      });
    } catch (err) {
      console.warn('First-timer slip registration notice:', err);
    }
  }

  return { memberId: created.id, hallName: resolvedHallName };
}

export async function fetchMemberProfileForUser(
  uid: string,
  email: string
): Promise<MemberDoc | null> {
  try {
    const directSnap = await getDoc(doc(db, 'members', uid));
    if (directSnap.exists()) {
      return docToMember(directSnap.id, directSnap.data());
    }
    const cleanEmail = email.trim().toLowerCase();
    if (cleanEmail) {
      const idxSnap = await getDoc(doc(db, 'memberIndex', emailIndexDocId(cleanEmail)));
      if (idxSnap.exists()) {
        const memId = idxSnap.data()?.memberId;
        if (memId) {
          const mSnap = await getDoc(doc(db, 'members', memId));
          if (mSnap.exists()) {
            return docToMember(mSnap.id, mSnap.data());
          }
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function bulkPromoteMembers(params: {
  academicYear: string;
  graduationYear: number;
  actorUid?: string;
  skipSettingsUpdate?: boolean;
}): Promise<{ promotedCount: number; graduatedCount: number }> {
  const membersSnap = await getDocs(
    query(collection(db, 'members'), where('status', '==', 'active'))
  );
  if (membersSnap.empty) {
    return { promotedCount: 0, graduatedCount: 0 };
  }

  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  const dobRegex = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

  let promotedCount = 0;
  let graduatedCount = 0;
  let batch = writeBatch(db);
  let opCount = 0;

  const commitIfNeeded = async (force = false) => {
    if (opCount >= 350 || (force && opCount > 0)) {
      await batch.commit();
      batch = writeBatch(db);
      opCount = 0;
    }
  };

  for (const mDoc of membersSnap.docs) {
    const data = mDoc.data();
    const level = Number(data.academicLevel || 100) as AcademicLevel;
    const phone = String(data.phone || '').trim();
    const rawEmail = String(data.email || '').trim().toLowerCase();
    const validEmail = rawEmail && rawEmail.length <= 150 && emailRegex.test(rawEmail) ? rawEmail : '';
    const memberName = String(data.fullName || 'Fellowship Member').trim().slice(0, 120);
    const safeName = memberName.length >= 2 ? memberName : 'Fellowship Member';

    if (level === 400) {
      const membershipId =
        typeof data.membershipId === 'string' && data.membershipId.trim()
          ? data.membershipId.trim()
          : undefined;
      const rawDob = String(data.dateOfBirth || '').trim();
      const safeDob = dobRegex.test(rawDob) ? rawDob : '';
      const safePhone = phone.length >= 6 && phone.length <= 25 ? phone : '0000000000';

      batch.set(doc(db, 'alumni', mDoc.id), {
        fullName: safeName,
        phone: safePhone,
        email: validEmail,
        lastAcademicLevel: 400,
        hallId: Number(data.hallId || 1),
        hallName: String(data.hallName || getHallNameByNumber(Number(data.hallId || 1))),
        programOfStudy: String(data.programOfStudy || '').trim().slice(0, 120),
        dateOfBirth: safeDob,
        graduationYear: params.graduationYear,
        graduatedAt: serverTimestamp(),
        promotedByUid: params.actorUid || auth.currentUser?.uid || 'super_admin',
      });
      batch.delete(mDoc.ref);
      opCount += 2;
      if (phone) {
        batch.delete(doc(db, 'memberIndex', phoneIndexDocId(phone)));
        opCount += 1;
      }
      if (rawEmail) {
        batch.delete(doc(db, 'memberIndex', emailIndexDocId(rawEmail)));
        opCount += 1;
      }
      if (membershipId) {
        batch.delete(doc(db, 'memberIndex', membershipIndexDocId(membershipId)));
        opCount += 1;
        const cleanAlpha = membershipId.toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (cleanAlpha && `m_${cleanAlpha}` !== membershipIndexDocId(membershipId)) {
          batch.delete(doc(db, 'memberIndex', `m_${cleanAlpha}`));
          opCount += 1;
        }
      }
      graduatedCount += 1;
    } else if (level === 100 || level === 200 || level === 300) {
      const nextLevel = (level + 100) as AcademicLevel;
      const memberHallId = Number(data.hallId || 1);
      const memberHallName = String(data.hallName || getHallNameByNumber(memberHallId));
      const memberMembershipId =
        typeof data.membershipId === 'string' && data.membershipId.trim().length >= 6
          ? data.membershipId.trim()
          : undefined;
      const idxPayload: Record<string, any> = {
        memberId: mDoc.id,
        fullName: safeName,
        hallId: memberHallId,
        hallName: memberHallName,
        academicLevel: nextLevel,
        status: 'active',
        updatedAt: serverTimestamp(),
      };
      if (memberMembershipId) {
        idxPayload.membershipId = memberMembershipId;
      }
      if (validEmail) {
        idxPayload.email = validEmail;
      }
      batch.update(mDoc.ref, {
        academicLevel: nextLevel,
        updatedAt: serverTimestamp(),
      });
      opCount += 1;
      if (phone) {
        batch.set(doc(db, 'memberIndex', phoneIndexDocId(phone)), idxPayload);
        opCount += 1;
      }
      if (validEmail) {
        batch.set(doc(db, 'memberIndex', emailIndexDocId(validEmail)), idxPayload);
        opCount += 1;
      }
      if (memberMembershipId) {
        batch.set(doc(db, 'memberIndex', membershipIndexDocId(memberMembershipId)), idxPayload, { merge: true });
        opCount += 1;
        const cleanAlpha = memberMembershipId.toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (cleanAlpha && `m_${cleanAlpha}` !== membershipIndexDocId(memberMembershipId)) {
          batch.set(doc(db, 'memberIndex', `m_${cleanAlpha}`), idxPayload, { merge: true });
          opCount += 1;
        }
      }
      promotedCount += 1;
    }

    await commitIfNeeded(false);
  }

  await commitIfNeeded(true);

  await setDoc(doc(collection(db, 'promotionLogs')), {
    academicYear: params.academicYear,
    graduationYear: params.graduationYear,
    promotedCount,
    graduatedCount,
    executedByUid: params.actorUid || auth.currentUser?.uid || 'super_admin',
    createdAt: serverTimestamp(),
  });

  if (!params.skipSettingsUpdate) {
    try {
      await setDoc(
        doc(db, 'settings', 'general'),
        {
          lastAutoPromotedYear: params.graduationYear,
          currentSemester: `${params.academicYear} - Semester 1`,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch {
      // Non-critical if settings doc cannot be updated
    }
  }

  return { promotedCount, graduatedCount };
}

export async function promoteSingleMember(params: {
  member: MemberDoc;
  actorRole: UserRole;
  actorUid?: string;
  graduationYear?: number;
}): Promise<
  | { action: 'promoted'; previousLevel: AcademicLevel; nextLevel: AcademicLevel }
  | { action: 'graduated'; previousLevel: 400; graduationYear: number }
> {
  const currentLevel = Number(params.member.academicLevel || 100) as AcademicLevel;

  if (currentLevel === 400) {
    if (params.actorRole !== 'super_admin') {
      throw new Error('Only the Super Admin can graduate Level 400 members into the Alumni Archive.');
    }

    const gradYear = params.graduationYear || new Date().getFullYear();
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    const dobRegex = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

    const phone = String(params.member.phone || '').trim();
    const rawEmail = String(params.member.email || '').trim().toLowerCase();
    const validEmail = rawEmail && rawEmail.length <= 150 && emailRegex.test(rawEmail) ? rawEmail : '';
    const rawDob = String(params.member.dateOfBirth || '').trim();
    const safeDob = dobRegex.test(rawDob) ? rawDob : '';
    const cleanName = params.member.fullName.trim().slice(0, 120);
    const safeName = cleanName.length >= 2 ? cleanName : 'Fellowship Alumnus';
    const safePhone = phone.length >= 6 && phone.length <= 25 ? phone : '0000000000';

    const batch = writeBatch(db);
    batch.set(doc(db, 'alumni', params.member.id), {
      fullName: safeName,
      phone: safePhone,
      email: validEmail,
      lastAcademicLevel: 400,
      hallId: Number(params.member.hallId || 1),
      hallName: String(
        params.member.hallName || getHallNameByNumber(Number(params.member.hallId || 1))
      ),
      programOfStudy: String(params.member.programOfStudy || '').trim().slice(0, 120),
      dateOfBirth: safeDob,
      graduationYear: gradYear,
      graduatedAt: serverTimestamp(),
      promotedByUid: params.actorUid || auth.currentUser?.uid || 'super_admin',
    });

    batch.delete(doc(db, 'members', params.member.id));

    if (phone) {
      batch.delete(doc(db, 'memberIndex', phoneIndexDocId(phone)));
    }
    if (rawEmail) {
      batch.delete(doc(db, 'memberIndex', emailIndexDocId(rawEmail)));
    }
    if (params.member.membershipId) {
      const rawId = params.member.membershipId.trim();
      batch.delete(doc(db, 'memberIndex', membershipIndexDocId(rawId)));
      const cleanAlpha = rawId.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (cleanAlpha && `m_${cleanAlpha}` !== membershipIndexDocId(rawId)) {
        batch.delete(doc(db, 'memberIndex', `m_${cleanAlpha}`));
      }
    }

    await batch.commit();
    return { action: 'graduated', previousLevel: 400, graduationYear: gradYear };
  }

  const nextLevel = (currentLevel + 100) as AcademicLevel;
  await updateMember(params.member.id, {
    academicLevel: nextLevel,
  });

  return { action: 'promoted', previousLevel: currentLevel, nextLevel };
}

export async function demoteSingleMember(params: {
  member: MemberDoc;
}): Promise<{ previousLevel: AcademicLevel; nextLevel: AcademicLevel }> {
  const currentLevel = Number(params.member.academicLevel || 100) as AcademicLevel;
  if (currentLevel <= 100) {
    throw new Error(`${params.member.fullName} is already at Level 100 and cannot be demoted further.`);
  }
  const prevLevel = (currentLevel - 100) as AcademicLevel;
  await updateMember(params.member.id, {
    academicLevel: prevLevel,
  });
  return { previousLevel: currentLevel, nextLevel: prevLevel };
}

export async function restoreAlumniToMember(params: {
  alumnus: AlumniDoc;
  actorRole: UserRole;
}): Promise<MemberDoc> {
  if (params.actorRole !== 'super_admin') {
    throw new Error('Only the Super Admin can restore Alumni back into Active Members (Level 400).');
  }

  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  const dobRegex = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

  const cleanName = params.alumnus.fullName.trim().slice(0, 120);
  const safeName = cleanName.length >= 2 ? cleanName : 'Fellowship Member';
  const rawPhone = String(params.alumnus.phone || '').trim();
  const normalizedPhone = normalizePhone(rawPhone) || rawPhone;
  const safePhone = normalizedPhone.length >= 6 && normalizedPhone.length <= 25 ? normalizedPhone : '0000000000';
  const rawEmail = String(params.alumnus.email || '').trim().toLowerCase();
  const validEmail = rawEmail && rawEmail.length <= 150 && emailRegex.test(rawEmail) ? rawEmail : '';
  const rawDob = String(params.alumnus.dateOfBirth || '').trim();
  const safeDob = dobRegex.test(rawDob) ? rawDob : '';
  const { birthMonth, birthDay } = parseBirthParts(safeDob);
  const hallId = Number(params.alumnus.hallId || 1);
  const hallName = String(params.alumnus.hallName || getHallNameByNumber(hallId));

  const membershipId =
    params.alumnus.membershipId && params.alumnus.membershipId.trim().length >= 6
      ? params.alumnus.membershipId.trim()
      : await assignNextMembershipId(safeName, new Date().getFullYear());

  const batch = writeBatch(db);
  const memberRef = doc(db, 'members', params.alumnus.id);
  const alumniRef = doc(db, 'alumni', params.alumnus.id);

  batch.set(memberRef, {
    membershipId,
    fullName: safeName,
    phone: safePhone,
    email: validEmail,
    academicLevel: 400,
    hallId,
    hallName,
    roomNumber: '',
    gender: '',
    programOfStudy: String(params.alumnus.programOfStudy || '').trim().slice(0, 120),
    dateOfBirth: birthMonth ? safeDob : '',
    birthMonth,
    birthDay,
    status: 'active',
    joinedVia: 'admin',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const idxPayload: Record<string, any> = {
    memberId: memberRef.id,
    membershipId,
    fullName: safeName,
    hallId,
    hallName,
    academicLevel: 400,
    status: 'active',
    updatedAt: serverTimestamp(),
  };
  if (validEmail) {
    idxPayload.email = validEmail;
  }

  if (safePhone) {
    batch.set(doc(db, 'memberIndex', phoneIndexDocId(safePhone)), idxPayload, { merge: true });
  }
  if (validEmail) {
    batch.set(doc(db, 'memberIndex', emailIndexDocId(validEmail)), idxPayload, { merge: true });
  }
  batch.set(doc(db, 'memberIndex', membershipIndexDocId(membershipId)), idxPayload, { merge: true });
  const compactMembershipKey = `m_${membershipId.toUpperCase().replace(/[^A-Z0-9]/g, '')}`;
  if (compactMembershipKey !== membershipIndexDocId(membershipId)) {
    batch.set(doc(db, 'memberIndex', compactMembershipKey), idxPayload, { merge: true });
  }

  batch.delete(alumniRef);
  await batch.commit();

  return {
    id: memberRef.id,
    membershipId,
    fullName: safeName,
    phone: safePhone,
    email: validEmail,
    academicLevel: 400,
    hallId,
    hallName,
    roomNumber: '',
    gender: '',
    programOfStudy: String(params.alumnus.programOfStudy || '').trim().slice(0, 120),
    dateOfBirth: birthMonth ? safeDob : '',
    birthMonth,
    birthDay,
    status: 'active',
    joinedVia: 'admin',
    createdAt: new Date().toISOString(),
  };
}

export async function bulkReversePromoteMembers(params: {
  academicYear: string;
  restoreGraduationYear?: number | null;
  actorUid?: string;
}): Promise<{ demotedCount: number; restoredAlumniCount: number }> {
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  const dobRegex = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

  // Snapshot active members & target alumni BEFORE mutating either collection
  const [membersSnap, alumniSnap] = await Promise.all([
    getDocs(query(collection(db, 'members'), where('status', '==', 'active'))),
    params.restoreGraduationYear
      ? getDocs(
          query(
            collection(db, 'alumni'),
            where('graduationYear', '==', Number(params.restoreGraduationYear))
          )
        )
      : Promise.resolve(null),
  ]);

  let demotedCount = 0;
  let restoredAlumniCount = 0;
  let batch = writeBatch(db);
  let opCount = 0;

  const commitIfNeeded = async (force = false) => {
    if (opCount >= 350 || (force && opCount > 0)) {
      await batch.commit();
      batch = writeBatch(db);
      opCount = 0;
    }
  };

  // 1. Demote active members: 400 -> 300, 300 -> 200, 200 -> 100
  for (const mDoc of membersSnap.docs) {
    const data = mDoc.data();
    const level = Number(data.academicLevel || 100) as AcademicLevel;
    if (level === 200 || level === 300 || level === 400) {
      const prevLevel = (level - 100) as AcademicLevel;
      const phone = String(data.phone || '').trim();
      const rawEmail = String(data.email || '').trim().toLowerCase();
      const validEmail = rawEmail && rawEmail.length <= 150 && emailRegex.test(rawEmail) ? rawEmail : '';
      const memberHallId = Number(data.hallId || 1);
      const memberHallName = String(data.hallName || getHallNameByNumber(memberHallId));
      const memberName = String(data.fullName || 'Fellowship Member').trim().slice(0, 120);
      const safeName = memberName.length >= 2 ? memberName : 'Fellowship Member';
      const memberMembershipId =
        typeof data.membershipId === 'string' && data.membershipId.trim().length >= 6
          ? data.membershipId.trim()
          : undefined;

      const idxPayload: Record<string, any> = {
        memberId: mDoc.id,
        fullName: safeName,
        hallId: memberHallId,
        hallName: memberHallName,
        academicLevel: prevLevel,
        status: 'active',
        updatedAt: serverTimestamp(),
      };
      if (memberMembershipId) {
        idxPayload.membershipId = memberMembershipId;
      }
      if (validEmail) {
        idxPayload.email = validEmail;
      }

      batch.update(mDoc.ref, {
        academicLevel: prevLevel,
        updatedAt: serverTimestamp(),
      });
      opCount += 1;

      if (phone) {
        batch.set(doc(db, 'memberIndex', phoneIndexDocId(phone)), idxPayload, { merge: true });
        opCount += 1;
      }
      if (validEmail) {
        batch.set(doc(db, 'memberIndex', emailIndexDocId(validEmail)), idxPayload, { merge: true });
        opCount += 1;
      }
      if (memberMembershipId) {
        batch.set(doc(db, 'memberIndex', membershipIndexDocId(memberMembershipId)), idxPayload, { merge: true });
        opCount += 1;
        const cleanAlpha = memberMembershipId.toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (cleanAlpha && `m_${cleanAlpha}` !== membershipIndexDocId(memberMembershipId)) {
          batch.set(doc(db, 'memberIndex', `m_${cleanAlpha}`), idxPayload, { merge: true });
          opCount += 1;
        }
      }

      demotedCount += 1;
      await commitIfNeeded(false);
    }
  }

  // 2. Restore Alumni (Class of restoreGraduationYear) -> Level 400 active members
  if (alumniSnap && !alumniSnap.empty) {
    const currentYr = new Date().getFullYear();
    for (const aDoc of alumniSnap.docs) {
      const data = aDoc.data();
      const cleanName = String(data.fullName || 'Fellowship Member').trim().slice(0, 120);
      const safeName = cleanName.length >= 2 ? cleanName : 'Fellowship Member';
      const rawPhone = String(data.phone || '').trim();
      const normalizedPhone = normalizePhone(rawPhone) || rawPhone;
      const safePhone = normalizedPhone.length >= 6 && normalizedPhone.length <= 25 ? normalizedPhone : '0000000000';
      const rawEmail = String(data.email || '').trim().toLowerCase();
      const validEmail = rawEmail && rawEmail.length <= 150 && emailRegex.test(rawEmail) ? rawEmail : '';
      const rawDob = String(data.dateOfBirth || '').trim();
      const safeDob = dobRegex.test(rawDob) ? rawDob : '';
      const { birthMonth, birthDay } = parseBirthParts(safeDob);
      const hallId = Number(data.hallId || 1);
      const hallName = String(data.hallName || getHallNameByNumber(hallId));

      const membershipId =
        typeof data.membershipId === 'string' && data.membershipId.trim().length >= 6
          ? data.membershipId.trim()
          : await assignNextMembershipId(safeName, currentYr);

      const memberRef = doc(db, 'members', aDoc.id);
      batch.set(memberRef, {
        membershipId,
        fullName: safeName,
        phone: safePhone,
        email: validEmail,
        academicLevel: 400,
        hallId,
        hallName,
        roomNumber: '',
        gender: '',
        programOfStudy: String(data.programOfStudy || '').trim().slice(0, 120),
        dateOfBirth: birthMonth ? safeDob : '',
        birthMonth,
        birthDay,
        status: 'active',
        joinedVia: 'admin',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const idxPayload: Record<string, any> = {
        memberId: memberRef.id,
        membershipId,
        fullName: safeName,
        hallId,
        hallName,
        academicLevel: 400,
        status: 'active',
        updatedAt: serverTimestamp(),
      };
      if (validEmail) {
        idxPayload.email = validEmail;
      }

      batch.set(doc(db, 'memberIndex', phoneIndexDocId(safePhone)), idxPayload, { merge: true });
      opCount += 2;
      if (validEmail) {
        batch.set(doc(db, 'memberIndex', emailIndexDocId(validEmail)), idxPayload, { merge: true });
        opCount += 1;
      }
      batch.set(doc(db, 'memberIndex', membershipIndexDocId(membershipId)), idxPayload, { merge: true });
      opCount += 1;
      const compactKey = `m_${membershipId.toUpperCase().replace(/[^A-Z0-9]/g, '')}`;
      if (compactKey !== membershipIndexDocId(membershipId)) {
        batch.set(doc(db, 'memberIndex', compactKey), idxPayload, { merge: true });
        opCount += 1;
      }

      batch.delete(aDoc.ref);
      opCount += 1;
      restoredAlumniCount += 1;
      await commitIfNeeded(false);
    }
  }

  await commitIfNeeded(true);

  if (demotedCount > 0 || restoredAlumniCount > 0) {
    await setDoc(doc(collection(db, 'promotionLogs')), {
      academicYear: `Reverse: ${params.academicYear}`.slice(0, 100),
      graduationYear: Number(params.restoreGraduationYear || new Date().getFullYear()),
      promotedCount: demotedCount,
      graduatedCount: restoredAlumniCount,
      executedByUid: params.actorUid || auth.currentUser?.uid || 'super_admin',
      createdAt: serverTimestamp(),
    });
  }

  return { demotedCount, restoredAlumniCount };
}

export async function fetchPromotionLogs(): Promise<PromotionLogDoc[]> {
  try {
    const snap = await getDocs(collection(db, 'promotionLogs'));
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: d.id,
          academicYear: String(data.academicYear || ''),
          graduationYear: Number(data.graduationYear || new Date().getFullYear()),
          promotedCount: Number(data.promotedCount || 0),
          graduatedCount: Number(data.graduatedCount || 0),
          executedByUid: String(data.executedByUid || ''),
          createdAt: tsToIso(data.createdAt),
        } as PromotionLogDoc;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch {
    return [];
  }
}

export interface AutoPromotionRunResult {
  ran: boolean;
  academicYear?: string;
  graduationYear?: number;
  promotedCount?: number;
  graduatedCount?: number;
}

let autoPromoteInFlight: Promise<AutoPromotionRunResult> | null = null;

/**
 * Checks whether the annual automatic academic level progression is due.
 * Uses an atomic Firestore transaction on `settings/general` so even multiple
 * simultaneous admin sessions will only ever execute the yearly promotion ONCE.
 */
export async function checkAndRunAutoPromotion(actorUid: string): Promise<AutoPromotionRunResult> {
  if (autoPromoteInFlight) {
    return autoPromoteInFlight;
  }

  autoPromoteInFlight = (async (): Promise<AutoPromotionRunResult> => {
    try {
      const settingsRef = doc(db, 'settings', 'general');
      const now = new Date();
      const currentYear = now.getFullYear();

      let prevLastYear: number | null = null;
      let prevSemester = `${currentYear}/${currentYear + 1} - Semester 1`;
      let shouldRun = false;
      let targetAcademicYear = `${currentYear}/${currentYear + 1}`;

      await runTransaction(db, async (txn) => {
        const snap = await txn.get(settingsRef);
        const defaultLastYear = computeLastPromotedYearForSchedule(9, 1);

        if (!snap.exists()) {
          txn.set(settingsRef, {
            fellowshipName: 'APOCASA — Campus Fellowship',
            shortName: 'APOCASA',
            currency: 'GHS',
            currentSemester: `${currentYear}/${currentYear + 1} - Semester 1`,
            autoPromoteEnabled: true,
            autoPromoteMonth: 9,
            autoPromoteDay: 1,
            lastAutoPromotedYear: defaultLastYear,
            updatedAt: serverTimestamp(),
          });
          shouldRun = false;
          return;
        }

        const d = snap.data();

        // First-time initialization for existing settings doc without auto-promote fields
        if (typeof d.autoPromoteEnabled !== 'boolean') {
          txn.set(
            settingsRef,
            {
              autoPromoteEnabled: true,
              autoPromoteMonth: 9,
              autoPromoteDay: 1,
              lastAutoPromotedYear: defaultLastYear,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
          shouldRun = false;
          return;
        }

        if (!d.autoPromoteEnabled) {
          shouldRun = false;
          return;
        }

        const month =
          typeof d.autoPromoteMonth === 'number' && d.autoPromoteMonth >= 1 && d.autoPromoteMonth <= 12
            ? d.autoPromoteMonth
            : 9;
        const day =
          typeof d.autoPromoteDay === 'number' && d.autoPromoteDay >= 1 && d.autoPromoteDay <= 31
            ? d.autoPromoteDay
            : 1;
        const maxDay = new Date(currentYear, month, 0).getDate();
        const scheduledDate = new Date(currentYear, month - 1, Math.min(day, maxDay), 0, 0, 0, 0);

        const lastYear = typeof d.lastAutoPromotedYear === 'number' ? d.lastAutoPromotedYear : null;
        if (now.getTime() < scheduledDate.getTime() || (lastYear !== null && lastYear >= currentYear)) {
          shouldRun = false;
          return;
        }

        // Atomically claim the progression lock for currentYear
        prevLastYear = lastYear;
        prevSemester = String(d.currentSemester || `${currentYear}/${currentYear + 1} - Semester 1`);
        targetAcademicYear = `${currentYear}/${currentYear + 1}`;
        shouldRun = true;

        txn.set(
          settingsRef,
          {
            lastAutoPromotedYear: currentYear,
            currentSemester: `${targetAcademicYear} - Semester 1`,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      });

      if (!shouldRun) {
        return { ran: false };
      }

      try {
        const res = await bulkPromoteMembers({
          academicYear: targetAcademicYear,
          graduationYear: currentYear,
          actorUid,
          skipSettingsUpdate: true,
        });

        return {
          ran: true,
          academicYear: targetAcademicYear,
          graduationYear: currentYear,
          promotedCount: res.promotedCount,
          graduatedCount: res.graduatedCount,
        };
      } catch (err) {
        // Roll back the lock on failure so it retries safely
        try {
          await setDoc(
            settingsRef,
            {
              lastAutoPromotedYear: prevLastYear,
              currentSemester: prevSemester,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        } catch {
          // Ignore rollback error
        }
        throw err;
      }
    } catch (err) {
      console.warn('Auto-promotion check skipped:', err);
      return { ran: false };
    } finally {
      autoPromoteInFlight = null;
    }
  })();

  return autoPromoteInFlight;
}

export async function fetchAlumni(role: UserRole, hallId: number | null): Promise<AlumniDoc[]> {
  if (role === 'member' || role === 'financial_secretary') return [];
  const col = collection(db, 'alumni');
  const q = role === 'hall_executive' && hallId ? query(col, where('hallId', '==', hallId)) : col;
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => {
      const data = d.data();
      const hId = Number(data.hallId || 1);
      return {
        id: d.id,
        membershipId: typeof data.membershipId === 'string' && data.membershipId ? normalizeMembershipId(data.membershipId) : undefined,
        fullName: String(data.fullName || ''),
        phone: String(data.phone || ''),
        email: String(data.email || ''),
        lastAcademicLevel: 400,
        hallId: hId,
        hallName: String(data.hallName || getHallNameByNumber(hId)),
        programOfStudy: typeof data.programOfStudy === 'string' ? data.programOfStudy : '',
        dateOfBirth: typeof data.dateOfBirth === 'string' ? data.dateOfBirth : '',
        graduationYear: Number(data.graduationYear || new Date().getFullYear()),
        graduatedAt: tsToIso(data.graduatedAt),
      } as AlumniDoc;
    })
    .sort((a, b) => new Date(b.graduatedAt).getTime() - new Date(a.graduatedAt).getTime());
}

export async function addAlumni(input: {
  fullName: string;
  phone: string;
  email?: string;
  hallId: number;
  hallName?: string;
  graduationYear: number;
  programOfStudy?: string;
  dateOfBirth?: string;
  actorUid?: string;
}): Promise<AlumniDoc> {
  const cleanName = input.fullName.trim();
  if (cleanName.length < 2 || cleanName.length > 120) {
    throw new Error('Alumnus name must be between 2 and 120 characters.');
  }

  const normalizedPhone = normalizePhone(input.phone) || input.phone.trim();
  if (!normalizedPhone || normalizedPhone.length < 6 || normalizedPhone.length > 25) {
    throw new Error('Please enter a valid phone number (at least 6 digits).');
  }

  const cleanEmail = (input.email || '').trim().toLowerCase();
  if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid email address, or leave it blank.');
  }

  const hallNumber = Number(input.hallId);
  if (!hallNumber || hallNumber < 1 || hallNumber > 8) {
    throw new Error('Please select a valid hall (Hall 1 - Hall 8).');
  }

  const gradYear = Number(input.graduationYear);
  if (isNaN(gradYear) || gradYear < 2000 || gradYear > 2100) {
    throw new Error('Graduation year must be between 2000 and 2100.');
  }

  const resolvedHallName = input.hallName?.trim() || getHallNameByNumber(hallNumber);

  const alumniRef = doc(collection(db, 'alumni'));
  const payload: Record<string, any> = {
    fullName: cleanName,
    phone: normalizedPhone,
    email: cleanEmail,
    lastAcademicLevel: 400,
    hallId: hallNumber,
    hallName: resolvedHallName,
    graduationYear: gradYear,
    graduatedAt: serverTimestamp(),
    promotedByUid: input.actorUid || auth.currentUser?.uid || 'admin',
  };

  if (input.programOfStudy && input.programOfStudy.trim()) {
    payload.programOfStudy = input.programOfStudy.trim().slice(0, 120);
  }
  if (input.dateOfBirth && input.dateOfBirth.trim() && /^\d{4}-\d{2}-\d{2}$/.test(input.dateOfBirth.trim())) {
    payload.dateOfBirth = input.dateOfBirth.trim();
  }

  await setDoc(alumniRef, payload);

  return {
    id: alumniRef.id,
    fullName: cleanName,
    phone: normalizedPhone,
    email: cleanEmail,
    lastAcademicLevel: 400,
    hallId: hallNumber,
    hallName: resolvedHallName,
    graduationYear: gradYear,
    graduatedAt: new Date().toISOString(),
    programOfStudy: payload.programOfStudy || '',
    dateOfBirth: payload.dateOfBirth || '',
  };
}

// ============================================================================
// FIRST-TIMERS ("I'M NEW" DIGITAL SLIP -> HALL EXECUTIVE ROUTING)
// ============================================================================

export async function submitFirstTimerSlip(input: {
  fullName: string;
  phone: string;
  email?: string;
  academicLevel: AcademicLevel;
  hallId: number;
  hallName: string;
  roomNumber?: string;
  dateOfBirth?: string;
  howHeard?: string;
  prayerRequest?: string;
}): Promise<FirstTimerDoc> {
  const normalizedPhone = normalizePhone(input.phone);
  const slipRef = doc(collection(db, 'firstTimers'));
  const resolvedHallName = input.hallName || getHallNameByNumber(input.hallId);

  await setDoc(slipRef, {
    fullName: input.fullName.trim(),
    phone: normalizedPhone,
    email: input.email?.trim().toLowerCase() || '',
    academicLevel: input.academicLevel,
    hallId: input.hallId,
    hallName: resolvedHallName,
    roomNumber: input.roomNumber?.trim() || '',
    dateOfBirth: input.dateOfBirth || '',
    howHeard: input.howHeard?.trim() || '',
    prayerRequest: input.prayerRequest?.trim() || '',
    followUpStatus: 'new',
    assignedHallId: input.hallId,
    welcomeSmsSent: false,
    welcomeSmsStatus: 'pending',
    convertedMemberId: null,
    visitDate: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return {
    id: slipRef.id,
    fullName: input.fullName.trim(),
    phone: normalizedPhone,
    email: input.email?.trim().toLowerCase() || '',
    academicLevel: input.academicLevel,
    hallId: input.hallId,
    hallName: resolvedHallName,
    roomNumber: input.roomNumber?.trim() || '',
    dateOfBirth: input.dateOfBirth || '',
    howHeard: input.howHeard?.trim() || '',
    prayerRequest: input.prayerRequest?.trim() || '',
    followUpStatus: 'new',
    assignedHallId: input.hallId,
    welcomeSmsSent: false,
    welcomeSmsStatus: 'pending',
    convertedMemberId: null,
    visitDate: new Date().toISOString(),
    createdAt: new Date().toISOString(),
  };
}

export async function fetchFirstTimers(
  role: UserRole,
  hallId: number | null
): Promise<FirstTimerDoc[]> {
  if (role === 'member' || role === 'financial_secretary') return [];
  const col = collection(db, 'firstTimers');
  const q = role === 'hall_executive' && hallId ? query(col, where('hallId', '==', hallId)) : col;
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => {
      const data = d.data();
      const hId = Number(data.hallId || 1);
      return {
        id: d.id,
        fullName: String(data.fullName || ''),
        phone: String(data.phone || ''),
        email: typeof data.email === 'string' ? data.email : '',
        academicLevel: (Number(data.academicLevel || 100) as AcademicLevel) || 100,
        hallId: hId,
        hallName: String(data.hallName || getHallNameByNumber(hId)),
        roomNumber: typeof data.roomNumber === 'string' ? data.roomNumber : '',
        dateOfBirth: typeof data.dateOfBirth === 'string' ? data.dateOfBirth : '',
        howHeard: typeof data.howHeard === 'string' ? data.howHeard : '',
        prayerRequest: typeof data.prayerRequest === 'string' ? data.prayerRequest : '',
        followUpStatus:
          data.followUpStatus === 'contacted' || data.followUpStatus === 'integrated'
            ? data.followUpStatus
            : 'new',
        assignedHallId: Number(data.assignedHallId || hId),
        welcomeSmsSent: Boolean(data.welcomeSmsSent),
        welcomeSmsStatus:
          data.welcomeSmsStatus === 'sent' ||
          data.welcomeSmsStatus === 'failed' ||
          data.welcomeSmsStatus === 'disabled'
            ? data.welcomeSmsStatus
            : 'pending',
        convertedMemberId:
          typeof data.convertedMemberId === 'string' ? data.convertedMemberId : null,
        visitDate: tsToIso(data.visitDate),
        createdAt: tsToIso(data.createdAt),
      } as FirstTimerDoc;
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function updateFirstTimerStatus(
  slipId: string,
  followUpStatus: FirstTimerDoc['followUpStatus']
): Promise<void> {
  await updateDoc(doc(db, 'firstTimers', slipId), {
    followUpStatus,
    updatedAt: serverTimestamp(),
  });
}

export async function convertFirstTimerToMember(slip: FirstTimerDoc): Promise<MemberDoc> {
  const member = await createMember({
    fullName: slip.fullName,
    phone: slip.phone,
    email: slip.email || '',
    academicLevel: slip.academicLevel,
    hallId: slip.hallId,
    hallName: slip.hallName,
    roomNumber: slip.roomNumber,
    dateOfBirth: slip.dateOfBirth,
    joinedVia: 'first_timer_conversion',
  });

  await updateDoc(doc(db, 'firstTimers', slip.id), {
    followUpStatus: 'integrated',
    convertedMemberId: member.id,
    updatedAt: serverTimestamp(),
  });

  return member;
}

// ============================================================================
// EVENTS & DYNAMIC QR CODE ATTENDANCE
// ============================================================================

function docToEvent(id: string, data: Record<string, unknown>): EventDoc {
  return {
    id,
    title: String(data.title || 'Fellowship Event'),
    eventType: (data.eventType as EventType) || 'sunday_service',
    venue: String(data.venue || 'Campus Venue'),
    description: typeof data.description === 'string' ? data.description : '',
    semester: String(data.semester || '2026/2027 - Semester 1'),
    eventDate: tsToIso(data.eventDate),
    qrToken: typeof data.qrToken === 'string' ? data.qrToken : '',
    status: data.status === 'closed' ? 'closed' : 'active',
    autoCloseAt: data.autoCloseAt ? tsToIso(data.autoCloseAt) : null,
    attendanceCount: Number(data.attendanceCount || 0),
    createdByUid: String(data.createdByUid || ''),
    createdAt: tsToIso(data.createdAt),
  };
}

export async function fetchEvents(): Promise<EventDoc[]> {
  try {
    const snap = await getDocs(collection(db, 'events'));
    return snap.docs
      .map((d) => docToEvent(d.id, d.data()))
      .sort((a, b) => new Date(b.eventDate).getTime() - new Date(a.eventDate).getTime());
  } catch {
    // Members who cannot list full events fallback to non-PII eventsPublic schedule
    const pubSnap = await getDocs(collection(db, 'eventsPublic'));
    return pubSnap.docs
      .map((d) => docToEvent(d.id, d.data()))
      .sort((a, b) => new Date(b.eventDate).getTime() - new Date(a.eventDate).getTime());
  }
}

export async function fetchUpcomingEvents(): Promise<EventDoc[]> {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  try {
    const colName = auth.currentUser?.emailVerified ? 'events' : 'eventsPublic';
    const snap = await getDocs(collection(db, colName));
    const list = snap.docs.map((d) => docToEvent(d.id, d.data()));
    return list
      .filter((e) => e.status === 'active' || new Date(e.eventDate).getTime() >= startOfToday.getTime())
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  } catch {
    try {
      const pubSnap = await getDocs(collection(db, 'eventsPublic'));
      const pubList = pubSnap.docs.map((d) => docToEvent(d.id, d.data()));
      return pubList
        .filter((e) => e.status === 'active' || new Date(e.eventDate).getTime() >= startOfToday.getTime())
        .sort((a, b) => new Date(a.eventDate).getTime() - new Date(b.eventDate).getTime());
    } catch {
      return [];
    }
  }
}

export function subscribeToEvents(
  onChange: (events: EventDoc[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const colName = auth.currentUser?.emailVerified ? 'events' : 'eventsPublic';
  return onSnapshot(
    collection(db, colName),
    (snap) => {
      const list = snap.docs
        .map((d) => docToEvent(d.id, d.data()))
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
          return new Date(b.eventDate).getTime() - new Date(a.eventDate).getTime();
        });
      onChange(list);
    },
    (err) => {
      // Fallback gracefully to eventsPublic if full events collection cannot be read
      if (colName === 'events') {
        getDocs(collection(db, 'eventsPublic'))
          .then((pubSnap) => {
            const list = pubSnap.docs
              .map((d) => docToEvent(d.id, d.data()))
              .sort((a, b) => new Date(b.eventDate).getTime() - new Date(a.eventDate).getTime());
            onChange(list);
          })
          .catch(() => {
            if (onError) onError(err);
          });
      } else if (onError) {
        onError(err);
      }
    }
  );
}

export async function fetchPublicEvent(
  eventId: string,
  fallback?: {
    title?: string;
    venue?: string;
    eventDate?: string;
    token?: string;
  }
): Promise<PublicEventDoc | null> {
  if (!eventId) return null;
  try {
    const pubSnap = await getDoc(doc(db, 'eventsPublic', eventId));
    if (pubSnap.exists()) {
      const d = pubSnap.data();
      return {
        id: pubSnap.id,
        title: String(d.title || 'Fellowship Event'),
        eventType: (d.eventType as EventType) || 'sunday_service',
        venue: String(d.venue || ''),
        eventDate: tsToIso(d.eventDate),
        status: d.status === 'closed' ? 'closed' : 'active',
        autoCloseAt: d.autoCloseAt ? tsToIso(d.autoCloseAt) : null,
      };
    }
  } catch {
    // Ignore and check full event doc if authenticated
  }

  try {
    const evtSnap = await getDoc(doc(db, 'events', eventId));
    if (evtSnap.exists()) {
      const d = evtSnap.data();
      return {
        id: evtSnap.id,
        title: String(d.title || 'Fellowship Event'),
        eventType: (d.eventType as EventType) || 'sunday_service',
        venue: String(d.venue || ''),
        eventDate: tsToIso(d.eventDate),
        status: d.status === 'closed' ? 'closed' : 'active',
        autoCloseAt: d.autoCloseAt ? tsToIso(d.autoCloseAt) : null,
      };
    }
  } catch {
    // Fallback below if URL carried event info
  }

  if (fallback?.token && fallback?.title) {
    return {
      id: eventId,
      title: fallback.title,
      eventType: 'special_program',
      venue: fallback.venue || 'Campus Fellowship Venue',
      eventDate: fallback.eventDate || new Date().toISOString(),
      status: 'active',
    };
  }
  return null;
}

export async function createEvent(input: {
  title: string;
  eventType: EventType;
  venue: string;
  description?: string;
  semester: string;
  eventDate: string;
  autoCloseAt?: string | null;
  createdByUid: string;
}): Promise<EventDoc> {
  const qrToken = generateQrToken(24);
  const eventRef = doc(collection(db, 'events'));
  const pubRef = doc(db, 'eventsPublic', eventRef.id);
  const eventDateObj = new Date(input.eventDate);
  const eventDateIso = eventDateObj.toISOString();
  const autoCloseDateObj = input.autoCloseAt ? new Date(input.autoCloseAt) : null;
  const validAutoClose =
    autoCloseDateObj && !Number.isNaN(autoCloseDateObj.getTime()) ? autoCloseDateObj : null;

  const batch = writeBatch(db);
  batch.set(eventRef, {
    title: input.title.trim(),
    eventType: input.eventType,
    venue: input.venue.trim(),
    description: input.description?.trim() || '',
    semester: input.semester,
    eventDate: Timestamp.fromDate(eventDateObj),
    qrToken,
    status: 'active',
    autoCloseAt: validAutoClose ? Timestamp.fromDate(validAutoClose) : null,
    attendanceCount: 0,
    createdByUid: input.createdByUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(pubRef, {
    title: input.title.trim(),
    eventType: input.eventType,
    venue: input.venue.trim(),
    eventDate: Timestamp.fromDate(eventDateObj),
    status: 'active',
    autoCloseAt: validAutoClose ? Timestamp.fromDate(validAutoClose) : null,
  });
  await batch.commit();

  return {
    id: eventRef.id,
    title: input.title.trim(),
    eventType: input.eventType,
    venue: input.venue.trim(),
    description: input.description?.trim() || '',
    semester: input.semester,
    eventDate: eventDateIso,
    qrToken,
    status: 'active',
    autoCloseAt: validAutoClose ? validAutoClose.toISOString() : null,
    attendanceCount: 0,
    createdByUid: input.createdByUid,
    createdAt: new Date().toISOString(),
  };
}

export async function closeExpiredAutoCloseEvents(events: EventDoc[]): Promise<string[]> {
  const nowMs = Date.now();
  const expired = events.filter((e) => {
    if (e.status !== 'active' || !e.autoCloseAt) return false;
    const ms = new Date(e.autoCloseAt).getTime();
    return !Number.isNaN(ms) && nowMs >= ms;
  });
  const closedIds: string[] = [];
  for (const evt of expired) {
    try {
      await toggleEventCheckinStatus(evt.id, 'closed');
      closedIds.push(evt.id);
    } catch {
      // Ignore if permission not held by current user role
    }
  }
  return closedIds;
}

export async function toggleEventCheckinStatus(
  eventId: string,
  nextStatus: 'active' | 'closed',
  newAutoCloseAt?: string | null
): Promise<void> {
  const eventRef = doc(db, 'events', eventId);
  const pubRef = doc(db, 'eventsPublic', eventId);

  // Retrieve current event document to verify existence and inspect autoCloseAt
  const eventSnap = await getDoc(eventRef);
  if (!eventSnap.exists()) {
    throw new Error('Event not found.');
  }
  const eventData = eventSnap.data();

  const updates: Record<string, any> = {
    status: nextStatus,
    updatedAt: serverTimestamp(),
  };

  let resolvedAutoClose: Timestamp | null | undefined = undefined;

  if (nextStatus === 'active') {
    if (newAutoCloseAt !== undefined) {
      resolvedAutoClose = newAutoCloseAt ? Timestamp.fromDate(new Date(newAutoCloseAt)) : null;
      updates.autoCloseAt = resolvedAutoClose;
    } else {
      // When reopening an event, if its autoCloseAt is expired (in the past),
      // we MUST clear it (set to null) so closeExpiredAutoCloseEvents() does not immediately re-close it!
      const currentAutoClose = eventData.autoCloseAt;
      if (currentAutoClose) {
        const ms = currentAutoClose.toDate
          ? currentAutoClose.toDate().getTime()
          : new Date(currentAutoClose).getTime();
        if (!Number.isNaN(ms) && Date.now() >= ms) {
          resolvedAutoClose = null;
          updates.autoCloseAt = null;
        }
      }
    }
  }

  const batch = writeBatch(db);
  batch.update(eventRef, updates);

  // Safely set or merge eventsPublic document
  const pubData: Record<string, any> = {
    status: nextStatus,
  };
  if (updates.autoCloseAt !== undefined) {
    pubData.autoCloseAt = updates.autoCloseAt;
  }
  // Ensure required fields exist in case eventsPublic doc was missing
  if (eventData.title) pubData.title = eventData.title;
  if (eventData.eventType) pubData.eventType = eventData.eventType;
  if (eventData.venue) pubData.venue = eventData.venue;
  if (eventData.eventDate) pubData.eventDate = eventData.eventDate;

  batch.set(pubRef, pubData, { merge: true });
  await batch.commit();
}

export async function deleteEvent(eventId: string): Promise<void> {
  if (!eventId) return;
  const attSnap = await getDocs(collection(db, 'events', eventId, 'attendance')).catch(() => null);
  let batch = writeBatch(db);
  let opCount = 0;

  if (attSnap) {
    for (const attDoc of attSnap.docs) {
      batch.delete(attDoc.ref);
      opCount += 1;
      if (opCount >= 400) {
        await batch.commit();
        batch = writeBatch(db);
        opCount = 0;
      }
    }
  }

  batch.delete(doc(db, 'events', eventId));
  batch.delete(doc(db, 'eventsPublic', eventId));
  await batch.commit();
}

export async function deleteAllEvents(): Promise<number> {
  const snap = await getDocs(collection(db, 'events'));
  let deleted = 0;
  for (const d of snap.docs) {
    await deleteEvent(d.id);
    deleted += 1;
  }
  const pubSnap = await getDocs(collection(db, 'eventsPublic')).catch(() => null);
  if (pubSnap && !pubSnap.empty) {
    const batch = writeBatch(db);
    pubSnap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  return deleted;
}

export async function submitQrCheckIn(params: {
  eventId: string;
  token: string;
  identifier: string;
  recorderUid?: string;
  fallbackEvent?: {
    title?: string;
    venue?: string;
    eventDate?: string;
  };
}): Promise<QrCheckInResponse> {
  const cleanEventId = params.eventId.trim();
  const cleanToken = params.token.trim();
  const rawId = params.identifier.trim();

  if (!cleanEventId || !cleanToken || !rawId) {
    throw new Error('Event ID, QR token, and your phone number or email are required.');
  }

  const eventRef = doc(db, 'events', cleanEventId);
  const eventSnap = await getDoc(eventRef);
  if (!eventSnap.exists()) {
    throw new Error('This event was not found in the fellowship database.');
  }

  const evtData = eventSnap.data();
  if (String(evtData.qrToken || '') !== cleanToken) {
    throw new Error('Invalid QR verification token for this event.');
  }
  if (evtData.status !== 'active') {
    throw new Error('Check-in for this event has been closed by an administrator.');
  }

  // Check if event start date & time has arrived
  const eventDateIso = tsToIso(evtData.eventDate);
  const eventStartMs = new Date(eventDateIso).getTime();
  if (!Number.isNaN(eventStartMs) && Date.now() < eventStartMs) {
    const formattedDate = new Date(eventStartMs).toLocaleString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
    throw new Error(
      `Check-in has not started yet. This event is scheduled for ${formattedDate}. You cannot check in before the event begins.`
    );
  }

  if (evtData.autoCloseAt) {
    const autoCloseIso = tsToIso(evtData.autoCloseAt);
    const autoCloseMs = new Date(autoCloseIso).getTime();
    if (!Number.isNaN(autoCloseMs) && Date.now() >= autoCloseMs) {
      throw new Error('The scheduled QR check-in window for this event has closed.');
    }
  }

  // Locate member via privacy-safe memberIndex single-doc lookup
  const cleanRaw = rawId.trim();
  const isEmail = cleanRaw.includes('@');
  const isMembershipId = cleanRaw.toUpperCase().includes('WESCO');

  let idxSnap;
  if (isEmail) {
    idxSnap = await getDoc(doc(db, 'memberIndex', emailIndexDocId(cleanRaw)));
  } else if (isMembershipId) {
    const cleanAlpha = cleanRaw.toUpperCase().replace(/[^A-Z0-9]/g, '');
    idxSnap = await getDoc(doc(db, 'memberIndex', `m_${cleanAlpha}`));
    if (!idxSnap.exists()) {
      idxSnap = await getDoc(doc(db, 'memberIndex', membershipIndexDocId(cleanRaw)));
    }
  } else {
    idxSnap = await getDoc(doc(db, 'memberIndex', phoneIndexDocId(cleanRaw)));
  }

  let memberId = '';
  let memberName = '';
  let memberHallId = 1;
  let memberHallName = getHallNameByNumber(1);
  let memberLevel: AcademicLevel = 100;
  let memberPhone = isEmail
    ? '+233240000000'
    : isMembershipId
    ? ''
    : normalizePhone(cleanRaw);

  if (idxSnap.exists()) {
    const idx = idxSnap.data();
    if (idx.status !== 'active') {
      throw new Error('This member profile is currently inactive.');
    }
    memberId = String(idx.memberId || '');
    memberName = String(idx.fullName || 'Fellowship Member');
    memberHallId = Number(idx.hallId || 1);
    memberHallName = String(idx.hallName || getHallNameByNumber(memberHallId));
    memberLevel = (Number(idx.academicLevel || 100) as AcademicLevel) || 100;

    if (isMembershipId && memberId && !memberPhone) {
      try {
        const memSnap = await getDoc(doc(db, 'members', memberId));
        if (memSnap.exists()) {
          memberPhone = String(memSnap.data()?.phone || '+233240000000');
        }
      } catch {
        memberPhone = '+233240000000';
      }
    }
  } else if (rawId.includes('@') && (params.recorderUid || auth.currentUser?.uid)) {
    const uidToCheck = params.recorderUid || auth.currentUser?.uid || '';
    const authEmail = (auth.currentUser?.email || '').trim().toLowerCase();

    // Allow active signed-in officer OR verified signed-in member checking in with their own account email
    let matchedStaff = false;
    try {
      const ownStaffSnap = await getDoc(doc(db, 'staffUsers', uidToCheck));
      if (
        ownStaffSnap.exists() &&
        String(ownStaffSnap.data().email || '').toLowerCase() === rawId.toLowerCase()
      ) {
        const sData = ownStaffSnap.data();
        memberId = `staff-${uidToCheck}`;
        memberName = String(sData.fullName || rawId);
        memberHallId = Number(sData.hallId || 1);
        memberHallName = getHallNameByNumber(memberHallId);
        memberLevel = 400;
        matchedStaff = true;
      }
    } catch {
      // Regular members cannot read another user's staffUsers doc; fall through to own auth email
    }

    if (!matchedStaff && authEmail && authEmail === rawId.toLowerCase()) {
      memberId = `user-${uidToCheck}`;
      memberName = auth.currentUser?.displayName?.trim() || rawId.split('@')[0] || 'Fellowship Member';
      memberHallId = 1;
      memberHallName = getHallNameByNumber(memberHallId);
      memberLevel = 100;
    }
  }

  if (!memberId) {
    throw new Error(
      'No active member matched that Phone, Email, or Membership ID. Please use Quick Register below or ask an usher.'
    );
  }

  const actorUid = params.recorderUid || auth.currentUser?.uid || '';
  if (!actorUid) {
    throw new Error('Please sign in first before confirming live QR check-in.');
  }

  const attendanceRef = doc(db, 'events', cleanEventId, 'attendance', memberId);
  const serverNowMs = Date.now();
  const verificationCode = `${cleanEventId.slice(0, 4).toUpperCase()}-${memberId
    .slice(-4)
    .toUpperCase()}`;

  const txResult = await runTransaction(db, async (tx) => {
    const existingAtt = await tx.get(attendanceRef);
    const liveEventSnap = await tx.get(eventRef);
    if (!liveEventSnap.exists() || liveEventSnap.data().status !== 'active') {
      throw new Error('Check-in for this event has been closed by an administrator.');
    }

    if (existingAtt.exists()) {
      const existingData = existingAtt.data();
      return {
        alreadyCheckedIn: true,
        checkedInAtMs: new Date(tsToIso(existingData.checkedInAt)).getTime(),
        confirmationStatus: (
          existingData.confirmationStatus === 'confirmed' ? 'confirmed' : 'pending'
        ) as 'pending' | 'confirmed',
      };
    }

    tx.set(attendanceRef, {
      eventId: cleanEventId,
      memberId,
      memberName,
      memberPhone,
      hallId: memberHallId,
      academicLevel: memberLevel,
      method: 'qr_scan',
      status: 'present',
      confirmationStatus: 'pending',
      confirmedByUid: null,
      confirmedAt: null,
      checkedInAt: Timestamp.fromMillis(serverNowMs),
      syncedAt: serverTimestamp(),
      clientMutationId: null,
      recordedByUid: actorUid,
    });

    tx.update(eventRef, {
      attendanceCount: increment(1),
      updatedAt: serverTimestamp(),
    });

    return {
      alreadyCheckedIn: false,
      checkedInAtMs: serverNowMs,
      confirmationStatus: 'pending' as const,
    };
  });

  return {
    success: true,
    alreadyCheckedIn: txResult.alreadyCheckedIn,
    memberId,
    memberName,
    hallName: memberHallName,
    academicLevel: memberLevel,
    eventTitle: String(evtData.title || 'APOCASA Service'),
    checkedInAtMs: txResult.checkedInAtMs,
    serverNowMs,
    verificationCode,
    confirmationStatus: txResult.confirmationStatus,
  };
}

function docToAttendanceRecord(
  id: string,
  eventId: string,
  data: Record<string, unknown>
): AttendanceRecordDoc {
  return {
    id,
    eventId: String(data.eventId || eventId),
    memberId: String(data.memberId || id),
    memberName: String(data.memberName || ''),
    memberPhone: String(data.memberPhone || ''),
    hallId: Number(data.hallId || 1),
    academicLevel: (Number(data.academicLevel || 100) as AcademicLevel) || 100,
    method:
      data.method === 'qr_scan' || data.method === 'offline_sync' ? data.method : 'manual',
    status: data.status === 'late' ? 'late' : 'present',
    confirmationStatus:
      data.confirmationStatus === 'pending' ? 'pending' : 'confirmed',
    confirmedByUid:
      typeof data.confirmedByUid === 'string' ? data.confirmedByUid : null,
    confirmedAt: data.confirmedAt ? tsToIso(data.confirmedAt) : null,
    checkedInAt: tsToIso(data.checkedInAt),
    syncedAt: data.syncedAt ? tsToIso(data.syncedAt) : undefined,
    clientMutationId:
      typeof data.clientMutationId === 'string' ? data.clientMutationId : null,
    recordedByUid: typeof data.recordedByUid === 'string' ? data.recordedByUid : null,
  };
}

export function subscribeToSingleAttendanceRecord(
  eventId: string,
  memberId: string,
  onChange: (record: AttendanceRecordDoc | null) => void
): Unsubscribe {
  if (!eventId || !memberId) {
    onChange(null);
    return () => {};
  }
  return onSnapshot(doc(db, 'events', eventId, 'attendance', memberId), (snap) => {
    if (!snap.exists()) {
      onChange(null);
      return;
    }
    onChange(docToAttendanceRecord(snap.id, eventId, snap.data()));
  });
}

export async function confirmQrAttendanceRecord(
  eventId: string,
  memberId: string,
  adminUid: string
): Promise<void> {
  await updateDoc(doc(db, 'events', eventId, 'attendance', memberId), {
    confirmationStatus: 'confirmed',
    confirmedByUid: adminUid,
    confirmedAt: serverTimestamp(),
  });
}

export async function confirmAllPendingAttendance(
  items: Array<{ eventId: string; memberId: string }>,
  adminUid: string
): Promise<void> {
  if (items.length === 0) return;
  let batch = writeBatch(db);
  let count = 0;
  for (const item of items) {
    batch.update(doc(db, 'events', item.eventId, 'attendance', item.memberId), {
      confirmationStatus: 'confirmed',
      confirmedByUid: adminUid,
      confirmedAt: serverTimestamp(),
    });
    count += 1;
    if (count >= 400) {
      await batch.commit();
      batch = writeBatch(db);
      count = 0;
    }
  }
  if (count > 0) {
    await batch.commit();
  }
}

export async function rejectQrAttendanceRecord(
  eventId: string,
  memberId: string
): Promise<void> {
  const eventRef = doc(db, 'events', eventId);
  const attRef = doc(db, 'events', eventId, 'attendance', memberId);
  await runTransaction(db, async (tx) => {
    const [evtSnap, attSnap] = await Promise.all([tx.get(eventRef), tx.get(attRef)]);
    if (attSnap.exists()) {
      tx.delete(attRef);
      if (evtSnap.exists() && Number(evtSnap.data().attendanceCount || 0) > 0) {
        tx.update(eventRef, {
          attendanceCount: increment(-1),
          updatedAt: serverTimestamp(),
        });
      }
    }
  });
}

export async function fetchEventAttendance(
  eventId: string,
  role: UserRole,
  hallId: number | null
): Promise<AttendanceRecordDoc[]> {
  if (!eventId || role === 'member' || role === 'financial_secretary') return [];
  const col = collection(db, 'events', eventId, 'attendance');
  const q = role === 'hall_executive' && hallId ? query(col, where('hallId', '==', hallId)) : col;
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => docToAttendanceRecord(d.id, eventId, d.data()))
    .sort((a, b) => new Date(b.checkedInAt).getTime() - new Date(a.checkedInAt).getTime());
}

export function subscribeToEventAttendance(
  eventId: string,
  role: UserRole,
  hallId: number | null,
  onChange: (records: AttendanceRecordDoc[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!eventId || role === 'member' || role === 'financial_secretary') {
    onChange([]);
    return () => {};
  }
  const col = collection(db, 'events', eventId, 'attendance');
  const q = role === 'hall_executive' && hallId ? query(col, where('hallId', '==', hallId)) : col;
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => docToAttendanceRecord(d.id, eventId, d.data()))
        .sort((a, b) => new Date(b.checkedInAt).getTime() - new Date(a.checkedInAt).getTime());
      onChange(list);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function fetchAllAttendanceByEventMap(
  eventIds: string[],
  role: UserRole,
  hallId: number | null
): Promise<Record<string, AttendanceRecordDoc[]>> {
  if (eventIds.length === 0 || role === 'member' || role === 'financial_secretary') {
    return {};
  }
  const results = await Promise.all(
    eventIds.map(async (evtId) => {
      try {
        const records = await fetchEventAttendance(evtId, role, hallId);
        return [evtId, records] as const;
      } catch {
        return [evtId, [] as AttendanceRecordDoc[]] as const;
      }
    })
  );
  return Object.fromEntries(results);
}

async function applyAttendanceMutationOnline(
  item: OfflineAttendanceQueueItem,
  method: 'manual' | 'offline_sync' = 'offline_sync'
): Promise<void> {
  const eventRef = doc(db, 'events', item.eventId);
  const attRef = doc(db, 'events', item.eventId, 'attendance', item.memberId);

  await runTransaction(db, async (tx) => {
    const [evtSnap, attSnap] = await Promise.all([tx.get(eventRef), tx.get(attRef)]);
    if (!evtSnap.exists()) return;

    if (item.action === 'mark_present') {
      const evtData = evtSnap.data();
      const eventDateIso = tsToIso(evtData.eventDate);
      const eventStartMs = new Date(eventDateIso).getTime();
      if (!Number.isNaN(eventStartMs) && Date.now() < eventStartMs) {
        throw new Error(
          `Cannot record attendance. Service has not started yet (scheduled for ${new Date(eventStartMs).toLocaleString()}).`
        );
      }

      if (!attSnap.exists()) {
        tx.set(attRef, {
          eventId: item.eventId,
          memberId: item.memberId,
          memberName: item.memberName,
          memberPhone: item.memberPhone,
          hallId: item.hallId,
          academicLevel: item.academicLevel,
          method,
          status: 'present',
          confirmationStatus: 'confirmed',
          confirmedByUid: item.recordedByUid,
          confirmedAt: serverTimestamp(),
          checkedInAt: Timestamp.fromDate(new Date(item.checkedInAt)),
          syncedAt: serverTimestamp(),
          clientMutationId: item.clientMutationId,
          recordedByUid: item.recordedByUid,
        });
        tx.update(eventRef, {
          attendanceCount: increment(1),
          updatedAt: serverTimestamp(),
        });
      }
    } else if (attSnap.exists()) {
      tx.delete(attRef);
      const currCount = Number(evtSnap.data().attendanceCount || 0);
      if (currCount > 0) {
        tx.update(eventRef, {
          attendanceCount: increment(-1),
          updatedAt: serverTimestamp(),
        });
      }
    }
  });
}

export async function toggleManualAttendance(params: {
  eventId: string;
  member: MemberDoc;
  markPresent: boolean;
  recordedByUid: string;
  isOffline: boolean;
}): Promise<{ queuedOffline: boolean }> {
  const nowIso = new Date().toISOString();
  const mutation: OfflineAttendanceQueueItem = {
    clientMutationId:
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `mut-${Date.now()}-${Math.random()}`,
    eventId: params.eventId,
    memberId: params.member.id,
    memberName: params.member.fullName,
    memberPhone: params.member.phone,
    hallId: params.member.hallId,
    academicLevel: params.member.academicLevel,
    action: params.markPresent ? 'mark_present' : 'remove',
    checkedInAt: nowIso,
    recordedByUid: params.recordedByUid,
  };

  if (params.isOffline || !navigator.onLine) {
    enqueueOfflineAttendance(mutation);
    const bundle = loadOfflineAttendanceBundle();
    if (bundle) {
      const current = bundle.attendanceByEvent[params.eventId] || [];
      if (params.markPresent) {
        if (!current.some((r) => r.memberId === params.member.id)) {
          bundle.attendanceByEvent[params.eventId] = [
            ...current,
            {
              id: params.member.id,
              eventId: params.eventId,
              memberId: params.member.id,
              memberName: params.member.fullName,
              memberPhone: params.member.phone,
              hallId: params.member.hallId,
              academicLevel: params.member.academicLevel,
              method: 'offline_sync',
              status: 'present',
              checkedInAt: nowIso,
              clientMutationId: mutation.clientMutationId,
              recordedByUid: params.recordedByUid,
            },
          ];
        }
      } else {
        bundle.attendanceByEvent[params.eventId] = current.filter(
          (r) => r.memberId !== params.member.id
        );
      }
      saveOfflineAttendanceBundle(bundle);
    }
    return { queuedOffline: true };
  }

  await applyAttendanceMutationOnline(mutation, 'manual');
  return { queuedOffline: false };
}

export async function syncOfflineAttendanceQueue(): Promise<{
  syncedCount: number;
  remainingCount: number;
}> {
  const queue = getOfflineAttendanceQueue();
  if (queue.length === 0) return { syncedCount: 0, remainingCount: 0 };

  let syncedCount = 0;
  const remaining: OfflineAttendanceQueueItem[] = [];

  for (const item of queue) {
    try {
      await applyAttendanceMutationOnline(item, 'offline_sync');
      syncedCount += 1;
    } catch {
      remaining.push(item);
    }
  }

  setOfflineAttendanceQueue(remaining);
  return { syncedCount, remainingCount: remaining.length };
}

// ============================================================================
// FINANCE LEDGER & PLEDGES
// ============================================================================

export async function fetchFinanceTransactions(): Promise<FinanceTransactionDoc[]> {
  const snap = await getDocs(
    query(collection(db, 'financeTransactions'), orderBy('transactionDate', 'desc'))
  );
  return snap.docs.map((d) => {
    const data = d.data();
    const rawCategory = data.category as FinanceCategory;
    const resolvedType: TransactionType =
      (data.type as TransactionType) ||
      (EXPENSE_CATEGORIES.includes(rawCategory as ExpenseCategory) ? 'expense' : 'income');

    return {
      id: d.id,
      type: resolvedType,
      category: rawCategory,
      amount: Number(data.amount || 0),
      currency: String(data.currency || 'GHS'),
      semester: String(data.semester || ''),
      transactionDate: tsToIso(data.transactionDate),
      paymentMethod: (data.paymentMethod as PaymentMethod) || 'Cash',
      referenceNumber: typeof data.referenceNumber === 'string' ? data.referenceNumber : '',
      memberId: typeof data.memberId === 'string' ? data.memberId : null,
      memberName: typeof data.memberName === 'string' ? data.memberName : '',
      hallId: typeof data.hallId === 'number' ? data.hallId : null,
      eventId: typeof data.eventId === 'string' ? data.eventId : null,
      pledgeId: typeof data.pledgeId === 'string' ? data.pledgeId : null,
      notes: typeof data.notes === 'string' ? data.notes : '',
      recordedByUid: String(data.recordedByUid || ''),
      recordedByName: String(data.recordedByName || ''),
      createdAt: tsToIso(data.createdAt),
    };
  });
}

export async function addFinanceTransaction(input: {
  type?: TransactionType;
  category: FinanceCategory;
  amount: number;
  currency: string;
  semester: string;
  transactionDate: string;
  paymentMethod: PaymentMethod;
  referenceNumber?: string;
  memberName?: string;
  hallId?: number | null;
  pledgeId?: string | null;
  notes?: string;
  recordedByUid: string;
  recordedByName: string;
}): Promise<FinanceTransactionDoc> {
  const txRef = doc(collection(db, 'financeTransactions'));
  const txDateObj = new Date(input.transactionDate);
  const amountNum = Number(input.amount);
  const resolvedType: TransactionType =
    input.type ||
    (EXPENSE_CATEGORIES.includes(input.category as ExpenseCategory) ? 'expense' : 'income');

  await runTransaction(db, async (tx) => {
    let pledgeSnap = null;
    const pledgeRef = input.pledgeId ? doc(db, 'pledges', input.pledgeId) : null;
    if (pledgeRef) {
      pledgeSnap = await tx.get(pledgeRef);
    }

    tx.set(txRef, {
      type: resolvedType,
      category: input.category,
      amount: amountNum,
      currency: input.currency,
      semester: input.semester,
      transactionDate: Timestamp.fromDate(txDateObj),
      paymentMethod: input.paymentMethod,
      referenceNumber: input.referenceNumber?.trim() || '',
      memberId: null,
      memberName: input.memberName?.trim() || '',
      hallId: input.hallId ?? null,
      eventId: null,
      pledgeId: input.pledgeId || null,
      notes: input.notes?.trim() || '',
      recordedByUid: input.recordedByUid,
      recordedByName: input.recordedByName,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (pledgeRef && pledgeSnap?.exists()) {
      const pData = pledgeSnap.data();
      const nextPaid = Number(pData.amountPaid || 0) + amountNum;
      const pledged = Number(pData.amountPledged || 0);
      tx.update(pledgeRef, {
        amountPaid: nextPaid,
        status: nextPaid >= pledged ? 'fulfilled' : 'partial',
        updatedAt: serverTimestamp(),
      });
    }
  });

  return {
    id: txRef.id,
    type: resolvedType,
    category: input.category,
    amount: amountNum,
    currency: input.currency,
    semester: input.semester,
    transactionDate: txDateObj.toISOString(),
    paymentMethod: input.paymentMethod,
    referenceNumber: input.referenceNumber?.trim() || '',
    memberName: input.memberName?.trim() || '',
    hallId: input.hallId ?? null,
    pledgeId: input.pledgeId || null,
    notes: input.notes?.trim() || '',
    recordedByUid: input.recordedByUid,
    recordedByName: input.recordedByName,
    createdAt: new Date().toISOString(),
  };
}

export async function deleteFinanceTransaction(txId: string): Promise<void> {
  const txRef = doc(db, 'financeTransactions', txId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(txRef);
    if (!snap.exists()) return;
    const data = snap.data();
    const pledgeId = typeof data.pledgeId === 'string' ? data.pledgeId : null;
    let pledgeSnap = null;
    const pledgeRef = pledgeId ? doc(db, 'pledges', pledgeId) : null;
    if (pledgeRef) {
      pledgeSnap = await tx.get(pledgeRef);
    }

    tx.delete(txRef);

    if (pledgeRef && pledgeSnap?.exists()) {
      const pData = pledgeSnap.data();
      const nextPaid = Math.max(0, Number(pData.amountPaid || 0) - Number(data.amount || 0));
      const pledged = Number(pData.amountPledged || 0);
      tx.update(pledgeRef, {
        amountPaid: nextPaid,
        status: nextPaid >= pledged ? 'fulfilled' : nextPaid > 0 ? 'partial' : 'pending',
        updatedAt: serverTimestamp(),
      });
    }
  });
}

export async function fetchPledges(): Promise<PledgeDoc[]> {
  const snap = await getDocs(
    query(collection(db, 'pledges'), orderBy('createdAt', 'desc'))
  );
  return snap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      pledgerName: String(data.pledgerName || ''),
      pledgerPhone: typeof data.pledgerPhone === 'string' ? data.pledgerPhone : '',
      memberId: typeof data.memberId === 'string' ? data.memberId : null,
      semester: String(data.semester || ''),
      amountPledged: Number(data.amountPledged || 0),
      amountPaid: Number(data.amountPaid || 0),
      status:
        data.status === 'fulfilled' || data.status === 'partial' ? data.status : 'pending',
      dueDate: typeof data.dueDate === 'string' ? data.dueDate : '',
      notes: typeof data.notes === 'string' ? data.notes : '',
      createdAt: tsToIso(data.createdAt),
    };
  });
}

export async function createPledge(input: {
  pledgerName: string;
  pledgerPhone?: string;
  semester: string;
  amountPledged: number;
  dueDate?: string;
  notes?: string;
  createdByUid: string;
}): Promise<PledgeDoc> {
  const ref = doc(collection(db, 'pledges'));
  await setDoc(ref, {
    pledgerName: input.pledgerName.trim(),
    pledgerPhone: input.pledgerPhone?.trim() || '',
    memberId: null,
    semester: input.semester,
    amountPledged: Number(input.amountPledged),
    amountPaid: 0,
    status: 'pending',
    dueDate: input.dueDate || '',
    notes: input.notes?.trim() || '',
    createdByUid: input.createdByUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return {
    id: ref.id,
    pledgerName: input.pledgerName.trim(),
    pledgerPhone: input.pledgerPhone?.trim() || '',
    semester: input.semester,
    amountPledged: Number(input.amountPledged),
    amountPaid: 0,
    status: 'pending',
    dueDate: input.dueDate || '',
    notes: input.notes?.trim() || '',
    createdAt: new Date().toISOString(),
  };
}

// ============================================================================
// BULK SMS CAMPAIGNS & PROVIDER CONFIG (FIRESTORE + DEVICE ARKESEL V1)
// ============================================================================

export function parseArkeselApiInput(rawInput: string): { apiKey: string; senderId?: string } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { apiKey: '' };
  }
  if (/^https?:\/\//i.test(trimmed) || trimmed.includes('api_key=')) {
    try {
      const normalizedUrl = /^https?:\/\//i.test(trimmed)
        ? trimmed
        : `https://sms.arkesel.com/sms/api?${trimmed.replace(/^\?/, '')}`;
      const url = new URL(normalizedUrl);
      const extractedKey = (url.searchParams.get('api_key') || '').trim();
      const rawFrom = (url.searchParams.get('from') || '').trim();
      const cleanFrom =
        rawFrom && rawFrom.toLowerCase() !== 'senderid' ? rawFrom.slice(0, 11) : undefined;
      return { apiKey: extractedKey, senderId: cleanFrom };
    } catch {
      // Fall through if malformed URL
    }
  }
  return { apiKey: trimmed };
}

export function getLocalArkeselApiKey(): string {
  try {
    return (localStorage.getItem(ARKESEL_KEY_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function saveLocalArkeselApiKey(rawInput: string): { apiKey: string; senderId?: string } {
  const parsed = parseArkeselApiInput(rawInput);
  if (!parsed.apiKey) {
    throw new Error(
      'No Arkesel API key found. Paste your actual Arkesel API key (or the full URL with api_key=YOUR_KEY filled in).'
    );
  }
  localStorage.setItem(ARKESEL_KEY_STORAGE_KEY, parsed.apiKey);
  return parsed;
}

export function clearLocalArkeselApiKey(): void {
  try {
    localStorage.removeItem(ARKESEL_KEY_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function formatPhoneForArkesel(rawPhone: string): string {
  const e164 = normalizePhone(rawPhone);
  return e164.replace(/[^\d]/g, '');
}

async function dispatchSingleArkeselV1Native(params: {
  apiKey: string;
  senderId: string;
  toPhone: string;
  message: string;
}): Promise<{ ok: boolean; providerMessageId: string | null; errorMessage: string | null }> {
  const to = formatPhoneForArkesel(params.toPhone);
  if (!to || to.length < 9) {
    return {
      ok: false,
      providerMessageId: null,
      errorMessage: 'Invalid recipient phone number.',
    };
  }

  try {
    const res = await CapacitorHttp.get({
      url: 'https://sms.arkesel.com/sms/api',
      params: {
        action: 'send-sms',
        api_key: params.apiKey,
        to,
        from: params.senderId.trim().slice(0, 11) || 'APOCASA',
        sms: params.message,
      },
      connectTimeout: 15000,
      readTimeout: 15000,
    });

    let bodyObj: Record<string, unknown> = {};
    if (typeof res.data === 'object' && res.data !== null) {
      bodyObj = res.data as Record<string, unknown>;
    } else if (typeof res.data === 'string') {
      try {
        bodyObj = JSON.parse(res.data) as Record<string, unknown>;
      } catch {
        bodyObj = { message: res.data };
      }
    }

    const code = String(bodyObj.code || '').toLowerCase();
    const status = String(bodyObj.status || '').toLowerCase();
    const messageText = String(bodyObj.message || '');
    const isOk =
      res.status >= 200 &&
      res.status < 300 &&
      (code === 'ok' ||
        status === 'success' ||
        messageText.toLowerCase().includes('successfully sent'));

    if (isOk) {
      return {
        ok: true,
        providerMessageId: 'arkesel-v1-sent',
        errorMessage: null,
      };
    }

    const reason =
      messageText ||
      (code ? `Arkesel code ${code}` : '') ||
      `Arkesel HTTP ${res.status || 'error'}`;
    return {
      ok: false,
      providerMessageId: null,
      errorMessage: reason.slice(0, 450),
    };
  } catch (err: unknown) {
    return {
      ok: false,
      providerMessageId: null,
      errorMessage: (err instanceof Error ? err.message : 'Network error calling Arkesel').slice(
        0,
        450
      ),
    };
  }
}

export async function fetchCloudArkeselBalance(): Promise<{ balance: number | null }> {
  const backendUrl =
    (import.meta as unknown as { env: { VITE_ADMIN_BACKEND_URL?: string } }).env
      .VITE_ADMIN_BACKEND_URL || 'https://admin-auth-service-production.up.railway.app';
  const idToken = await auth.currentUser?.getIdToken();
  if (!idToken) throw new Error('Not authenticated.');

  const res = await fetch(`${backendUrl.replace(/\/$/, '')}/api/sms-balance`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || data.message || `Unable to fetch SMS balance (HTTP ${res.status})`);
  }
  return { balance: data.balance !== undefined ? Number(data.balance) : null };
}

export async function sendArkeselTestSms(payload: {
  toPhone: string;
  senderId?: string;
  message?: string;
}): Promise<{ delivered: boolean; details: string }> {
  const cleanPhone = payload.toPhone.trim();
  if (!cleanPhone) {
    throw new Error('Enter a destination phone number (e.g. 0244123456) for the test SMS.');
  }
  const cfg = await fetchSmsConfig();
  const sender = (payload.senderId || cfg.senderId || 'APOCASA').trim().slice(0, 11);
  const body =
    payload.message?.trim() ||
    `APOCASA test SMS via Arkesel (${sender}). If you received this, bulk & birthday SMS delivery is ready!`;

  const backendUrl =
    (import.meta as unknown as { env: { VITE_ADMIN_BACKEND_URL?: string } }).env
      .VITE_ADMIN_BACKEND_URL || 'https://admin-auth-service-production.up.railway.app';
  const idToken = await auth.currentUser?.getIdToken();

  // 1. Primary: Cloud Backend Gateway (accessible by any admin from any browser or mobile worldwide)
  if (backendUrl && idToken) {
    try {
      const res = await fetch(`${backendUrl.replace(/\/$/, '')}/api/send-sms`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          to: cleanPhone,
          message: body,
          senderId: sender,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || data.message || `Cloud SMS gateway error (HTTP ${res.status})`);
      }
      return {
        delivered: true,
        details: `Test SMS delivered via Cloud Arkesel Gateway to ${formatPhoneForArkesel(cleanPhone)} (Sender ID: ${sender}).`,
      };
    } catch (backendErr: any) {
      // Fallback for native Android if local key is stored
      const localKey = getLocalArkeselApiKey();
      if (Capacitor.isNativePlatform() && localKey) {
        const localRes = await dispatchSingleArkeselV1Native({
          apiKey: localKey,
          senderId: sender,
          toPhone: cleanPhone,
          message: body,
        });
        if (localRes.ok) {
          return {
            delivered: true,
            details: `Test SMS delivered via Device Native Arkesel to ${formatPhoneForArkesel(cleanPhone)}.`,
          };
        }
      }
      throw backendErr;
    }
  }

  // 2. Fallback for native Android
  const localKey = getLocalArkeselApiKey();
  if (Capacitor.isNativePlatform() && localKey) {
    const localRes = await dispatchSingleArkeselV1Native({
      apiKey: localKey,
      senderId: sender,
      toPhone: cleanPhone,
      message: body,
    });
    if (!localRes.ok) {
      return {
        delivered: false,
        details: localRes.errorMessage || 'Arkesel rejected the test SMS.',
      };
    }
    return {
      delivered: true,
      details: `Test SMS delivered via Device Native Arkesel to ${formatPhoneForArkesel(cleanPhone)}.`,
    };
  }

  throw new Error('Please sign in as an officer to dispatch test SMS via the cloud gateway.');
}

export async function fetchSmsConfig(): Promise<SmsConfigDoc> {
  const snap = await getDoc(doc(db, 'settings', 'smsConfig'));
  if (!snap.exists()) {
    return {
      activeProvider: 'arkesel',
      senderId: 'APOCASA',
      welcomeSmsEnabled: true,
      welcomeSmsTemplate:
        'Welcome to APOCASA, {{firstName}}! We are blessed to have you worship with us. Your {{hallName}} Executive will reach out shortly.',
      birthdaySmsEnabled: true,
      birthdaySmsTemplate:
        'Happy Birthday {{firstName}}! APOCASA Campus Fellowship celebrates God’s grace over your life today.',
      hasArkeselKey: false,
      hasHubtelKeys: false,
      hasTwilioKeys: false,
    };
  }
  const d = snap.data();
  return {
    activeProvider: (d.activeProvider as SmsProviderType) || 'arkesel',
    senderId: String(d.senderId || 'APOCASA'),
    welcomeSmsEnabled: d.welcomeSmsEnabled !== false,
    welcomeSmsTemplate: String(d.welcomeSmsTemplate || ''),
    birthdaySmsEnabled: d.birthdaySmsEnabled !== false,
    birthdaySmsTemplate: String(d.birthdaySmsTemplate || ''),
    hasArkeselKey: Boolean(d.hasArkeselKey),
    arkeselKeyHint: typeof d.arkeselKeyHint === 'string' ? d.arkeselKeyHint : undefined,
    hasHubtelKeys: Boolean(d.hasHubtelKeys),
    hubtelClientHint: typeof d.hubtelClientHint === 'string' ? d.hubtelClientHint : undefined,
    hasTwilioKeys: Boolean(d.hasTwilioKeys),
    twilioSidHint: typeof d.twilioSidHint === 'string' ? d.twilioSidHint : undefined,
    twilioFromNumber:
      typeof d.twilioFromNumber === 'string' ? d.twilioFromNumber : undefined,
  };
}

export async function saveSmsConfiguration(payload: {
  activeProvider: SmsProviderType;
  senderId: string;
  welcomeSmsEnabled: boolean;
  welcomeSmsTemplate: string;
  birthdaySmsEnabled: boolean;
  birthdaySmsTemplate: string;
  arkeselApiKey?: string;
  hubtelClientId?: string;
  hubtelClientSecret?: string;
  twilioAccountSid?: string;
  twilioAuthToken?: string;
  twilioFromNumber?: string;
}): Promise<void> {
  const cleanSender = payload.senderId.trim().slice(0, 11) || 'APOCASA';

  // Persist Arkesel API key securely in the Railway Cloud Backend
  if (payload.arkeselApiKey && payload.arkeselApiKey.trim()) {
    const backendUrl =
      (import.meta as unknown as { env: { VITE_ADMIN_BACKEND_URL?: string } }).env
        .VITE_ADMIN_BACKEND_URL || 'https://admin-auth-service-production.up.railway.app';
    const idToken = await auth.currentUser?.getIdToken();
    if (backendUrl && idToken) {
      try {
        const res = await fetch(`${backendUrl.replace(/\/$/, '')}/api/save-sms-config`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            apiKey: payload.arkeselApiKey.trim(),
            senderId: cleanSender,
          }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          console.warn('Backend SMS config save notice:', data.error || data.message);
        }
      } catch (err) {
        console.warn('Backend SMS config save error:', err);
      }
    }
  }

  await setDoc(
    doc(db, 'settings', 'smsConfig'),
    {
      activeProvider: payload.activeProvider,
      senderId: cleanSender,
      welcomeSmsEnabled: payload.welcomeSmsEnabled,
      welcomeSmsTemplate: payload.welcomeSmsTemplate,
      birthdaySmsEnabled: payload.birthdaySmsEnabled,
      birthdaySmsTemplate: payload.birthdaySmsTemplate,
      ...(payload.arkeselApiKey
        ? {
            hasArkeselKey: true,
            arkeselKeyHint: `${payload.arkeselApiKey.slice(0, 3)}••••`,
          }
        : {}),
      ...(payload.hubtelClientId && payload.hubtelClientSecret
        ? { hasHubtelKeys: true }
        : {}),
      ...(payload.twilioAccountSid && payload.twilioAuthToken
        ? { hasTwilioKeys: true }
        : {}),
      ...(payload.twilioFromNumber ? { twilioFromNumber: payload.twilioFromNumber } : {}),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function fetchSmsCampaignsAndLogs(): Promise<{
  campaigns: SmsCampaignDoc[];
  logs: SmsLogDoc[];
}> {
  const [cmpSnap, logSnap] = await Promise.all([
    getDocs(query(collection(db, 'smsCampaigns'), orderBy('createdAt', 'desc'), limit(30))),
    getDocs(query(collection(db, 'smsLogs'), orderBy('createdAt', 'desc'), limit(100))),
  ]);

  const campaigns: SmsCampaignDoc[] = cmpSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      title: String(data.title || ''),
      messageBody: String(data.messageBody || ''),
      triggerType: data.triggerType || 'manual_broadcast',
      targetFilter: data.targetFilter || {},
      provider: (data.provider as SmsProviderType) || 'arkesel',
      totalRecipients: Number(data.totalRecipients || 0),
      successCount: Number(data.successCount || 0),
      failedCount: Number(data.failedCount || 0),
      createdAt: tsToIso(data.createdAt),
    };
  });

  const logs: SmsLogDoc[] = logSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      campaignId: String(data.campaignId || ''),
      recipientName: String(data.recipientName || ''),
      recipientPhone: String(data.recipientPhone || ''),
      messageBody: String(data.messageBody || ''),
      triggerType: data.triggerType || 'manual_broadcast',
      status: data.status === 'failed' ? 'failed' : 'sent',
      providerMessageId:
        typeof data.providerMessageId === 'string' ? data.providerMessageId : null,
      errorMessage: typeof data.errorMessage === 'string' ? data.errorMessage : null,
      createdAt: tsToIso(data.createdAt),
    };
  });

  return { campaigns, logs };
}

export async function sendTargetedBulkSms(payload: {
  title: string;
  messageBody: string;
  targetMode: 'all' | 'by_hall' | 'absentees';
  hallIds: number[];
  eventId?: string;
}): Promise<{
  campaignId: string;
  totalRecipients: number;
  successCount: number;
  failedCount: number;
  recipientPhones: string[];
  deliveryMode: 'arkesel_native' | 'spark_phone_sms';
}> {
  const cleanMessage = payload.messageBody.trim();
  if (!cleanMessage) {
    throw new Error('Please enter a message body before sending.');
  }
  if (payload.targetMode === 'by_hall' && payload.hallIds.length === 0) {
    throw new Error('Please select at least one campus hall.');
  }

  const [membersSnap, smsConfig] = await Promise.all([
    getDocs(query(collection(db, 'members'), where('status', '==', 'active'))),
    fetchSmsConfig(),
  ]);

  let targets = membersSnap.docs.map((d) => docToMember(d.id, d.data()));
  if (payload.hallIds.length > 0) {
    targets = targets.filter((m) => payload.hallIds.includes(m.hallId));
  }

  let resolvedEventId = payload.eventId || '';
  if (payload.targetMode === 'absentees') {
    if (!resolvedEventId) {
      const evts = await fetchEvents();
      resolvedEventId = evts[0]?.id || '';
    }
    if (!resolvedEventId) {
      throw new Error('No event found to resolve absentees.');
    }
    const attSnap = await getDocs(collection(db, 'events', resolvedEventId, 'attendance'));
    const presentIds = new Set(attSnap.docs.map((d) => d.id));
    targets = targets.filter((m) => !presentIds.has(m.id));
  }

  if (targets.length === 0) {
    throw new Error('No active members matched the selected recipient filter.');
  }

  const cappedTargets = targets.slice(0, 450);

  const personalizedMessages = cappedTargets.map((m) => {
    const firstName = m.fullName.split(' ')[0] || m.fullName;
    const body = cleanMessage
      .replace(/\{\{firstName\}\}/g, firstName)
      .replace(/\{\{fullName\}\}/g, m.fullName)
      .replace(/\{\{hallName\}\}/g, m.hallName);
    return { member: m, phone: m.phone, body };
  });

  const backendUrl =
    (import.meta as unknown as { env: { VITE_ADMIN_BACKEND_URL?: string } }).env
      .VITE_ADMIN_BACKEND_URL || 'https://admin-auth-service-production.up.railway.app';
  const idToken = await auth.currentUser?.getIdToken();

  let perRecipientResults: Array<{
    member: MemberDoc;
    body: string;
    status: 'sent' | 'failed';
    providerMessageId: string | null;
    errorMessage: string | null;
  }> = [];

  // 1. Primary: Cloud Backend Dispatch (Available worldwide, zero CORS)
  if (backendUrl && idToken) {
    const res = await fetch(`${backendUrl.replace(/\/$/, '')}/api/send-sms`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        messages: personalizedMessages.map((pm) => ({ to: pm.phone, message: pm.body })),
        senderId: smsConfig.senderId || 'APOCASA',
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || data.message || `Cloud SMS gateway error (HTTP ${res.status})`);
    }

    const resultMap = new Map<string, { ok: boolean; error: string | null }>();
    if (Array.isArray(data.results)) {
      for (const r of data.results) {
        resultMap.set(String(r.to), { ok: Boolean(r.ok), error: r.error || null });
      }
    }

    perRecipientResults = personalizedMessages.map((pm) => {
      const formatted = formatPhoneForArkesel(pm.phone);
      const r = resultMap.get(formatted) || { ok: Boolean(data.success), error: null };
      return {
        member: pm.member,
        body: pm.body,
        status: r.ok ? 'sent' : 'failed',
        providerMessageId: r.ok ? 'arkesel-cloud' : null,
        errorMessage: r.error,
      };
    });
  } else if (Capacitor.isNativePlatform()) {
    // 2. Native Android Fallback
    const localKey = getLocalArkeselApiKey();
    if (!localKey) throw new Error('No Arkesel API key configured.');
    for (const pm of personalizedMessages) {
      const sendRes = await dispatchSingleArkeselV1Native({
        apiKey: localKey,
        senderId: smsConfig.senderId || 'APOCASA',
        toPhone: pm.phone,
        message: pm.body,
      });
      perRecipientResults.push({
        member: pm.member,
        body: pm.body,
        status: sendRes.ok ? 'sent' : 'failed',
        providerMessageId: sendRes.providerMessageId,
        errorMessage: sendRes.errorMessage,
      });
    }
  } else {
    throw new Error('Please sign in as an officer to send SMS broadcasts.');
  }

  const successCount = perRecipientResults.filter((r) => r.status === 'sent').length;
  const failedCount = perRecipientResults.length - successCount;

  const cmpRef = doc(collection(db, 'smsCampaigns'));
  const batch = writeBatch(db);
  batch.set(cmpRef, {
    title: payload.title.trim() || 'Fellowship Broadcast',
    messageBody: cleanMessage,
    triggerType: 'manual_broadcast',
    targetFilter: {
      targetMode: payload.targetMode,
      hallIds: payload.hallIds,
      eventId: resolvedEventId || null,
    },
    provider: 'arkesel',
    totalRecipients: perRecipientResults.length,
    successCount,
    failedCount,
    createdAt: serverTimestamp(),
  });

  for (const r of perRecipientResults) {
    batch.set(doc(collection(db, 'smsLogs')), {
      campaignId: cmpRef.id,
      recipientName: r.member.fullName,
      recipientPhone: r.member.phone,
      messageBody: r.body,
      triggerType: 'manual_broadcast',
      status: r.status,
      providerMessageId: r.providerMessageId,
      errorMessage: r.errorMessage,
      createdAt: serverTimestamp(),
    });
  }

  await batch.commit();
  return {
    campaignId: cmpRef.id,
    totalRecipients: perRecipientResults.length,
    successCount,
    failedCount,
    recipientPhones: cappedTargets.map((m) => m.phone),
    deliveryMode: 'arkesel_native',
  };
}

export async function sendBirthdayWishesSms(payload: {
  memberIds: string[];
  messageBody: string;
  title?: string;
}): Promise<{
  campaignId: string;
  totalRecipients: number;
  successCount: number;
  failedCount: number;
  recipients: string[];
  recipientPhones: string[];
  deliveryMode: 'arkesel_native' | 'spark_phone_sms';
}> {
  const cleanMessage = payload.messageBody.trim();
  if (!cleanMessage) {
    throw new Error('Please enter a Happy Birthday message before sending.');
  }

  const [membersSnap, smsConfig] = await Promise.all([
    getDocs(query(collection(db, 'members'), where('status', '==', 'active'))),
    fetchSmsConfig(),
  ]);
  const idSet = new Set(payload.memberIds);
  const targets = membersSnap.docs
    .map((d) => docToMember(d.id, d.data()))
    .filter((m) => idSet.has(m.id));

  if (targets.length === 0) {
    throw new Error('Please select at least one celebrant to send birthday wishes.');
  }

  const cappedTargets = targets.slice(0, 450);

  const personalizedMessages = cappedTargets.map((m) => {
    const firstName = m.fullName.split(' ')[0] || m.fullName;
    const body = cleanMessage
      .replace(/\{\{firstName\}\}/g, firstName)
      .replace(/\{\{fullName\}\}/g, m.fullName)
      .replace(/\{\{hallName\}\}/g, m.hallName);
    return { member: m, phone: m.phone, body };
  });

  const backendUrl =
    (import.meta as unknown as { env: { VITE_ADMIN_BACKEND_URL?: string } }).env
      .VITE_ADMIN_BACKEND_URL || 'https://admin-auth-service-production.up.railway.app';
  const idToken = await auth.currentUser?.getIdToken();

  let perRecipientResults: Array<{
    member: MemberDoc;
    body: string;
    status: 'sent' | 'failed';
    providerMessageId: string | null;
    errorMessage: string | null;
  }> = [];

  // 1. Primary: Cloud Backend Dispatch
  if (backendUrl && idToken) {
    const res = await fetch(`${backendUrl.replace(/\/$/, '')}/api/send-sms`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        messages: personalizedMessages.map((pm) => ({ to: pm.phone, message: pm.body })),
        senderId: smsConfig.senderId || 'APOCASA',
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || data.message || `Cloud SMS gateway error (HTTP ${res.status})`);
    }

    const resultMap = new Map<string, { ok: boolean; error: string | null }>();
    if (Array.isArray(data.results)) {
      for (const r of data.results) {
        resultMap.set(String(r.to), { ok: Boolean(r.ok), error: r.error || null });
      }
    }

    perRecipientResults = personalizedMessages.map((pm) => {
      const formatted = formatPhoneForArkesel(pm.phone);
      const r = resultMap.get(formatted) || { ok: Boolean(data.success), error: null };
      return {
        member: pm.member,
        body: pm.body,
        status: r.ok ? 'sent' : 'failed',
        providerMessageId: r.ok ? 'arkesel-cloud' : null,
        errorMessage: r.error,
      };
    });
  } else if (Capacitor.isNativePlatform()) {
    // 2. Native Android Fallback
    const localKey = getLocalArkeselApiKey();
    if (!localKey) throw new Error('No Arkesel API key configured.');
    for (const pm of personalizedMessages) {
      const sendRes = await dispatchSingleArkeselV1Native({
        apiKey: localKey,
        senderId: smsConfig.senderId || 'APOCASA',
        toPhone: pm.phone,
        message: pm.body,
      });
      perRecipientResults.push({
        member: pm.member,
        body: pm.body,
        status: sendRes.ok ? 'sent' : 'failed',
        providerMessageId: sendRes.providerMessageId,
        errorMessage: sendRes.errorMessage,
      });
    }
  } else {
    throw new Error('Please sign in as an officer to send Birthday SMS.');
  }

  const successCount = perRecipientResults.filter((r) => r.status === 'sent').length;
  const failedCount = perRecipientResults.length - successCount;

  const campaignTitle =
    payload.title?.trim() ||
    (cappedTargets.length === 1
      ? `Birthday Wish: ${cappedTargets[0].fullName}`
      : `Birthday Wishes (${cappedTargets.length} Celebrants)`);

  const cmpRef = doc(collection(db, 'smsCampaigns'));
  const batch = writeBatch(db);
  batch.set(cmpRef, {
    title: campaignTitle,
    messageBody: cleanMessage,
    triggerType: 'birthday_wish',
    targetFilter: { targetMode: 'birthdays' },
    provider: 'arkesel',
    totalRecipients: perRecipientResults.length,
    successCount,
    failedCount,
    createdAt: serverTimestamp(),
  });

  for (const r of perRecipientResults) {
    batch.set(doc(collection(db, 'smsLogs')), {
      campaignId: cmpRef.id,
      recipientName: r.member.fullName,
      recipientPhone: r.member.phone,
      messageBody: r.body,
      triggerType: 'birthday_wish',
      status: r.status,
      providerMessageId: r.providerMessageId,
      errorMessage: r.errorMessage,
      createdAt: serverTimestamp(),
    });
  }

  await batch.commit();

  return {
    campaignId: cmpRef.id,
    totalRecipients: perRecipientResults.length,
    successCount,
    failedCount,
    recipients: cappedTargets.map((m) => m.fullName),
    recipientPhones: cappedTargets.map((m) => m.phone),
    deliveryMode: 'arkesel_native',
  };
}

export function resetSandboxDatabase(): void {
  localStorage.removeItem(OFFLINE_QUEUE_KEY);
  localStorage.removeItem(OFFLINE_ROSTER_CACHE_KEY);
}

// ============================================================================
// DAILY DEVOTIONS & MOTIVATIONS (PUBLIC GMT AUTO-ROTATION + ADMIN CRUD)
// ============================================================================

export function getTodayGmtDateString(nowMs = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export function getDaysSinceEpochGmt(nowMs = Date.now()): number {
  return Math.floor(nowMs / 86_400_000);
}

export function getMsUntilNextGmtMidnight(nowMs = Date.now()): number {
  const msIntoDay = nowMs % 86_400_000;
  return 86_400_000 - msIntoDay + 100;
}

function docToDevotion(id: string, data: Record<string, unknown>): DevotionDoc {
  return {
    id,
    title: String(data.title || ''),
    type: data.type === 'motivation' ? 'motivation' : 'devotion',
    scripture:
      typeof data.scripture === 'string' && data.scripture.trim()
        ? data.scripture.trim()
        : undefined,
    scriptureQuote:
      typeof data.scriptureQuote === 'string' && data.scriptureQuote.trim()
        ? data.scriptureQuote.trim()
        : undefined,
    content: String(data.content || ''),
    prayerPoint:
      typeof data.prayerPoint === 'string' && data.prayerPoint.trim()
        ? data.prayerPoint.trim()
        : undefined,
    author: String(data.author || 'APOCASA Editorial Team'),
    publishDate:
      typeof data.publishDate === 'string' && data.publishDate.trim()
        ? data.publishDate.trim()
        : undefined,
    status: data.status === 'draft' ? 'draft' : 'published',
    createdAt: tsToIso(data.createdAt),
    updatedAt: data.updatedAt ? tsToIso(data.updatedAt) : undefined,
  };
}

export function selectDailyDevotionPost(
  posts: DevotionDoc[],
  type: DevotionType,
  nowMs = Date.now()
): { post: DevotionDoc | null; isPinned: boolean; todayGmt: string } {
  const todayGmt = getTodayGmtDateString(nowMs);
  const publishedForType = posts
    .filter((p) => p.status === 'published' && p.type === type)
    .sort((a, b) => {
      const timeDiff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      if (timeDiff !== 0) return timeDiff;
      return a.id.localeCompare(b.id);
    });

  if (publishedForType.length === 0) {
    return { post: null, isPinned: false, todayGmt };
  }

  const pinnedForToday = publishedForType.filter(
    (p) => (p.publishDate || '').trim() === todayGmt
  );
  if (pinnedForToday.length > 0) {
    const chosenPinned = pinnedForToday[pinnedForToday.length - 1];
    return { post: chosenPinned, isPinned: true, todayGmt };
  }

  const dayIndex = getDaysSinceEpochGmt(nowMs) % publishedForType.length;
  return {
    post: publishedForType[dayIndex] || publishedForType[0],
    isPinned: false,
    todayGmt,
  };
}

export async function fetchPublishedDevotions(): Promise<DevotionDoc[]> {
  const snap = await getDocs(
    query(collection(db, 'devotions'), where('status', '==', 'published'))
  );
  return snap.docs.map((d) => docToDevotion(d.id, d.data() as Record<string, unknown>));
}

/**
 * Fetches today's active devotion or motivation directly from Firestore:
 * 1. First queries for a published post of `type` pinned to today's GMT date (`YYYY-MM-DD`).
 * 2. Otherwise queries all published posts of `type` and picks `daysSinceEpoch % posts.length`.
 */
export async function fetchDailyDevotionByType(
  type: DevotionType,
  nowMs = Date.now()
): Promise<{ post: DevotionDoc | null; isPinned: boolean; todayGmt: string }> {
  const todayGmt = getTodayGmtDateString(nowMs);

  // Step 1: Check for an explicit publishDate override for today (YYYY-MM-DD GMT)
  const pinnedSnap = await getDocs(
    query(
      collection(db, 'devotions'),
      where('status', '==', 'published'),
      where('type', '==', type),
      where('publishDate', '==', todayGmt)
    )
  );

  if (!pinnedSnap.empty) {
    const pinnedPosts = pinnedSnap.docs
      .map((d) => docToDevotion(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => {
        const diff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        if (diff !== 0) return diff;
        return a.id.localeCompare(b.id);
      });
    return {
      post: pinnedPosts[pinnedPosts.length - 1],
      isPinned: true,
      todayGmt,
    };
  }

  // Step 2: Fallback to deterministic daily rotation across all published posts of this type
  const poolSnap = await getDocs(
    query(
      collection(db, 'devotions'),
      where('status', '==', 'published'),
      where('type', '==', type)
    )
  );

  const pool = poolSnap.docs
    .map((d) => docToDevotion(d.id, d.data() as Record<string, unknown>))
    .sort((a, b) => {
      const diff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      if (diff !== 0) return diff;
      return a.id.localeCompare(b.id);
    });

  if (pool.length === 0) {
    return { post: null, isPinned: false, todayGmt };
  }

  const dayIndex = getDaysSinceEpochGmt(nowMs) % pool.length;
  return {
    post: pool[dayIndex] || pool[0],
    isPinned: false,
    todayGmt,
  };
}

export async function fetchAllDevotionsForAdmin(): Promise<DevotionDoc[]> {
  const snap = await getDocs(collection(db, 'devotions'));
  return snap.docs
    .map((d) => docToDevotion(d.id, d.data() as Record<string, unknown>))
    .sort((a, b) => {
      const diff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      if (diff !== 0) return diff;
      return a.id.localeCompare(b.id);
    });
}

function validatePublishDateInput(rawDate?: string): string {
  const clean = (rawDate || '').trim();
  if (!clean) return '';
  if (!/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(clean)) {
    throw new Error('Publish date override must be in YYYY-MM-DD format.');
  }
  return clean;
}

export async function createDevotion(input: {
  title: string;
  type: DevotionType;
  scripture?: string;
  scriptureQuote?: string;
  content: string;
  prayerPoint?: string;
  author: string;
  publishDate?: string;
  status: DevotionStatus;
}): Promise<DevotionDoc> {
  const title = input.title.trim();
  const content = input.content.trim();
  const author = input.author.trim();
  if (!title) throw new Error('Title is required.');
  if (!content) throw new Error('Message content is required.');
  if (!author) throw new Error('Author name is required.');

  const cleanDate = validatePublishDateInput(input.publishDate);
  const cleanScripture = (input.scripture || '').trim();
  const cleanScriptureQuote = input.type === 'devotion' ? (input.scriptureQuote || '').trim() : '';
  const cleanPrayer = (input.prayerPoint || '').trim();

  const ref = doc(collection(db, 'devotions'));
  await setDoc(ref, {
    title,
    type: input.type,
    scripture: cleanScripture,
    scriptureQuote: cleanScriptureQuote,
    content,
    prayerPoint: cleanPrayer,
    author,
    publishDate: cleanDate,
    status: input.status,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return {
    id: ref.id,
    title,
    type: input.type,
    scripture: cleanScripture || undefined,
    scriptureQuote: cleanScriptureQuote || undefined,
    content,
    prayerPoint: cleanPrayer || undefined,
    author,
    publishDate: cleanDate || undefined,
    status: input.status,
    createdAt: new Date().toISOString(),
  };
}

export async function updateDevotion(
  devotionId: string,
  input: {
    title: string;
    type: DevotionType;
    scripture?: string;
    scriptureQuote?: string;
    content: string;
    prayerPoint?: string;
    author: string;
    publishDate?: string;
    status: DevotionStatus;
  }
): Promise<void> {
  const title = input.title.trim();
  const content = input.content.trim();
  const author = input.author.trim();
  if (!title) throw new Error('Title is required.');
  if (!content) throw new Error('Message content is required.');
  if (!author) throw new Error('Author name is required.');

  const cleanDate = validatePublishDateInput(input.publishDate);
  const cleanScripture = (input.scripture || '').trim();
  const cleanScriptureQuote = input.type === 'devotion' ? (input.scriptureQuote || '').trim() : '';
  const cleanPrayer = (input.prayerPoint || '').trim();

  await updateDoc(doc(db, 'devotions', devotionId), {
    title,
    type: input.type,
    scripture: cleanScripture,
    scriptureQuote: cleanScriptureQuote,
    content,
    prayerPoint: cleanPrayer,
    author,
    publishDate: cleanDate,
    status: input.status,
    updatedAt: serverTimestamp(),
  });
}

export async function toggleDevotionStatus(
  devotionId: string,
  nextStatus: DevotionStatus
): Promise<void> {
  await updateDoc(doc(db, 'devotions', devotionId), {
    status: nextStatus,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteDevotion(devotionId: string): Promise<void> {
  await deleteDoc(doc(db, 'devotions', devotionId));
}

export async function seedStarterDevotions(): Promise<{
  addedCount: number;
  updatedCount: number;
  skippedCount: number;
}> {
  const existingSnap = await getDocs(collection(db, 'devotions'));
  const existingById = new Map(
    existingSnap.docs.map((d) => [d.id, d.data() as Record<string, unknown>])
  );

  const missing = ALL_STARTER_DEVOTIONS.filter((item) => !existingById.has(item.id));
  const needsQuoteBackfill = ALL_STARTER_DEVOTIONS.filter((item) => {
    const existing = existingById.get(item.id);
    if (!existing || !item.scriptureQuote) return false;
    const currentQuote =
      typeof existing.scriptureQuote === 'string' ? existing.scriptureQuote.trim() : '';
    return currentQuote.length === 0;
  });

  if (missing.length === 0 && needsQuoteBackfill.length === 0) {
    return { addedCount: 0, updatedCount: 0, skippedCount: ALL_STARTER_DEVOTIONS.length };
  }

  const batch = writeBatch(db);
  for (const item of missing) {
    const ref = doc(db, 'devotions', item.id);
    batch.set(ref, {
      title: item.title,
      type: item.type,
      scripture: item.scripture || '',
      scriptureQuote: item.scriptureQuote || '',
      content: item.content,
      prayerPoint: item.prayerPoint || '',
      author: item.author,
      publishDate: '',
      status: 'published',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const item of needsQuoteBackfill) {
    const ref = doc(db, 'devotions', item.id);
    batch.update(ref, {
      scripture: item.scripture || '',
      scriptureQuote: item.scriptureQuote || '',
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();
  return {
    addedCount: missing.length,
    updatedCount: needsQuoteBackfill.length,
    skippedCount:
      ALL_STARTER_DEVOTIONS.length - missing.length - needsQuoteBackfill.length,
  };
}

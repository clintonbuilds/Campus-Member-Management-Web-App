export type StaffRole =
  | 'super_admin'
  | 'secretary'
  | 'hall_executive'
  | 'financial_secretary'
  | 'organizing_team';

export type UserRole = StaffRole | 'member';

export type AcademicLevel = 100 | 200 | 300 | 400;

export type TransactionType = 'income' | 'expense';

export type IncomeCategory =
  | 'General Offering'
  | 'Welfare Dues'
  | 'Pledges'
  | 'Special Donation'
  | 'Other Income';

export type ExpenseCategory =
  | 'Honorarium / Guest Speaker'
  | 'Logistics & Transportation'
  | 'Refreshments & Food'
  | 'Welfare Support / Benevolence'
  | 'Sound & Media Equipment'
  | 'Hall Rental & Venues'
  | 'Stationery & Printing'
  | 'Other Expense';

export type FinanceCategory = IncomeCategory | ExpenseCategory;

export type PaymentMethod = 'Cash' | 'Mobile Money' | 'Bank Transfer' | 'Card';

export type SmsProviderType = 'arkesel' | 'hubtel' | 'twilio';

export interface HallDoc {
  id: string;
  hallNumber: number; // 1..8
  name: string;
  description: string;
  genderCategory?: 'female' | 'male';
  isActive: boolean;
  updatedAt?: string;
}

export interface StaffUserDoc {
  uid: string;
  fullName: string;
  email: string;
  password?: string;
  role: UserRole;
  hallId: number | null; // 1..8 for hall_executive
  isActive: boolean;
  createdAt?: string;
}

export interface MemberDoc {
  id: string;
  membershipId?: string; // e.g. 'EJFWESCO000526'
  fullName: string;
  phone: string;
  email: string;
  academicLevel: AcademicLevel;
  hallId: number;
  hallName: string;
  roomNumber?: string;
  gender?: 'male' | 'female' | '';
  programOfStudy?: string;
  dateOfBirth?: string; // YYYY-MM-DD
  birthMonth?: number | null;
  birthDay?: number | null;
  status: 'active' | 'inactive';
  joinedVia: 'admin' | 'self_register' | 'first_timer_conversion';
  createdAt: string;
  updatedAt?: string;
}

export interface AlumniDoc {
  id: string;
  membershipId?: string;
  fullName: string;
  phone: string;
  email: string;
  lastAcademicLevel: 400;
  hallId: number;
  hallName: string;
  programOfStudy?: string;
  dateOfBirth?: string;
  graduationYear: number;
  graduatedAt: string;
}

export interface FirstTimerDoc {
  id: string;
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
  followUpStatus: 'new' | 'contacted' | 'integrated';
  assignedHallId: number;
  welcomeSmsSent: boolean;
  welcomeSmsStatus: 'pending' | 'sent' | 'failed' | 'disabled';
  convertedMemberId?: string | null;
  visitDate: string;
  createdAt: string;
}

export type EventType =
  | 'sunday_service'
  | 'bible_study'
  | 'prayer_meeting'
  | 'special_program';

export interface EventDoc {
  id: string;
  title: string;
  eventType: EventType;
  venue: string;
  description?: string;
  semester: string;
  eventDate: string;
  qrToken: string;
  status: 'active' | 'closed';
  autoCloseAt?: string | null;
  attendanceCount: number;
  createdByUid: string;
  createdAt: string;
}

export interface PublicEventDoc {
  id: string;
  title: string;
  eventType: EventType;
  venue: string;
  eventDate: string;
  status: 'active' | 'closed';
  autoCloseAt?: string | null;
}

export interface AttendanceRecordDoc {
  id: string; // memberId
  eventId: string;
  memberId: string;
  memberName: string;
  memberPhone: string;
  hallId: number;
  academicLevel: AcademicLevel;
  method: 'qr_scan' | 'manual' | 'offline_sync';
  status: 'present' | 'late';
  confirmationStatus?: 'pending' | 'confirmed';
  confirmedByUid?: string | null;
  confirmedAt?: string | null;
  checkedInAt: string;
  syncedAt?: string;
  clientMutationId?: string | null;
  recordedByUid?: string | null;
}

export interface OfflineAttendanceQueueItem {
  clientMutationId: string;
  eventId: string;
  memberId: string;
  memberName: string;
  memberPhone: string;
  hallId: number;
  academicLevel: AcademicLevel;
  action: 'mark_present' | 'remove';
  checkedInAt: string;
  recordedByUid: string;
}

export interface FinanceTransactionDoc {
  id: string;
  type?: TransactionType;
  category: FinanceCategory;
  amount: number;
  currency: string;
  semester: string;
  transactionDate: string;
  paymentMethod: PaymentMethod;
  referenceNumber?: string;
  memberId?: string | null;
  memberName?: string;
  hallId?: number | null;
  eventId?: string | null;
  pledgeId?: string | null;
  notes?: string;
  recordedByUid: string;
  recordedByName: string;
  createdAt: string;
}

export interface PledgeDoc {
  id: string;
  pledgerName: string;
  pledgerPhone?: string;
  memberId?: string | null;
  semester: string;
  amountPledged: number;
  amountPaid: number;
  status: 'pending' | 'partial' | 'fulfilled';
  dueDate?: string;
  notes?: string;
  createdAt: string;
}

export interface SmsConfigDoc {
  activeProvider: SmsProviderType;
  senderId: string;
  welcomeSmsEnabled: boolean;
  welcomeSmsTemplate: string;
  birthdaySmsEnabled: boolean;
  birthdaySmsTemplate: string;
  hasArkeselKey?: boolean;
  arkeselKeyHint?: string;
  hasHubtelKeys?: boolean;
  hubtelClientHint?: string;
  hasTwilioKeys?: boolean;
  twilioSidHint?: string;
  twilioFromNumber?: string;
}

export interface SmsCampaignDoc {
  id: string;
  title: string;
  messageBody: string;
  triggerType: 'manual_broadcast' | 'welcome_automation' | 'birthday_cron' | 'birthday_wish';
  targetFilter?: {
    targetMode?: 'all' | 'by_hall' | 'absentees' | 'birthdays';
    hallIds?: number[];
    eventId?: string | null;
  };
  provider: SmsProviderType;
  totalRecipients: number;
  successCount: number;
  failedCount: number;
  createdAt: string;
}

export interface SmsLogDoc {
  id: string;
  campaignId: string;
  recipientName: string;
  recipientPhone: string;
  messageBody: string;
  triggerType: 'manual_broadcast' | 'welcome_automation' | 'birthday_cron' | 'birthday_wish';
  status: 'sent' | 'failed';
  providerMessageId?: string | null;
  errorMessage?: string | null;
  createdAt: string;
}

export interface GeneralSettingsDoc {
  fellowshipName: string;
  shortName: string;
  currency: string;
  currentSemester: string;
  autoPromoteEnabled?: boolean;
  autoPromoteMonth?: number; // 1..12 (e.g. 9 = September)
  autoPromoteDay?: number; // 1..31 (e.g. 1 = 1st of month)
  lastAutoPromotedYear?: number | null;
}

export interface PromotionLogDoc {
  id: string;
  academicYear: string;
  graduationYear: number;
  promotedCount: number;
  graduatedCount: number;
  executedByUid: string;
  createdAt: string;
}

export interface QrCheckInResponse {
  success: boolean;
  alreadyCheckedIn: boolean;
  memberId: string;
  memberName: string;
  hallName: string;
  academicLevel: AcademicLevel;
  eventTitle: string;
  checkedInAtMs: number;
  serverNowMs: number;
  verificationCode: string;
  confirmationStatus: 'pending' | 'confirmed';
}

export type DevotionType = 'devotion' | 'motivation';

export type DevotionStatus = 'draft' | 'published';

export interface DevotionDoc {
  id: string;
  title: string;
  type: DevotionType;
  scripture?: string;
  scriptureQuote?: string;
  content: string;
  prayerPoint?: string;
  author: string;
  publishDate?: string; // Optional YYYY-MM-DD override
  status: DevotionStatus;
  createdAt: string;
  updatedAt?: string;
}


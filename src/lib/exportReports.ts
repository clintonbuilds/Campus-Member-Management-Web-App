import { AlumniDoc, FirstTimerDoc, MemberDoc } from '../types/aposa';
import { normalizeMembershipId } from './dataService';

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildCsvContent(headers: string[], rows: unknown[][]): string {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return '\uFEFF' + lines.join('\r\n');
}

// ============================================================================
// MEMBERS DIRECTORY EXPORT
// ============================================================================

export function exportMembersToCsv(members: MemberDoc[], title: string = 'fellowship_members') {
  const headers = [
    'Membership ID',
    'Full Name',
    'Campus Hall',
    'Academic Level',
    'Phone',
    'Email',
    'Gender',
    'Program of Study',
    'Date of Birth',
    'Status',
    'Joined Via',
    'Registered At',
  ];
  const rows = members.map((m) => [
    normalizeMembershipId(m.membershipId),
    m.fullName,
    m.hallName,
    `Level ${m.academicLevel}`,
    m.phone,
    m.email || '',
    m.gender || '',
    m.programOfStudy || '',
    m.dateOfBirth || '',
    m.status,
    m.joinedVia,
    m.createdAt ? new Date(m.createdAt).toLocaleDateString() : '',
  ]);

  const csv = buildCsvContent(headers, rows);
  downloadBlob(
    csv,
    `${title.toLowerCase().replace(/\s+/g, '_')}_${getDateStamp()}.csv`,
    'text/csv;charset=utf-8;'
  );
}

export async function exportMembersToExcel(
  members: MemberDoc[],
  title: string = 'fellowship_members'
) {
  const XLSX = await import('xlsx');
  const rows = members.map((m) => ({
    'Membership ID': normalizeMembershipId(m.membershipId),
    'Full Name': m.fullName,
    'Campus Hall': m.hallName,
    'Academic Level': `Level ${m.academicLevel}`,
    Phone: m.phone,
    Email: m.email || '',
    Gender: m.gender || '',
    'Program of Study': m.programOfStudy || '',
    'Date of Birth': m.dateOfBirth || '',
    Status: m.status,
    'Joined Via': m.joinedVia,
    'Registered At': m.createdAt ? new Date(m.createdAt).toLocaleDateString() : '',
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Members');
  XLSX.writeFile(workbook, `${title.toLowerCase().replace(/\s+/g, '_')}_${getDateStamp()}.xlsx`);
}

// ============================================================================
// FIRST-TIMERS REPORT EXPORT
// ============================================================================

export function exportFirstTimersToCsv(firstTimers: FirstTimerDoc[]) {
  const headers = [
    'Full Name',
    'Phone',
    'Email',
    'Campus Hall',
    'Academic Level',
    'Date of Birth',
    'How Heard',
    'Follow-Up Status',
    'Date Visited',
    'Prayer Request',
  ];
  const rows = firstTimers.map((ft) => [
    ft.fullName,
    ft.phone,
    ft.email || '',
    ft.hallName,
    `Level ${ft.academicLevel}`,
    ft.dateOfBirth || '',
    ft.howHeard || '',
    ft.followUpStatus,
    ft.visitDate ? new Date(ft.visitDate).toLocaleDateString() : '',
    ft.prayerRequest || '',
  ]);

  const csv = buildCsvContent(headers, rows);
  downloadBlob(csv, `first_timers_report_${getDateStamp()}.csv`, 'text/csv;charset=utf-8;');
}

// ============================================================================
// ALUMNI REGISTER EXPORT
// ============================================================================

export function exportAlumniToCsv(alumni: AlumniDoc[]) {
  const headers = [
    'Membership ID',
    'Alumnus Name',
    'Phone',
    'Email',
    'Former Hall',
    'Class of',
    'Program of Study',
    'Graduated At',
  ];
  const rows = alumni.map((a) => [
    normalizeMembershipId(a.membershipId),
    a.fullName,
    a.phone,
    a.email || '',
    a.hallName,
    a.graduationYear,
    a.programOfStudy || '',
    a.graduatedAt ? new Date(a.graduatedAt).toLocaleDateString() : '',
  ]);

  const csv = buildCsvContent(headers, rows);
  downloadBlob(csv, `alumni_register_${getDateStamp()}.csv`, 'text/csv;charset=utf-8;');
}

// ============================================================================
// ATTENDANCE ROSTER EXPORT
// ============================================================================

export interface AttendanceExportItem {
  eventTitle: string;
  eventDate?: string;
  memberName: string;
  memberPhone?: string;
  hallName?: string;
  academicLevel?: number;
  membershipId?: string;
  method?: string;
  confirmationStatus?: string;
  checkedInAt: string;
}

export function exportAttendanceToCsv(
  records: AttendanceExportItem[],
  fileNamePrefix: string = 'attendance_report'
) {
  const headers = [
    'Event',
    'Event Date',
    'Member Name',
    'Membership ID',
    'Hall',
    'Level',
    'Phone',
    'Method',
    'Status',
    'Checked In At',
  ];
  const rows = records.map((r) => [
    r.eventTitle,
    r.eventDate ? new Date(r.eventDate).toLocaleDateString() : '',
    r.memberName,
    normalizeMembershipId(r.membershipId),
    r.hallName || '',
    r.academicLevel ? `Level ${r.academicLevel}` : '',
    r.memberPhone || '',
    r.method === 'qr_scan' ? 'QR Code Scan' : r.method === 'offline_sync' ? 'Offline Synced' : 'Manual Checklist',
    r.confirmationStatus === 'confirmed' ? 'Confirmed by Admin' : 'Pending',
    r.checkedInAt ? new Date(r.checkedInAt).toLocaleString() : '',
  ]);

  const csv = buildCsvContent(headers, rows);
  downloadBlob(
    csv,
    `${fileNamePrefix.toLowerCase().replace(/\s+/g, '_')}_${getDateStamp()}.csv`,
    'text/csv;charset=utf-8;'
  );
}

export async function exportAttendanceToExcel(
  records: AttendanceExportItem[],
  fileNamePrefix: string = 'attendance_report'
) {
  const XLSX = await import('xlsx');
  const rows = records.map((r) => ({
    Event: r.eventTitle,
    'Event Date': r.eventDate ? new Date(r.eventDate).toLocaleDateString() : '',
    'Member Name': r.memberName,
    'Membership ID': normalizeMembershipId(r.membershipId),
    Hall: r.hallName || '',
    Level: r.academicLevel ? `Level ${r.academicLevel}` : '',
    Phone: r.memberPhone || '',
    Method: r.method === 'qr_scan' ? 'QR Code Scan' : r.method === 'offline_sync' ? 'Offline Synced' : 'Manual Checklist',
    Status: r.confirmationStatus === 'confirmed' ? 'Confirmed by Admin' : 'Pending',
    'Checked In At': r.checkedInAt ? new Date(r.checkedInAt).toLocaleString() : '',
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Attendance Records');
  XLSX.writeFile(workbook, `${fileNamePrefix.toLowerCase().replace(/\s+/g, '_')}_${getDateStamp()}.xlsx`);
}

// ============================================================================
// EXECUTIVE SUMMARY PDF REPORT (FOR SECRETARY & SUPER ADMIN)
// ============================================================================

export interface ExecutiveReportParams {
  fellowshipName: string;
  semester: string;
  secretaryName?: string;
  totalMembers: number;
  hallsBreakdown: Array<{ name: string; count: number }>;
  levelsBreakdown: Record<number, number>;
  latestTurnout?: { eventTitle: string; presentCount: number; turnoutPct: number };
  firstTimersTotal: number;
  firstTimersIntegrated: number;
  finances?: {
    income: number;
    expenses: number;
    netBalance: number;
    currency: string;
  };
}

export async function exportExecutiveSummaryPdf(params: ExecutiveReportParams) {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new jsPDF();
  const dateStr = new Date().toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  // Header
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42); // slate-900
  doc.text(params.fellowshipName || 'APOCASA — Campus Fellowship', 14, 20);

  doc.setFontSize(12);
  doc.setTextColor(79, 70, 229); // indigo-600
  doc.text('OFFICIAL SECRETARY EXECUTIVE REPORT', 14, 28);

  doc.setFontSize(10);
  doc.setTextColor(100, 116, 139); // slate-500
  doc.text(`Academic Period: ${params.semester}  |  Generated on: ${dateStr}`, 14, 35);
  if (params.secretaryName) {
    doc.text(`Compiled by: ${params.secretaryName} (General Secretary)`, 14, 41);
  }

  // Section 1: Executive KPI Metrics
  const kpiData = [
    ['Metric', 'Value', 'Notes / Coverage'],
    ['Total Active Members', String(params.totalMembers), 'Across all 8 Campus Residence Halls'],
    [
      'Meeting Attendance Turnout',
      params.latestTurnout ? `${params.latestTurnout.turnoutPct}% (${params.latestTurnout.presentCount} attendees)` : '—',
      params.latestTurnout ? `Service: ${params.latestTurnout.eventTitle}` : 'No recent service recorded',
    ],
    [
      'First-Timer Integrations',
      `${params.firstTimersIntegrated} of ${params.firstTimersTotal}`,
      params.firstTimersTotal > 0
        ? `${Math.round((params.firstTimersIntegrated / params.firstTimersTotal) * 100)}% integrated into halls`
        : 'Zero pending first-timers',
    ],
  ];

  if (params.finances) {
    const cur = params.finances.currency || 'GHS';
    kpiData.push([
      'Fellowship Financial Balance',
      `${cur} ${params.finances.netBalance.toFixed(2)}`,
      `Total Revenue: ${cur} ${params.finances.income.toFixed(2)} | Disbursements: ${cur} ${params.finances.expenses.toFixed(2)}`,
    ]);
  }

  autoTable(doc, {
    startY: params.secretaryName ? 48 : 42,
    head: [kpiData[0]],
    body: kpiData.slice(1),
    theme: 'striped',
    headStyles: { fillColor: [30, 41, 59] }, // slate-800
    styles: { fontSize: 9 },
  });

  // Section 2: Hall Residence Distribution
  const currentY1 = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('1. Campus Residence Halls Distribution', 14, currentY1);

  const hallRows = params.hallsBreakdown.map((h) => [
    h.name,
    String(h.count),
    params.totalMembers > 0 ? `${Math.round((h.count / params.totalMembers) * 100)}%` : '0%',
  ]);

  autoTable(doc, {
    startY: currentY1 + 4,
    head: [['Hall Name', 'Active Members', 'Share of Fellowship']],
    body: hallRows,
    theme: 'grid',
    headStyles: { fillColor: [79, 70, 229] }, // indigo-600
    styles: { fontSize: 8.5 },
  });

  // Section 3: Academic Levels Breakdown
  const currentY2 = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  if (currentY2 < 240) {
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text('2. Academic Level Distribution', 14, currentY2);

    const levelRows = [
      ['Level 100 (Freshmen)', String(params.levelsBreakdown[100] || 0)],
      ['Level 200 (Sophomores)', String(params.levelsBreakdown[200] || 0)],
      ['Level 300 (Penultimates)', String(params.levelsBreakdown[300] || 0)],
      ['Level 400 (Graduating Class)', String(params.levelsBreakdown[400] || 0)],
    ];

    autoTable(doc, {
      startY: currentY2 + 4,
      head: [['Academic Level', 'Enrolled Members']],
      body: levelRows,
      theme: 'grid',
      headStyles: { fillColor: [51, 65, 85] },
      styles: { fontSize: 8.5 },
    });
  }

  // Footer / Sign-off
  const pageHeight = doc.internal.pageSize.height;
  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184); // slate-400
  doc.text(
    'Confidential — Prepared for Wesleyan College of Education (WESCO) Campus Fellowship Executive Board.',
    14,
    pageHeight - 12
  );
  doc.text(`Official Seal & Certified Report • ${dateStr}`, 14, pageHeight - 7);

  const safeSemester = params.semester.replace(/[^a-z0-9]/gi, '_').toLowerCase();
  doc.save(`apocasa_executive_report_${safeSemester}_${getDateStamp()}.pdf`);
}

// Helpers
export async function downloadMemberImportTemplateExcel() {
  const XLSX = await import('xlsx');
  const sampleData = [
    {
      'Full Name': 'Kwame Mensah',
      Phone: '0241234567',
      Email: 'kwame.mensah@wesco.edu.gh',
      'Campus Hall': 'Brew Hall',
      'Academic Level': '100',
      Gender: 'male',
      'Program of Study': 'BEd Science',
      'Date of Birth': '2003-04-12',
    },
    {
      'Full Name': 'Abena Osei',
      Phone: '0559876543',
      Email: 'abena.osei@wesco.edu.gh',
      'Campus Hall': 'Vera Hall',
      'Academic Level': '200',
      Gender: 'female',
      'Program of Study': 'BEd Mathematics',
      'Date of Birth': '2002-11-28',
    },
  ];

  const worksheet = XLSX.utils.json_to_sheet(sampleData);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Members Template');
  XLSX.writeFile(workbook, 'aposa_members_import_template.xlsx');
}

export function downloadMemberImportTemplateCsv() {
  const csvContent =
    'Full Name,Phone,Email,Campus Hall,Academic Level,Gender,Program of Study,Date of Birth\n' +
    'Kwame Mensah,0241234567,kwame.mensah@wesco.edu.gh,Brew Hall,100,male,BEd Science,2003-04-12\n' +
    'Abena Osei,0559876543,abena.osei@wesco.edu.gh,Vera Hall,200,female,BEd Mathematics,2002-11-28\n';

  downloadBlob(csvContent, 'aposa_members_import_template.csv', 'text/csv;charset=utf-8;');
}

function getDateStamp(): string {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

function downloadBlob(content: string, fileName: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

import { AcademicLevel, HallDoc } from '../types/aposa';
import { DEFAULT_HALLS, getHallNameByNumber } from './seedData';
import { normalizePhone } from './firebase';

export interface ParsedSpreadsheetRow {
  rowNumber: number;
  fullName: string;
  phone: string;
  normalizedPhone: string;
  email: string;
  academicLevel: AcademicLevel;
  hallId: number;
  hallName: string;
  gender: 'male' | 'female' | '';
  programOfStudy: string;
  dateOfBirth: string;
  roomNumber?: string;
  isValid: boolean;
  validationError?: string;
}

export interface SpreadsheetParseResult {
  fileName: string;
  totalRows: number;
  validRows: ParsedSpreadsheetRow[];
  invalidRows: ParsedSpreadsheetRow[];
  allRows: ParsedSpreadsheetRow[];
}

function findColumnKey(keys: string[], patterns: RegExp[]): string | undefined {
  for (const pattern of patterns) {
    const found = keys.find((k) => pattern.test(k.trim().toLowerCase().replace(/[\s_-]/g, '')));
    if (found) return found;
  }
  return undefined;
}

export function resolveHall(
  rawVal: any,
  halls: HallDoc[] = DEFAULT_HALLS,
  defaultHallId: number = 1
): { hallId: number; hallName: string } {
  if (typeof rawVal === 'number' && rawVal >= 1 && rawVal <= 8) {
    return {
      hallId: rawVal,
      hallName: getHallNameByNumber(rawVal, halls),
    };
  }

  const str = String(rawVal || '').trim().toLowerCase();
  if (!str) {
    return {
      hallId: defaultHallId,
      hallName: getHallNameByNumber(defaultHallId, halls),
    };
  }

  // Check if string contains a single digit 1..8
  const digitMatch = str.match(/\b([1-8])\b/);
  if (digitMatch) {
    const num = Number(digitMatch[1]);
    return {
      hallId: num,
      hallName: getHallNameByNumber(num, halls),
    };
  }

  // Match by hall name keywords
  for (const h of halls) {
    const hNameLower = h.name.toLowerCase();
    const hBaseName = hNameLower.replace(/\s*hall$/, '').trim(); // e.g. "vera", "brew"
    if (str.includes(hBaseName) || str.includes(hNameLower)) {
      return {
        hallId: h.hallNumber,
        hallName: h.name,
      };
    }
  }

  return {
    hallId: defaultHallId,
    hallName: getHallNameByNumber(defaultHallId, halls),
  };
}

export function resolveAcademicLevel(rawVal: any, defaultLevel: AcademicLevel = 100): AcademicLevel {
  if (rawVal === 100 || rawVal === 200 || rawVal === 300 || rawVal === 400) {
    return rawVal;
  }
  const str = String(rawVal || '').trim().toLowerCase();
  if (str.includes('400') || str.includes('4th') || str === '4') return 400;
  if (str.includes('300') || str.includes('3rd') || str === '3') return 300;
  if (str.includes('200') || str.includes('2nd') || str === '2') return 200;
  if (str.includes('100') || str.includes('1st') || str === '1') return 100;
  return defaultLevel;
}

export function resolveGender(rawVal: any): 'male' | 'female' | '' {
  const str = String(rawVal || '').trim().toLowerCase();
  if (str.startsWith('f') || str.includes('fem') || str.includes('wom')) return 'female';
  if (str.startsWith('m') || str.includes('man') || str.includes('male')) return 'male';
  return '';
}

export function resolveDateOfBirth(rawVal: any): string {
  if (!rawVal) return '';
  if (typeof rawVal === 'number') {
    try {
      // Excel epoch date conversion
      const date = new Date(Math.round((rawVal - 25569) * 86400 * 1000));
      if (!isNaN(date.getTime())) {
        return date.toISOString().split('T')[0];
      }
    } catch {
      return '';
    }
  }
  const str = String(rawVal).trim();
  // Match YYYY-MM-DD or YYYY/MM/DD
  const ymd = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (ymd) {
    return `${ymd[1]}-${ymd[2].padStart(2, '0')}-${ymd[3].padStart(2, '0')}`;
  }
  // Match DD-MM-YYYY or DD/MM/YYYY
  const dmy = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  return '';
}

export async function parseSpreadsheetFile(
  file: File,
  halls: HallDoc[] = DEFAULT_HALLS,
  defaultHallId: number = 1,
  defaultLevel: AcademicLevel = 100
): Promise<SpreadsheetParseResult> {
  const [XLSX, buffer] = await Promise.all([import('xlsx'), file.arrayBuffer()]);
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('The uploaded file does not contain any sheets.');
  }

  const sheet = workbook.Sheets[firstSheetName];
  const rawRows: Record<string, any>[] = XLSX.utils.sheet_to_json(sheet, { defval: '' });

  if (rawRows.length === 0) {
    throw new Error('The spreadsheet is empty. Please ensure member data is present on row 2 and below.');
  }

  const sampleKeys = Object.keys(rawRows[0] || {});
  const nameKey = findColumnKey(sampleKeys, [/^(fullname|name|membername|studentname|names)$/, /name/]);
  const phoneKey = findColumnKey(sampleKeys, [
    /^(phone|phonenumber|tel|telephone|contact|contactnumber|mobile|mobilenumber)$/,
    /phone|tel|contact|mobile/,
  ]);
  const emailKey = findColumnKey(sampleKeys, [/^(email|emailaddress|mail)$/, /email|mail/]);
  const hallKey = findColumnKey(sampleKeys, [/^(campushall|hall|hallresidence|residence|hostel|hallname)$/, /hall|residence|hostel/]);
  const levelKey = findColumnKey(sampleKeys, [/^(academiclevel|level|year|class|academicyear)$/, /level|year|class/]);
  const genderKey = findColumnKey(sampleKeys, [/^(gender|sex)$/, /gender|sex/]);
  const progKey = findColumnKey(sampleKeys, [
    /^(programofstudy|program|programme|course|department|dept|major)$/,
    /program|programme|course|major/,
  ]);
  const dobKey = findColumnKey(sampleKeys, [/^(dateofbirth|dob|birthdate|birth|dateofbirthyyyymmdd)$/, /birth|dob/]);
  const roomKey = findColumnKey(sampleKeys, [/^(roomnumber|room|roomno)$/, /room/]);

  if (!nameKey && !phoneKey) {
    throw new Error(
      'Could not detect "Full Name" or "Phone" columns in your spreadsheet. Please download our sample template to see the required column headers.'
    );
  }

  const allRows: ParsedSpreadsheetRow[] = [];
  const validRows: ParsedSpreadsheetRow[] = [];
  const invalidRows: ParsedSpreadsheetRow[] = [];

  rawRows.forEach((row, idx) => {
    const rawName = String(nameKey ? row[nameKey] : '').trim();
    const rawPhone = String(phoneKey ? row[phoneKey] : '').trim();
    const rawEmail = String(emailKey ? row[emailKey] : '').trim().toLowerCase();
    const rawHall = hallKey ? row[hallKey] : '';
    const rawLevel = levelKey ? row[levelKey] : '';
    const rawGender = genderKey ? row[genderKey] : '';
    const rawProg = String(progKey ? row[progKey] : '').trim();
    const rawDob = dobKey ? row[dobKey] : '';
    const rawRoom = String(roomKey ? row[roomKey] : '').trim();

    const normPhone = normalizePhone(rawPhone) || rawPhone;
    const { hallId, hallName } = resolveHall(rawHall, halls, defaultHallId);
    const academicLevel = resolveAcademicLevel(rawLevel, defaultLevel);
    const gender = resolveGender(rawGender);
    const dateOfBirth = resolveDateOfBirth(rawDob);

    let cleanEmail = rawEmail;
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      cleanEmail = '';
    }

    let isValid = true;
    let validationError: string | undefined;

    if (!rawName || rawName.length < 2) {
      isValid = false;
      validationError = 'Name is missing or too short (min 2 characters)';
    } else if (!normPhone || normPhone.length < 6) {
      isValid = false;
      validationError = 'Phone number is missing or invalid';
    }

    const parsedRow: ParsedSpreadsheetRow = {
      rowNumber: idx + 2, // Excel row number (1-based + 1 for header)
      fullName: rawName,
      phone: rawPhone,
      normalizedPhone: normPhone,
      email: cleanEmail,
      academicLevel,
      hallId,
      hallName,
      gender,
      programOfStudy: rawProg,
      dateOfBirth,
      roomNumber: rawRoom,
      isValid,
      validationError,
    };

    allRows.push(parsedRow);
    if (isValid) {
      validRows.push(parsedRow);
    } else {
      invalidRows.push(parsedRow);
    }
  });

  return {
    fileName: file.name,
    totalRows: allRows.length,
    validRows,
    invalidRows,
    allRows,
  };
}

import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import {
  dispatchSmsViaProvider,
  maskSecret,
  normalizePhoneNumber,
  renderSmsTemplate,
  SmsProviderType,
  SmsSecrets,
} from './smsProviders';

initializeApp();

const db = getFirestore();
const auth = getAuth();

type UserRole = 'super_admin' | 'hall_executive' | 'financial_secretary' | 'organizing_team';
type AcademicLevel = 100 | 200 | 300 | 400;

const VALID_ROLES: UserRole[] = [
  'super_admin',
  'hall_executive',
  'financial_secretary',
  'organizing_team',
];

function requireRole(
  authContext: { uid: string; token: Record<string, unknown> } | undefined,
  allowedRoles: UserRole[]
): { uid: string; role: UserRole; hallId: number | null } {
  if (!authContext) {
    throw new HttpsError('unauthenticated', 'You must be signed in to perform this action.');
  }
  const role = authContext.token.role as UserRole | undefined;
  const hallId =
    typeof authContext.token.hallId === 'number' ? authContext.token.hallId : null;
  if (!role || !allowedRoles.includes(role)) {
    throw new HttpsError('permission-denied', 'Your role is not authorized for this action.');
  }
  return { uid: authContext.uid, role, hallId };
}

function getDefaultHalls() {
  return Array.from({ length: 8 }, (_, idx) => {
    const hallNumber = idx + 1;
    return {
      hallNumber,
      name: `Hall ${hallNumber}`,
      description: `APOSA Campus Fellowship — Hall ${hallNumber} Residence`,
      isActive: true,
    };
  });
}

function parseBirthMonthDay(dob?: string): { birthMonth: number | null; birthDay: number | null } {
  if (!dob || !/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
    return { birthMonth: null, birthDay: null };
  }
  const [, mm, dd] = dob.split('-').map(Number);
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) {
    return { birthMonth: null, birthDay: null };
  }
  return { birthMonth: mm, birthDay: dd };
}

async function getSmsSettingsAndSecrets() {
  const [configSnap, secretsSnap] = await Promise.all([
    db.doc('settings/smsConfig').get(),
    db.doc('settings/smsSecrets').get(),
  ]);
  const config = (configSnap.data() ?? {}) as Record<string, unknown>;
  const secrets = (secretsSnap.data() ?? {}) as SmsSecrets;

  return {
    activeProvider: ((config.activeProvider as SmsProviderType) || 'arkesel') as SmsProviderType,
    senderId: typeof config.senderId === 'string' && config.senderId ? config.senderId : 'APOSA',
    welcomeSmsEnabled: config.welcomeSmsEnabled !== false,
    welcomeSmsTemplate:
      typeof config.welcomeSmsTemplate === 'string' && config.welcomeSmsTemplate
        ? config.welcomeSmsTemplate
        : 'Welcome to APOSA, {{firstName}}! We are blessed to have you worship with us. Your {{hallName}} Executive will reach out shortly.',
    birthdaySmsEnabled: config.birthdaySmsEnabled !== false,
    birthdaySmsTemplate:
      typeof config.birthdaySmsTemplate === 'string' && config.birthdaySmsTemplate
        ? config.birthdaySmsTemplate
        : 'Happy Birthday {{firstName}}! The Apostolic Church Campus Fellowship (APOSA) celebrates God’s grace over your life today.',
    secrets,
  };
}

// ============================================================================
// 1. BOOTSTRAP FIRST SUPER ADMIN & INITIAL SYSTEM DATA
// ============================================================================
export const bootstrapSuperAdmin = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Sign in first before bootstrapping Super Admin.');
  }

  const uid = request.auth.uid;
  const userRecord = await auth.getUser(uid);
  const fullName =
    typeof request.data?.fullName === 'string' && request.data.fullName.trim()
      ? request.data.fullName.trim()
      : userRecord.displayName || 'APOSA Super Admin';

  await db.runTransaction(async (tx) => {
    const bootstrapRef = db.doc('settings/bootstrap');
    const bootstrapSnap = await tx.get(bootstrapRef);
    if (bootstrapSnap.exists) {
      throw new HttpsError(
        'failed-precondition',
        'System has already been bootstrapped. Contact an existing Super Admin.'
      );
    }

    tx.set(bootstrapRef, {
      initialized: true,
      initializedAt: FieldValue.serverTimestamp(),
    });

    for (const hall of getDefaultHalls()) {
      tx.set(db.doc(`halls/${hall.hallNumber}`), {
        ...hall,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    tx.set(db.doc('settings/general'), {
      fellowshipName: 'The Apostolic Church – Campus Fellowship (APOSA)',
      shortName: 'APOSA',
      currency: 'GHS',
      currentSemester: '2026/2027 - Semester 1',
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.set(db.doc('settings/smsConfig'), {
      activeProvider: 'arkesel',
      senderId: 'APOSA',
      welcomeSmsEnabled: true,
      welcomeSmsTemplate:
        'Welcome to APOSA, {{firstName}}! We are blessed to have you worship with us. Your {{hallName}} Executive will reach out shortly.',
      birthdaySmsEnabled: true,
      birthdaySmsTemplate:
        'Happy Birthday {{firstName}}! APOSA celebrates God’s grace over your life today.',
      hasArkeselKey: false,
      hasHubtelKeys: false,
      hasTwilioKeys: false,
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.set(db.doc(`staffUsers/${uid}`), {
      uid,
      fullName,
      email: userRecord.email || '',
      role: 'super_admin',
      hallId: null,
      isActive: true,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  await auth.setCustomUserClaims(uid, { role: 'super_admin', hallId: null });
  return { success: true, role: 'super_admin' };
});

// ============================================================================
// 2. MANAGE STAFF USERS & CUSTOM CLAIMS (SUPER ADMIN ONLY)
// ============================================================================
export const manageStaffUser = onCall(async (request) => {
  const actor = requireRole(request.auth, ['super_admin']);
  const action = request.data?.action as 'create' | 'updateRole' | 'toggleActive' | undefined;

  if (!action || !['create', 'updateRole', 'toggleActive'].includes(action)) {
    throw new HttpsError('invalid-argument', 'Invalid staff management action.');
  }

  if (action === 'create') {
    const email = String(request.data?.email || '').trim().toLowerCase();
    const password = String(request.data?.password || '');
    const fullName = String(request.data?.fullName || '').trim();
    const role = request.data?.role as UserRole;
    const rawHallId = request.data?.hallId;
    const hallId = role === 'hall_executive' ? Number(rawHallId) : null;

    if (!email || password.length < 6 || !fullName || !VALID_ROLES.includes(role)) {
      throw new HttpsError(
        'invalid-argument',
        'Valid full name, email, password (min 6 chars), and role are required.'
      );
    }
    if (role === 'hall_executive' && (!hallId || hallId < 1 || hallId > 8)) {
      throw new HttpsError(
        'invalid-argument',
        'Hall Executive accounts must be assigned to Hall 1 through 8.'
      );
    }

    const userRecord = await auth.createUser({
      email,
      password,
      displayName: fullName,
      emailVerified: true,
    });

    await auth.setCustomUserClaims(userRecord.uid, { role, hallId });

    await db.doc(`staffUsers/${userRecord.uid}`).set({
      uid: userRecord.uid,
      fullName,
      email,
      role,
      hallId,
      isActive: true,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    await db.collection('auditLogs').add({
      actorUid: actor.uid,
      action: 'CREATE_STAFF_USER',
      targetUid: userRecord.uid,
      details: { role, hallId, email },
      createdAt: FieldValue.serverTimestamp(),
    });

    return { success: true, uid: userRecord.uid };
  }

  if (action === 'updateRole') {
    const targetUid = String(request.data?.uid || '');
    const role = request.data?.role as UserRole;
    const hallId = role === 'hall_executive' ? Number(request.data?.hallId) : null;

    if (!targetUid || !VALID_ROLES.includes(role)) {
      throw new HttpsError('invalid-argument', 'Target user ID and valid role are required.');
    }
    if (role === 'hall_executive' && (!hallId || hallId < 1 || hallId > 8)) {
      throw new HttpsError(
        'invalid-argument',
        'Hall Executive accounts must be assigned to Hall 1 through 8.'
      );
    }

    await auth.setCustomUserClaims(targetUid, { role, hallId });
    await db.doc(`staffUsers/${targetUid}`).update({
      role,
      hallId,
      updatedAt: FieldValue.serverTimestamp(),
    });

    await db.collection('auditLogs').add({
      actorUid: actor.uid,
      action: 'UPDATE_STAFF_ROLE',
      targetUid,
      details: { role, hallId },
      createdAt: FieldValue.serverTimestamp(),
    });

    return { success: true };
  }

  // toggleActive
  const targetUid = String(request.data?.uid || '');
  const isActive = Boolean(request.data?.isActive);
  if (!targetUid || targetUid === actor.uid) {
    throw new HttpsError('invalid-argument', 'Cannot deactivate your own Super Admin account.');
  }

  await auth.updateUser(targetUid, { disabled: !isActive });
  await db.doc(`staffUsers/${targetUid}`).update({
    isActive,
    updatedAt: FieldValue.serverTimestamp(),
  });

  return { success: true };
});

// ============================================================================
// 3. BULK PROMOTE MEMBERS & TRANSITION LEVEL 400 TO ALUMNI COLLECTION
// ============================================================================
export const bulkPromoteMembers = onCall(async (request) => {
  const actor = requireRole(request.auth, ['super_admin']);
  const graduationYear = Number(request.data?.graduationYear) || new Date().getFullYear();
  const academicYear =
    typeof request.data?.academicYear === 'string' && request.data.academicYear.trim()
      ? request.data.academicYear.trim()
      : `${graduationYear}/${graduationYear + 1}`;

  const membersSnap = await db.collection('members').where('status', '==', 'active').get();
  if (membersSnap.empty) {
    return { promotedCount: 0, graduatedCount: 0 };
  }

  let promotedCount = 0;
  let graduatedCount = 0;

  let batch = db.batch();
  let opCount = 0;

  const commitIfNeeded = async (force = false) => {
    if (opCount >= 400 || (force && opCount > 0)) {
      await batch.commit();
      batch = db.batch();
      opCount = 0;
    }
  };

  for (const memberDoc of membersSnap.docs) {
    const data = memberDoc.data();
    const level = Number(data.academicLevel) as AcademicLevel;

    if (level === 400) {
      const alumniRef = db.collection('alumni').doc(memberDoc.id);
      batch.set(alumniRef, {
        ...data,
        lastAcademicLevel: 400,
        graduationYear,
        graduatedAt: FieldValue.serverTimestamp(),
        promotedByUid: actor.uid,
      });
      batch.delete(memberDoc.ref);
      opCount += 2;
      graduatedCount += 1;
    } else if (level === 100 || level === 200 || level === 300) {
      const nextLevel = (level + 100) as AcademicLevel;
      batch.update(memberDoc.ref, {
        academicLevel: nextLevel,
        updatedAt: FieldValue.serverTimestamp(),
      });
      opCount += 1;
      promotedCount += 1;
    }

    await commitIfNeeded(false);
  }

  await commitIfNeeded(true);

  await db.collection('promotionLogs').add({
    academicYear,
    graduationYear,
    promotedCount,
    graduatedCount,
    executedByUid: actor.uid,
    createdAt: FieldValue.serverTimestamp(),
  });

  await db.collection('auditLogs').add({
    actorUid: actor.uid,
    action: 'BULK_LEVEL_PROMOTION',
    details: { academicYear, graduationYear, promotedCount, graduatedCount },
    createdAt: FieldValue.serverTimestamp(),
  });

  return { promotedCount, graduatedCount };
});

// ============================================================================
// 4. PUBLIC MEMBER SELF-REGISTRATION (DUPLICATE-SAFE, ZERO PII LEAK)
// ============================================================================
export const submitSelfRegistration = onCall(async (request) => {
  const fullName = String(request.data?.fullName || '').trim();
  const rawPhone = String(request.data?.phone || '').trim();
  const email = String(request.data?.email || '').trim().toLowerCase();
  const academicLevel = Number(request.data?.academicLevel) as AcademicLevel;
  const hallId = Number(request.data?.hallId);
  const roomNumber = String(request.data?.roomNumber || '').trim();
  const programOfStudy = String(request.data?.programOfStudy || '').trim();
  const gender = String(request.data?.gender || '').trim();
  const dateOfBirth = String(request.data?.dateOfBirth || '').trim();

  if (!fullName || fullName.length < 2 || fullName.length > 100) {
    throw new HttpsError('invalid-argument', 'Please provide your full name.');
  }
  const phone = normalizePhoneNumber(rawPhone);
  if (!phone || phone.length < 10) {
    throw new HttpsError('invalid-argument', 'Please provide a valid phone number.');
  }
  if (![100, 200, 300, 400].includes(academicLevel)) {
    throw new HttpsError('invalid-argument', 'Academic level must be 100, 200, 300, or 400.');
  }
  if (!hallId || hallId < 1 || hallId > 8) {
    throw new HttpsError('invalid-argument', 'Please select a valid hall (1 through 8).');
  }

  const existing = await db
    .collection('members')
    .where('phone', '==', phone)
    .limit(1)
    .get();

  if (!existing.empty) {
    throw new HttpsError(
      'already-exists',
      'A fellowship member with this phone number is already registered.'
    );
  }

  const hallSnap = await db.doc(`halls/${hallId}`).get();
  const hallName = (hallSnap.data()?.name as string) || `Hall ${hallId}`;
  const { birthMonth, birthDay } = parseBirthMonthDay(dateOfBirth);

  const memberRef = await db.collection('members').add({
    fullName,
    phone,
    email,
    academicLevel,
    hallId,
    hallName,
    roomNumber,
    programOfStudy,
    gender: gender === 'male' || gender === 'female' ? gender : '',
    dateOfBirth: birthMonth ? dateOfBirth : '',
    birthMonth,
    birthDay,
    status: 'active',
    joinedVia: 'self_register',
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  return { success: true, memberId: memberRef.id, hallName };
});

// ============================================================================
// 5. DYNAMIC QR CODE CHECK-IN (ACTIVE/CLOSED CHECK + LIVE CLOCK VERIFICATION)
// ============================================================================
export const submitQrCheckIn = onCall(async (request) => {
  const eventId = String(request.data?.eventId || '').trim();
  const token = String(request.data?.token || '').trim();
  const rawIdentifier = String(request.data?.identifier || '').trim();

  if (!eventId || !token || !rawIdentifier) {
    throw new HttpsError(
      'invalid-argument',
      'Event ID, QR verification token, and your phone number or email are required.'
    );
  }

  const eventRef = db.doc(`events/${eventId}`);
  const eventSnap = await eventRef.get();
  if (!eventSnap.exists) {
    throw new HttpsError('not-found', 'This event could not be found.');
  }

  const eventData = eventSnap.data()!;
  if (eventData.qrToken !== token) {
    throw new HttpsError('permission-denied', 'Invalid QR verification token for this event.');
  }
  if (eventData.status !== 'active') {
    throw new HttpsError(
      'failed-precondition',
      'Check-in for this event has been closed by an administrator.'
    );
  }

  // Locate member by normalized phone or lowercase email
  let memberSnap = null;
  if (rawIdentifier.includes('@')) {
    const q = await db
      .collection('members')
      .where('email', '==', rawIdentifier.toLowerCase())
      .where('status', '==', 'active')
      .limit(1)
      .get();
    if (!q.empty) memberSnap = q.docs[0];
  } else {
    const normalizedPhone = normalizePhoneNumber(rawIdentifier);
    const q = await db
      .collection('members')
      .where('phone', '==', normalizedPhone)
      .where('status', '==', 'active')
      .limit(1)
      .get();
    if (!q.empty) memberSnap = q.docs[0];
  }

  if (!memberSnap) {
    throw new HttpsError(
      'not-found',
      'No active member matched that phone or email. Please use Self-Register or ask an usher.'
    );
  }

  const memberData = memberSnap.data();
  const memberId = memberSnap.id;
  const attendanceRef = eventRef.collection('attendance').doc(memberId);
  const serverNowMs = Date.now();
  const verificationCode = `${eventId.slice(0, 4).toUpperCase()}-${memberId
    .slice(-4)
    .toUpperCase()}`;

  const result = await db.runTransaction(async (tx) => {
    const existingRecord = await tx.get(attendanceRef);
    if (existingRecord.exists) {
      const existingData = existingRecord.data()!;
      const checkedAt =
        existingData.checkedInAt instanceof Timestamp
          ? existingData.checkedInAt.toMillis()
          : serverNowMs;
      return {
        alreadyCheckedIn: true,
        checkedInAtMs: checkedAt,
      };
    }

    tx.set(attendanceRef, {
      eventId,
      memberId,
      memberName: memberData.fullName,
      memberPhone: memberData.phone,
      hallId: memberData.hallId,
      academicLevel: memberData.academicLevel,
      method: 'qr_scan',
      status: 'present',
      checkedInAt: Timestamp.fromMillis(serverNowMs),
      syncedAt: FieldValue.serverTimestamp(),
      clientMutationId: null,
      recordedByUid: null,
    });

    tx.update(eventRef, {
      attendanceCount: FieldValue.increment(1),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return {
      alreadyCheckedIn: false,
      checkedInAtMs: serverNowMs,
    };
  });

  return {
    success: true,
    alreadyCheckedIn: result.alreadyCheckedIn,
    memberName: memberData.fullName,
    hallName: memberData.hallName || `Hall ${memberData.hallId}`,
    academicLevel: memberData.academicLevel,
    eventTitle: eventData.title,
    checkedInAtMs: result.checkedInAtMs,
    serverNowMs,
    verificationCode,
  };
});

// ============================================================================
// 6. SAVE SMS PROVIDER CONFIGURATION (SECRETS STORED SERVER-ONLY)
// ============================================================================
export const saveSmsConfig = onCall(async (request) => {
  const actor = requireRole(request.auth, ['super_admin']);
  const activeProvider = request.data?.activeProvider as SmsProviderType;
  const senderId = String(request.data?.senderId || 'APOSA').trim().slice(0, 11);

  if (!['arkesel', 'hubtel', 'twilio'].includes(activeProvider)) {
    throw new HttpsError('invalid-argument', 'Invalid SMS provider selected.');
  }

  const existingSecretsSnap = await db.doc('settings/smsSecrets').get();
  const existingSecrets = (existingSecretsSnap.data() ?? {}) as SmsSecrets;

  const updatedSecrets: SmsSecrets = {
    arkeselApiKey:
      typeof request.data?.arkeselApiKey === 'string' && request.data.arkeselApiKey.trim()
        ? request.data.arkeselApiKey.trim()
        : existingSecrets.arkeselApiKey || '',
    hubtelClientId:
      typeof request.data?.hubtelClientId === 'string' && request.data.hubtelClientId.trim()
        ? request.data.hubtelClientId.trim()
        : existingSecrets.hubtelClientId || '',
    hubtelClientSecret:
      typeof request.data?.hubtelClientSecret === 'string' &&
      request.data.hubtelClientSecret.trim()
        ? request.data.hubtelClientSecret.trim()
        : existingSecrets.hubtelClientSecret || '',
    twilioAccountSid:
      typeof request.data?.twilioAccountSid === 'string' && request.data.twilioAccountSid.trim()
        ? request.data.twilioAccountSid.trim()
        : existingSecrets.twilioAccountSid || '',
    twilioAuthToken:
      typeof request.data?.twilioAuthToken === 'string' && request.data.twilioAuthToken.trim()
        ? request.data.twilioAuthToken.trim()
        : existingSecrets.twilioAuthToken || '',
    twilioFromNumber:
      typeof request.data?.twilioFromNumber === 'string' && request.data.twilioFromNumber.trim()
        ? request.data.twilioFromNumber.trim()
        : existingSecrets.twilioFromNumber || '',
  };

  await db.doc('settings/smsSecrets').set(updatedSecrets);
  await db.doc('settings/smsConfig').set(
    {
      activeProvider,
      senderId,
      welcomeSmsEnabled: Boolean(request.data?.welcomeSmsEnabled ?? true),
      welcomeSmsTemplate: String(request.data?.welcomeSmsTemplate || ''),
      birthdaySmsEnabled: Boolean(request.data?.birthdaySmsEnabled ?? true),
      birthdaySmsTemplate: String(request.data?.birthdaySmsTemplate || ''),
      hasArkeselKey: Boolean(updatedSecrets.arkeselApiKey),
      arkeselKeyHint: maskSecret(updatedSecrets.arkeselApiKey),
      hasHubtelKeys: Boolean(updatedSecrets.hubtelClientId && updatedSecrets.hubtelClientSecret),
      hubtelClientHint: maskSecret(updatedSecrets.hubtelClientId),
      hasTwilioKeys: Boolean(updatedSecrets.twilioAccountSid && updatedSecrets.twilioAuthToken),
      twilioSidHint: maskSecret(updatedSecrets.twilioAccountSid),
      twilioFromNumber: updatedSecrets.twilioFromNumber || '',
      updatedByUid: actor.uid,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  return { success: true };
});

// ============================================================================
// 7. TARGETED BULK SMS BROADCAST (BY HALL, LEVEL, OR ABSENTEES)
// ============================================================================
export const sendBulkSms = onCall(async (request) => {
  const actor = requireRole(request.auth, ['super_admin']);
  const title = String(request.data?.title || 'Fellowship Broadcast').trim();
  const messageBody = String(request.data?.messageBody || '').trim();
  const targetMode = String(request.data?.targetMode || 'all') as
    | 'all'
    | 'by_hall'
    | 'absentees';
  const hallIds = Array.isArray(request.data?.hallIds)
    ? (request.data.hallIds as number[]).map(Number).filter((h) => h >= 1 && h <= 8)
    : [];
  const requestedEventId = String(request.data?.eventId || '').trim();

  if (!messageBody || messageBody.length > 640) {
    throw new HttpsError(
      'invalid-argument',
      'SMS message body is required and must be 640 characters or fewer.'
    );
  }

  const smsConfig = await getSmsSettingsAndSecrets();

  // Fetch active members (filter by hall if specified)
  const membersSnap = await db.collection('members').where('status', '==', 'active').get();
  let targetMembers = membersSnap.docs.map((doc) => ({
    id: doc.id,
    ...(doc.data() as {
      fullName: string;
      phone: string;
      hallId: number;
      hallName?: string;
    }),
  }));

  if (hallIds.length > 0) {
    targetMembers = targetMembers.filter((m) => hallIds.includes(m.hallId));
  }

  let resolvedEventId = requestedEventId;
  if (targetMode === 'absentees') {
    if (!resolvedEventId) {
      const latestEventSnap = await db
        .collection('events')
        .orderBy('eventDate', 'desc')
        .limit(1)
        .get();
      if (latestEventSnap.empty) {
        throw new HttpsError(
          'failed-precondition',
          'No recent event found to determine absentees.'
        );
      }
      resolvedEventId = latestEventSnap.docs[0].id;
    }
    const attendanceSnap = await db
      .collection(`events/${resolvedEventId}/attendance`)
      .get();
    const presentMemberIds = new Set(attendanceSnap.docs.map((d) => d.id));
    targetMembers = targetMembers.filter((m) => !presentMemberIds.has(m.id));
  }

  const campaignRef = await db.collection('smsCampaigns').add({
    title,
    messageBody,
    triggerType: 'manual_broadcast',
    targetFilter: {
      targetMode,
      hallIds,
      eventId: resolvedEventId || null,
    },
    provider: smsConfig.activeProvider,
    totalRecipients: targetMembers.length,
    successCount: 0,
    failedCount: 0,
    sentByUid: actor.uid,
    createdAt: FieldValue.serverTimestamp(),
  });

  let successCount = 0;
  let failedCount = 0;

  for (const member of targetMembers) {
    const firstName = member.fullName.split(' ')[0] || member.fullName;
    const personalized = renderSmsTemplate(messageBody, {
      firstName,
      fullName: member.fullName,
      hallName: member.hallName || `Hall ${member.hallId}`,
    });

    const result = await dispatchSmsViaProvider({
      provider: smsConfig.activeProvider,
      senderId: smsConfig.senderId,
      to: member.phone,
      message: personalized,
      secrets: smsConfig.secrets,
    });

    if (result.success) successCount += 1;
    else failedCount += 1;

    await db.collection('smsLogs').add({
      campaignId: campaignRef.id,
      memberId: member.id,
      firstTimerId: null,
      recipientName: member.fullName,
      recipientPhone: member.phone,
      messageBody: personalized,
      triggerType: 'manual_broadcast',
      status: result.success ? 'sent' : 'failed',
      providerMessageId: result.providerMessageId || null,
      errorMessage: result.error || null,
      birthdayYear: null,
      createdAt: FieldValue.serverTimestamp(),
    });
  }

  await campaignRef.update({ successCount, failedCount });

  return {
    campaignId: campaignRef.id,
    totalRecipients: targetMembers.length,
    successCount,
    failedCount,
  };
});

// ============================================================================
// 8. AUTOMATIC WELCOME SMS ON FIRST-TIMER DOCUMENT CREATION
// ============================================================================
export const onFirstTimerCreated = onDocumentCreated('firstTimers/{slipId}', async (event) => {
  const snapshot = event.data;
  if (!snapshot) return;

  const data = snapshot.data();
  const smsConfig = await getSmsSettingsAndSecrets();

  // Ensure assignedHallId mirrors hallId for Hall Executive routing
  if (data.assignedHallId !== data.hallId) {
    await snapshot.ref.update({ assignedHallId: data.hallId });
  }

  if (!smsConfig.welcomeSmsEnabled) {
    await snapshot.ref.update({ welcomeSmsSent: false, welcomeSmsStatus: 'disabled' });
    return;
  }

  const fullName = String(data.fullName || 'Friend');
  const firstName = fullName.split(' ')[0] || fullName;
  const hallName = String(data.hallName || `Hall ${data.hallId}`);
  const message = renderSmsTemplate(smsConfig.welcomeSmsTemplate, {
    firstName,
    fullName,
    hallName,
  });

  const campaignRef = await db.collection('smsCampaigns').add({
    title: `First-Timer Welcome: ${fullName}`,
    messageBody: message,
    triggerType: 'welcome_automation',
    targetFilter: { hallId: data.hallId },
    provider: smsConfig.activeProvider,
    totalRecipients: 1,
    successCount: 0,
    failedCount: 0,
    sentByUid: null,
    createdAt: FieldValue.serverTimestamp(),
  });

  const result = await dispatchSmsViaProvider({
    provider: smsConfig.activeProvider,
    senderId: smsConfig.senderId,
    to: String(data.phone || ''),
    message,
    secrets: smsConfig.secrets,
  });

  await db.collection('smsLogs').add({
    campaignId: campaignRef.id,
    memberId: null,
    firstTimerId: snapshot.id,
    recipientName: fullName,
    recipientPhone: String(data.phone || ''),
    messageBody: message,
    triggerType: 'welcome_automation',
    status: result.success ? 'sent' : 'failed',
    providerMessageId: result.providerMessageId || null,
    errorMessage: result.error || null,
    birthdayYear: null,
    createdAt: FieldValue.serverTimestamp(),
  });

  await campaignRef.update({
    successCount: result.success ? 1 : 0,
    failedCount: result.success ? 0 : 1,
  });

  await snapshot.ref.update({
    welcomeSmsSent: result.success,
    welcomeSmsStatus: result.success ? 'sent' : 'failed',
    updatedAt: FieldValue.serverTimestamp(),
  });
});

// ============================================================================
// 9. DAILY BIRTHDAY SMS CRON JOB (IDEMPOTENT PER YEAR)
// ============================================================================
export const dailyBirthdaySms = onSchedule(
  {
    schedule: '0 7 * * *',
    timeZone: 'Africa/Accra',
  },
  async () => {
    const smsConfig = await getSmsSettingsAndSecrets();
    if (!smsConfig.birthdaySmsEnabled) return;

    const now = new Date();
    const accraDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Accra',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
    const [year, month, day] = accraDate.split('-').map(Number);

    const celebrantsSnap = await db
      .collection('members')
      .where('status', '==', 'active')
      .where('birthMonth', '==', month)
      .where('birthDay', '==', day)
      .get();

    if (celebrantsSnap.empty) return;

    const campaignRef = await db.collection('smsCampaigns').add({
      title: `Daily Birthday Wishes (${accraDate})`,
      messageBody: smsConfig.birthdaySmsTemplate,
      triggerType: 'birthday_cron',
      targetFilter: { birthMonth: month, birthDay: day },
      provider: smsConfig.activeProvider,
      totalRecipients: celebrantsSnap.size,
      successCount: 0,
      failedCount: 0,
      sentByUid: null,
      createdAt: FieldValue.serverTimestamp(),
    });

    let successCount = 0;
    let failedCount = 0;

    for (const memberDoc of celebrantsSnap.docs) {
      const logDocId = `bday_${year}_${memberDoc.id}`;
      const logRef = db.doc(`smsLogs/${logDocId}`);
      const alreadyLogged = await logRef.get();
      if (alreadyLogged.exists) continue;

      const member = memberDoc.data();
      const fullName = String(member.fullName || 'Member');
      const firstName = fullName.split(' ')[0] || fullName;
      const message = renderSmsTemplate(smsConfig.birthdaySmsTemplate, {
        firstName,
        fullName,
        hallName: String(member.hallName || `Hall ${member.hallId}`),
      });

      const result = await dispatchSmsViaProvider({
        provider: smsConfig.activeProvider,
        senderId: smsConfig.senderId,
        to: String(member.phone || ''),
        message,
        secrets: smsConfig.secrets,
      });

      if (result.success) successCount += 1;
      else failedCount += 1;

      await logRef.set({
        campaignId: campaignRef.id,
        memberId: memberDoc.id,
        firstTimerId: null,
        recipientName: fullName,
        recipientPhone: String(member.phone || ''),
        messageBody: message,
        triggerType: 'birthday_cron',
        status: result.success ? 'sent' : 'failed',
        providerMessageId: result.providerMessageId || null,
        errorMessage: result.error || null,
        birthdayYear: year,
        createdAt: FieldValue.serverTimestamp(),
      });
    }

    await campaignRef.update({ successCount, failedCount });
  }
);


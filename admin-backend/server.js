import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import admin from 'firebase-admin';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Initialize Firebase Admin
let credential;
if (process.env.FIREBASE_SERVICE_ACCOUNT) {
  try {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
    const parsed = raw.startsWith('{') ? JSON.parse(raw) : JSON.parse(Buffer.from(raw, 'base64').toString('utf8'));
    credential = admin.credential.cert(parsed);
  } catch (err) {
    console.error('Failed to parse FIREBASE_SERVICE_ACCOUNT env var:', err);
  }
}

if (!credential) {
  const localKeyPath = path.resolve(__dirname, '..', 'service-account.json');
  if (fs.existsSync(localKeyPath)) {
    const keyData = JSON.parse(fs.readFileSync(localKeyPath, 'utf8'));
    credential = admin.credential.cert(keyData);
  }
}

if (!credential) {
  console.warn('⚠️ No Firebase service account key found. Using default application credentials.');
  admin.initializeApp();
} else {
  admin.initializeApp({ credential });
}

const app = express();
const port = process.env.PORT || 4000;

app.use(cors({ origin: true }));
app.use(express.json());

app.get('/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

/**
 * POST /api/delete-user
 * Headers: Authorization: Bearer <Firebase_ID_Token>
 * Body: { uid?: string, email?: string }
 */
app.post('/api/delete-user', async (req, res) => {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or invalid Authorization header.' });
  }

  const idToken = authHeader.split('Bearer ')[1].trim();

  try {
    // 1. Verify that caller is an authenticated user
    const decodedToken = await admin.auth().verifyIdToken(idToken);
    const callerUid = decodedToken.uid;

    // 2. Check if caller is Super Admin in Firestore
    const callerDoc = await admin.firestore().collection('staffUsers').doc(callerUid).get();
    const callerData = callerDoc.data();
    const isSuperAdmin =
      callerData?.role === 'super_admin' ||
      decodedToken.email === 'cyberboyclinton@gmail.com';

    if (!isSuperAdmin) {
      return res.status(403).json({ error: 'Only the Super Admin is authorized to delete user accounts.' });
    }

    const { uid, email } = req.body;
    const targetUid = uid?.trim();
    const targetEmail = email?.trim()?.toLowerCase();

    if (!targetUid && !targetEmail) {
      return res.status(400).json({ error: 'Either uid or email must be provided.' });
    }

    // Safety guard: Never delete the primary Super Admin account
    if (
      (targetUid && targetUid === 'pwTq00URC6ZDWms87sxYgkQP4n13') ||
      (targetEmail && targetEmail === 'cyberboyclinton@gmail.com')
    ) {
      return res.status(400).json({ error: 'The primary Super Admin account cannot be deleted.' });
    }

    let deletedCount = 0;
    const deletedUids = [];

    // 1. Delete by UID if provided
    if (targetUid) {
      try {
        await admin.auth().deleteUser(targetUid);
        deletedCount++;
        deletedUids.push(targetUid);
        console.log(`Successfully deleted user by UID: ${targetUid}`);
      } catch (delErr) {
        if (delErr.code !== 'auth/user-not-found') {
          console.warn('Notice deleting by UID:', delErr.message || delErr);
        }
      }
    }

    // 2. Also look up and delete by email if provided
    if (targetEmail) {
      try {
        const userRec = await admin.auth().getUserByEmail(targetEmail);
        if (
          userRec &&
          !deletedUids.includes(userRec.uid) &&
          userRec.uid !== 'pwTq00URC6ZDWms87sxYgkQP4n13' &&
          (userRec.email || '').toLowerCase() !== 'cyberboyclinton@gmail.com'
        ) {
          await admin.auth().deleteUser(userRec.uid);
          deletedCount++;
          deletedUids.push(userRec.uid);
          console.log(`Successfully deleted user by email: ${targetEmail} (UID: ${userRec.uid})`);
        }
      } catch (lookupErr) {
        if (lookupErr.code !== 'auth/user-not-found') {
          console.warn('Notice looking up by email:', lookupErr.message || lookupErr);
        }
      }
    }

    return res.json({
      success: true,
      deletedCount,
      deletedUids,
      message: deletedCount > 0
        ? `Successfully purged ${deletedCount} account(s) from Firebase Authentication.`
        : 'User did not have an active Firebase Authentication account (Firestore document only).',
    });
  } catch (err) {
    console.error('Error in /api/delete-user:', err);
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Internal server error deleting user.',
    });
  }
});

app.listen(port, () => {
  console.log(`APOCASA Admin Backend listening on port ${port}`);
});


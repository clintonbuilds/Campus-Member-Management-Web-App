import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  User,
  UserCredential,
} from 'firebase/auth';
import { auth } from '../lib/firebase';
import {
  fetchProvisionedStaffProfile,
  resolveAuthenticatedProfile,
  resolveEmailForLogin,
} from '../lib/dataService';
import { StaffRole, UserRole } from '../types/aposa';

interface NativeGoogleAuthPlugin {
  signIn: () => Promise<{
    idToken: string;
    email?: string;
    displayName?: string;
  }>;
}

const NativeGoogleAuth = registerPlugin<NativeGoogleAuthPlugin>('NativeGoogleAuth');

export type AppSection =
  | 'dashboard'
  | 'events'
  | 'members'
  | 'attendance'
  | 'finance'
  | 'sms'
  | 'devotions'
  | 'settings';

export interface AuthProfile {
  uid: string;
  email: string;
  fullName: string;
  role: UserRole;
  hallId: number | null;
  bootstrappedNow?: boolean;
  membershipId?: string;
}

export interface AuthActionResult {
  requiresVerification: boolean;
  email: string;
  role?: UserRole;
  bootstrappedNow?: boolean;
}

interface AuthContextValue {
  user: AuthProfile | null;
  loading: boolean;
  isSandboxMode: boolean;
  signIn: (email: string, password: string) => Promise<AuthActionResult>;
  signInWithExecutiveRole: (
    email: string,
    password: string,
    expectedRole?: StaffRole
  ) => Promise<AuthActionResult>;
  signUp: (
    email: string,
    password: string,
    onBeforeSignOut?: (uid: string, email: string) => Promise<void>
  ) => Promise<AuthActionResult>;
  signInWithGoogle: (options?: {
    executiveOnly?: boolean;
    expectedRole?: StaffRole;
    onBeforeResolveProfile?: (user: User) => Promise<void>;
  }) => Promise<AuthActionResult>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  canAccessSection: (section: AppSection) => boolean;
}

const ROLE_PERMISSIONS: Record<UserRole, AppSection[]> = {
  super_admin: ['dashboard', 'events', 'members', 'attendance', 'finance', 'sms', 'devotions', 'settings'],
  secretary: ['dashboard', 'events', 'members', 'attendance', 'finance', 'sms'],
  hall_executive: ['dashboard', 'events', 'members', 'attendance'],
  financial_secretary: ['dashboard', 'finance'],
  organizing_team: ['dashboard', 'events', 'members', 'attendance', 'devotions'],
  member: [],
};

const AuthContext = createContext<AuthContextValue | null>(null);

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  secretary: 'General Secretary',
  hall_executive: 'Hall Executive',
  financial_secretary: 'Financial Secretary',
  organizing_team: 'Organizing Team',
  member: 'Fellowship Member',
};

function getFirebaseErrorCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    return String((err as { code?: unknown }).code || '');
  }
  return '';
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const authFlowInProgressRef = useRef(false);
  const isSandboxMode = false;

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (fbUser: User | null) => {
      if (authFlowInProgressRef.current) {
        return;
      }
      if (!fbUser) {
        if (active) {
          setUser(null);
          setLoading(false);
        }
        return;
      }

      try {
        let profile: AuthProfile | null = null;
        if (fbUser.emailVerified) {
          profile = await resolveAuthenticatedProfile({
            uid: fbUser.uid,
            email: fbUser.email || '',
            displayName: fbUser.displayName,
          });
        } else {
          // Allow active officers directly provisioned by Super Admin in staffUsers/{uid} or staffInvites
          profile = await fetchProvisionedStaffProfile(fbUser.uid, fbUser.email || '');
          if (!profile) {
            await signOut(auth).catch(() => {});
          }
        }
        if (active && !authFlowInProgressRef.current) {
          setUser(profile);
        }
      } catch {
        await signOut(auth).catch(() => {});
        if (active && !authFlowInProgressRef.current) {
          setUser(null);
        }
      } finally {
        if (active && !authFlowInProgressRef.current) {
          setLoading(false);
        }
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const authenticateWithEmailPassword = async (
    email: string,
    password: string
  ): Promise<{ requiresVerification: true; email: string } | { requiresVerification: false; profile: AuthProfile }> => {
    const trimmedEmail = email.trim();
    const cred = await signInWithEmailAndPassword(auth, trimmedEmail, password);
    let profile: AuthProfile | null = null;

    if (cred.user.emailVerified) {
      profile = await resolveAuthenticatedProfile({
        uid: cred.user.uid,
        email: cred.user.email || trimmedEmail,
        displayName: cred.user.displayName,
      });
    } else {
      profile = await fetchProvisionedStaffProfile(cred.user.uid, cred.user.email || trimmedEmail);
      if (!profile) {
        const unverifiedEmail = cred.user.email || trimmedEmail;
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Ignore rate-limit errors if a verification email was already sent recently
        } finally {
          await signOut(auth).catch(() => {});
        }
        return { requiresVerification: true, email: unverifiedEmail };
      }
    }

    return { requiresVerification: false, profile };
  };

  const mapAuthSignInError = (err: unknown): Error => {
    const code = getFirebaseErrorCode(err);
    const message = err instanceof Error ? err.message : '';
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/wrong-password' ||
      code === 'auth/user-not-found' ||
      code === 'auth/invalid-login-credentials' ||
      message.includes('INVALID_LOGIN_CREDENTIALS') ||
      code === 'auth/invalid-email' ||
      code === 'auth/missing-password' ||
      code === 'auth/missing-email'
    ) {
      return new Error('Email or password is incorrect.');
    }
    if (code === 'auth/too-many-requests') {
      return new Error(
        'Too many failed sign-in attempts. Wait a few minutes or click "Forgot password?" above to reset it.'
      );
    }
    return err instanceof Error ? err : new Error('Authentication failed.');
  };

  const signIn = async (emailOrId: string, password: string): Promise<AuthActionResult> => {
    authFlowInProgressRef.current = true;
    try {
      const effectiveEmail = await resolveEmailForLogin(emailOrId);
      const outcome = await authenticateWithEmailPassword(effectiveEmail, password);
      if (outcome.requiresVerification) {
        setUser(null);
        setLoading(false);
        return { requiresVerification: true, email: outcome.email };
      }

      setUser(outcome.profile);
      setLoading(false);
      return {
        requiresVerification: false,
        email: outcome.profile.email,
        role: outcome.profile.role,
        bootstrappedNow: outcome.profile.bootstrappedNow,
      };
    } catch (err: unknown) {
      if (auth.currentUser) {
        await signOut(auth).catch(() => {});
        setUser(null);
      }
      throw mapAuthSignInError(err);
    } finally {
      authFlowInProgressRef.current = false;
    }
  };

  const signInWithExecutiveRole = async (
    emailOrId: string,
    password: string,
    expectedRole?: StaffRole
  ): Promise<AuthActionResult> => {
    const trimmedInput = emailOrId.trim();
    if (!trimmedInput) {
      throw new Error('Please enter your officer email address or Membership ID.');
    }
    if (!password.trim()) {
      throw new Error('Please enter your officer password.');
    }

    authFlowInProgressRef.current = true;
    try {
      const trimmedEmail = await resolveEmailForLogin(trimmedInput);
      const outcome = await authenticateWithEmailPassword(trimmedEmail, password);
      if (outcome.requiresVerification) {
        setUser(null);
        setLoading(false);
        return { requiresVerification: true, email: outcome.email };
      }

      const { profile } = outcome;
      if (profile.role === 'member') {
        await signOut(auth).catch(() => {});
        setUser(null);
        throw new Error(
          `The account (${profile.email}) does not have an assigned Executive or Officer role. Ask the Super Admin to assign your role in Settings.`
        );
      }

      if (expectedRole && profile.role !== expectedRole) {
        await signOut(auth).catch(() => {});
        setUser(null);
        throw new Error(
          `This account (${profile.email}) is assigned as "${ROLE_LABELS[profile.role]}", not "${ROLE_LABELS[expectedRole]}".`
        );
      }

      setUser(profile);
      setLoading(false);
      return {
        requiresVerification: false,
        email: profile.email,
        role: profile.role,
        bootstrappedNow: profile.bootstrappedNow,
      };
    } catch (err: unknown) {
      if (auth.currentUser) {
        await signOut(auth).catch(() => {});
        setUser(null);
      }
      throw mapAuthSignInError(err);
    } finally {
      authFlowInProgressRef.current = false;
    }
  };

  const signUp = async (
    email: string,
    password: string,
    onBeforeSignOut?: (uid: string, email: string) => Promise<void>
  ): Promise<AuthActionResult> => {
    authFlowInProgressRef.current = true;
    try {
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      const createdEmail = cred.user.email || email.trim();
      try {
        if (onBeforeSignOut) {
          await onBeforeSignOut(cred.user.uid, createdEmail);
        }
        await sendEmailVerification(cred.user);
      } catch (innerErr) {
        // Rollback newly created unverified auth user if member registration failed
        // so user is not stuck with 'email-already-in-use' upon retry
        await cred.user.delete().catch(() => {});
        throw innerErr;
      } finally {
        await signOut(auth).catch(() => {});
        setUser(null);
        setLoading(false);
      }
      return { requiresVerification: true, email: createdEmail };
    } catch (err: unknown) {
      const code = getFirebaseErrorCode(err);
      const message = err instanceof Error ? err.message : '';
      if (code === 'auth/email-already-in-use' || message.includes('EMAIL_EXISTS')) {
        // Attempt to seamlessly authenticate the existing auth user if they entered the matching password
        try {
          const existingCred = await signInWithEmailAndPassword(auth, email.trim(), password);
          const existingEmail = existingCred.user.email || email.trim();
          if (onBeforeSignOut) {
            await onBeforeSignOut(existingCred.user.uid, existingEmail);
          }
          if (!existingCred.user.emailVerified) {
            await sendEmailVerification(existingCred.user).catch(() => {});
            await signOut(auth).catch(() => {});
            setUser(null);
            setLoading(false);
            return { requiresVerification: true, email: existingEmail };
          }
          const profile = await resolveAuthenticatedProfile({
            uid: existingCred.user.uid,
            email: existingEmail,
            displayName: existingCred.user.displayName,
          });
          setUser(profile);
          setLoading(false);
          return {
            requiresVerification: false,
            email: existingEmail,
            role: profile.role,
          };
        } catch (signInErr: unknown) {
          const signInCode = getFirebaseErrorCode(signInErr);
          if (
            signInCode === 'auth/wrong-password' ||
            signInCode === 'auth/invalid-credential' ||
            signInCode === 'auth/user-not-found'
          ) {
            throw new Error(
              'An account with this email already exists. Please switch to "Sign In" (or use "Forgot password?" if you need to reset it, or "Sign In with Google" if you registered with Google).'
            );
          }
          throw signInErr;
        }
      }
      if (code === 'auth/weak-password') {
        throw new Error('Password must be at least 6 characters.');
      }
      if (code === 'auth/invalid-email') {
        throw new Error('Please enter a valid email address.');
      }
      throw err;
    } finally {
      authFlowInProgressRef.current = false;
    }
  };

  const signInWithGoogle = async (options?: {
    executiveOnly?: boolean;
    expectedRole?: StaffRole;
    onBeforeResolveProfile?: (user: User) => Promise<void>;
  }): Promise<AuthActionResult> => {
    authFlowInProgressRef.current = true;
    try {
      let cred: UserCredential;

      if (Capacitor.isNativePlatform()) {
        if (!Capacitor.isPluginAvailable('NativeGoogleAuth')) {
          throw new Error(
            'Please install the latest APOCASA Android APK update to use Native Google Sign-In, or sign in with your Email & Password above.'
          );
        }
        const nativeRes = await NativeGoogleAuth.signIn();
        if (!nativeRes?.idToken) {
          throw new Error('Google Sign-In did not return a valid token.');
        }
        const googleCred = GoogleAuthProvider.credential(nativeRes.idToken);
        cred = await signInWithCredential(auth, googleCred);
      } else {
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        cred = await signInWithPopup(auth, provider);
      }

      if (options?.onBeforeResolveProfile) {
        await options.onBeforeResolveProfile(cred.user);
      }

      const accountEmail = cred.user.email || '';
      let profile: AuthProfile | null = null;

      if (cred.user.emailVerified) {
        profile = await resolveAuthenticatedProfile({
          uid: cred.user.uid,
          email: accountEmail,
          displayName: cred.user.displayName,
        });
      } else {
        profile = await fetchProvisionedStaffProfile(cred.user.uid, accountEmail);
        if (!profile) {
          try {
            await sendEmailVerification(cred.user);
          } catch {
            // Ignore rate-limit errors if a verification email was already sent recently
          } finally {
            await signOut(auth).catch(() => {});
            setUser(null);
            setLoading(false);
          }
          return { requiresVerification: true, email: accountEmail };
        }
      }

      if (options?.executiveOnly) {
        if (profile.role === 'member') {
          await signOut(auth);
          setUser(null);
          throw new Error(
            `Google account (${profile.email || accountEmail}) does not have an assigned Executive or Officer role. Ask the Super Admin to assign your role in Settings.`
          );
        }
        if (options.expectedRole && profile.role !== options.expectedRole) {
          await signOut(auth);
          setUser(null);
          throw new Error(
            `Google account (${profile.email || accountEmail}) is assigned as "${ROLE_LABELS[profile.role]}", not "${ROLE_LABELS[options.expectedRole]}".`
          );
        }
      }

      setUser(profile);
      setLoading(false);
      return {
        requiresVerification: false,
        email: profile.email,
        role: profile.role,
        bootstrappedNow: profile.bootstrappedNow,
      };
    } catch (err: unknown) {
      if (auth.currentUser) {
        await signOut(auth).catch(() => {});
        setUser(null);
      }
      const code = getFirebaseErrorCode(err);
      if (code === 'auth/popup-closed-by-user' || code === 'CANCELLED') {
        throw new Error('Google sign-in was cancelled.');
      }
      if (code === 'auth/cancelled-popup-request') {
        throw new Error('Google sign-in was cancelled. Please try again.');
      }
      if (code === 'auth/popup-blocked') {
        throw new Error(
          'Pop-up was blocked by your browser. Please allow pop-ups for this site and try again.'
        );
      }
      if (code === 'auth/operation-not-allowed') {
        throw new Error(
          'Google Sign-In is not enabled yet in Firebase Console (Authentication -> Sign-in method -> Google).'
        );
      }
      if (code === 'auth/unauthorized-domain') {
        const host =
          typeof window !== 'undefined' && window.location?.hostname
            ? window.location.hostname
            : 'this domain';
        throw new Error(
          `Google Sign-In is blocked on "${host}" because it is not listed under Authorized Domains in Firebase Authentication settings. Add "${host}" in Firebase Console or sign in with Email/Password.`
        );
      }
      if (code === 'auth/account-exists-with-different-credential') {
        throw new Error('An account already exists with this email using a different sign-in method.');
      }
      throw err;
    } finally {
      authFlowInProgressRef.current = false;
    }
  };

  const resetPassword = async (emailOrId: string): Promise<void> => {
    const cleanInput = (emailOrId || '').trim();
    if (!cleanInput) {
      throw new Error('Please enter your Membership ID or email address first, then click Forgot password.');
    }
    const cleanEmail = await resolveEmailForLogin(cleanInput);
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error('Please enter a valid email address or Membership ID.');
    }
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
    } catch (err: unknown) {
      const code = getFirebaseErrorCode(err);
      if (code === 'auth/invalid-email') {
        throw new Error('Please enter a valid email address.');
      }
      if (code === 'auth/too-many-requests') {
        throw new Error('Too many password reset requests. Please try again shortly.');
      }
      throw err;
    }
  };

  const logout = async () => {
    if (auth.currentUser) {
      await signOut(auth);
    }
    setUser(null);
  };

  const canAccessSection = (section: AppSection) => {
    if (!user) return false;
    return ROLE_PERMISSIONS[user.role].includes(section);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isSandboxMode,
        signIn,
        signInWithExecutiveRole,
        signUp,
        signInWithGoogle,
        resetPassword,
        logout,
        canAccessSection,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

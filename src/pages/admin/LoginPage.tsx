import { FormEvent, useEffect, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  CalendarDays,
  Eye,
  EyeOff,
  HeartHandshake,
  IdCard,
  Lock,
  Mail,
  MailCheck,
  MapPin,
  Phone,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  fetchHalls,
  fetchUpcomingEvents,
  isSystemBootstrapped,
  registerSelfMember,
  resolveEmailForLogin,
} from '../../lib/dataService';
import { DEFAULT_HALLS, getHallNameByNumber, isFemaleHall } from '../../lib/seedData';
import { AcademicLevel, EventDoc, HallDoc } from '../../types/aposa';
import { TacLogo } from '../../components/TacLogo';
import { DailyDevotionCard } from '../../components/DailyDevotionCard';
import { ThemeToggle } from '../../components/ThemeToggle';

type AuthTabMode = 'signin' | 'signup';

export function LoginPage() {
  const {
    user,
    loading: authLoading,
    signIn,
    signUp,
    signInWithGoogle,
    resetPassword,
  } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const rawRedirect = searchParams.get('redirect') || '';
  const hasExplicitRedirect = rawRedirect.startsWith('/') && !rawRedirect.startsWith('//');

  const initialModeParam = searchParams.get('mode');
  const [mode, setMode] = useState<AuthTabMode>(
    initialModeParam === 'signup' ? 'signup' : 'signin'
  );

  // Sign In / Sign Up state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [bootstrapped, setBootstrapped] = useState<boolean>(true);
  const [verificationEmail, setVerificationEmail] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);

  // Member Registration fields (for Sign Up)
  const [halls, setHalls] = useState<HallDoc[]>(DEFAULT_HALLS);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [hallId, setHallId] = useState<number>(1);
  const [academicLevel, setAcademicLevel] = useState<AcademicLevel>(100);

  const [upcomingEvents, setUpcomingEvents] = useState<EventDoc[]>([]);

  useEffect(() => {
    const requested = searchParams.get('mode');
    if (requested === 'signup') {
      setMode('signup');
      setVerificationEmail(null);
      setError('');
    } else {
      setMode('signin');
      setVerificationEmail(null);
      setError('');
    }
  }, [searchParams]);

  useEffect(() => {
    fetchHalls()
      .then(setHalls)
      .catch(() => {});
    fetchUpcomingEvents()
      .then((list) => setUpcomingEvents(list.slice(0, 3)))
      .catch(() => {});
    isSystemBootstrapped()
      .then(setBootstrapped)
      .catch(() => {});
  }, []);

  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#061334] text-sm font-semibold text-blue-100">
        Loading APOCASA Portal...
      </div>
    );
  }

  if (user) {
    const destination = hasExplicitRedirect
      ? rawRedirect
      : user.role !== 'member'
      ? '/admin'
      : '/home';
    return <Navigate to={destination} replace />;
  }

  const resolveDestination = (role?: string) => {
    if (hasExplicitRedirect) return rawRedirect;
    if (role && role !== 'member') return '/admin';
    return '/home';
  };

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfoMessage('');
    setSubmitting(true);
    try {
      if (mode === 'signin') {
        const result = await signIn(email, password);
        if (result.requiresVerification) {
          setVerificationEmail(result.email);
          return;
        }
        navigate(resolveDestination(result.role), { replace: true });
      } else {
        const cleanName = fullName.trim();
        if (!cleanName || cleanName.length < 2) {
          throw new Error('Please enter your full name (at least 2 characters).');
        }
        const cleanPhone = phone.trim();
        if (!cleanPhone || cleanPhone.length < 10) {
          throw new Error('Please enter a valid phone number (at least 10 digits).');
        }
        const cleanEmail = email.trim();
        if (!cleanEmail) {
          throw new Error('Please enter your email address.');
        }
        if (!password || password.length < 6) {
          throw new Error('Password must be at least 6 characters.');
        }

        const selectedHall = halls.find((h) => h.hallNumber === hallId);
        const resolvedHallName = selectedHall?.name || getHallNameByNumber(hallId, halls);

        const result = await signUp(
          cleanEmail,
          password,
          async (uid, createdEmail) => {
            await registerSelfMember({
              uid,
              fullName: cleanName,
              phone: cleanPhone,
              email: createdEmail,
              academicLevel,
              hallId,
              hallName: resolvedHallName,
            });
          }
        );

        if (result.requiresVerification) {
          setVerificationEmail(result.email);
          return;
        }
        navigate(resolveDestination(result.role), { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReturnToLogin = () => {
    setVerificationEmail(null);
    setMode('signin');
    setError('');
    setInfoMessage('');
  };

  const handleForgotPassword = async () => {
    setError('');
    setInfoMessage('');
    if (!email.trim()) {
      setError('Please enter your Membership ID or registered email address first.');
      return;
    }
    setSendingReset(true);
    try {
      const targetEmail = await resolveEmailForLogin(email);
      await resetPassword(targetEmail);
      setInfoMessage(
        `Password reset email sent to ${targetEmail}. Open the link in your inbox (or spam folder) to set your password, then sign in.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send password reset email.');
    } finally {
      setSendingReset(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError('');
    setInfoMessage('');
    setGoogleSubmitting(true);
    try {
      const cleanPhone = phone.trim();

      const result = await signInWithGoogle({
        onBeforeResolveProfile: async (fbUser) => {
          // If the user already filled in a phone number on the form, save their member record immediately
          if (cleanPhone && cleanPhone.length >= 10) {
            const selectedHall = halls.find((h) => h.hallNumber === hallId);
            const resolvedHallName = selectedHall?.name || getHallNameByNumber(hallId, halls);
            const effectiveName =
              fullName.trim() || fbUser.displayName || 'Fellowship Member';
            await registerSelfMember({
              uid: fbUser.uid,
              fullName: effectiveName,
              phone: cleanPhone,
              email: fbUser.email || email.trim(),
              academicLevel,
              hallId,
              hallName: resolvedHallName,
            });
          }
        },
      });

      if (result.requiresVerification) {
        setVerificationEmail(result.email);
        return;
      }

      navigate(resolveDestination(result.role), { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setGoogleSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-[100dvh] flex-col overflow-x-clip bg-gradient-to-br from-[#06112e] via-[#0b1c48] to-[#1e3a8a] text-slate-900">
      {/* Subtle Architectural Lighting */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-40 -left-32 h-[420px] w-[420px] rounded-full bg-blue-500/15 blur-3xl" />
        <div className="absolute right-0 bottom-0 h-[460px] w-[460px] rounded-full bg-amber-400/12 blur-3xl" />
      </div>

      {/* Institutional Brand Header */}
      <header className="safe-top relative z-10 border-b border-white/10 bg-[#05102c]/80 pb-3 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <TacLogo compact />
            <div className="hidden border-l border-white/15 pl-3 sm:block">
              <div className="font-display text-xs font-bold tracking-wide text-white">
                APOCASA Campus Fellowship
              </div>
              <div className="text-[11px] text-blue-200/80">
                Administration &amp; Member Portal
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle variant="hero" />
            <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/25 bg-white/5 px-3 py-1.5 text-[11px] font-semibold text-blue-100">
              <Lock className="h-3.5 w-3.5 text-amber-300" />
              <span>Sign-In &amp; Self-Register</span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Split Workspace */}
      <main className="safe-bottom relative z-10 flex flex-1 items-start justify-center px-3 pt-4 pb-8 sm:px-6 sm:py-8 lg:py-10">
        <div className="mx-auto grid w-full max-w-6xl grid-cols-1 items-start gap-6 sm:gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Left Column: Fellowship Overview, Daily Devotion & Motivation, & Upcoming Services */}
          <section className="order-2 min-w-0 w-full space-y-5 text-white lg:order-1 lg:col-span-7">
            <div className="space-y-3">
              <div className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-full border border-amber-300/30 bg-amber-400/10 px-3 py-1 text-[10px] font-bold tracking-wider text-amber-200 uppercase sm:px-3.5 sm:text-[11px]">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400" aria-hidden="true" />
                APOCASA CAMPUS FELLOWSHIP · 8 HALLS UNITED IN CHRIST
              </div>
              <h1 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-4xl lg:leading-[1.12]">
                Campus Fellowship, Hall Discipleship &amp; Service Administration.
              </h1>
              <p className="max-w-xl text-sm leading-relaxed text-blue-100/85 sm:text-[15px]">
                Unified executive oversight, first-timer integration across Halls 1–8, and real-time
                QR service check-in in one secure workspace.
              </p>
            </div>

            {/* Today's Word & Motivation (Auto-updated daily at midnight GMT) */}
            <DailyDevotionCard
              variant="login"
              shareUrl={
                typeof window !== 'undefined'
                  ? window.location.origin
                  : 'https://self-service-74ee0.web.app'
              }
            />

            {/* Upcoming Services Schedule Preview */}
            <div className="min-w-0 rounded-2xl border border-white/12 bg-slate-950/35 p-4 shadow-xl backdrop-blur-xl sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-blue-100 uppercase">
                  <CalendarDays className="h-4 w-4 shrink-0 text-amber-300" />
                  Upcoming Services &amp; Events
                </div>
                <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-[11px] font-medium text-blue-200/80">
                  Schedule Preview
                </span>
              </div>

              <div className="mt-3.5 flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-[11px] text-blue-100/85">
                <span>
                  <strong className="text-amber-300">Prayers:</strong> Mon, Tue &amp; Fri · 9:00 PM
                </span>
                <span className="text-white/25">•</span>
                <span>
                  <strong className="text-amber-300">Denominational Service:</strong> Every 2 Weeks (Sun) · 10:00 AM
                </span>
              </div>

              <div className="mt-3.5 space-y-2.5">
                {upcomingEvents.length === 0 ? (
                  <div className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-5 text-center text-xs text-blue-100/75">
                    No upcoming services scheduled at the moment.
                  </div>
                ) : (
                  upcomingEvents.map((evt) => {
                    const eventDate = new Date(evt.eventDate);
                    const monthShort = eventDate.toLocaleDateString(undefined, { month: 'short' });
                    const dayNum = eventDate.getDate();

                    return (
                      <div
                        key={evt.id}
                        className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-3 sm:flex-nowrap sm:px-3.5"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-lg border border-white/15 bg-white/10 text-center">
                            <span className="text-[10px] font-bold tracking-wide text-amber-300 uppercase">
                              {monthShort}
                            </span>
                            <span className="text-sm leading-none font-extrabold text-white">
                              {dayNum}
                            </span>
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm leading-snug font-semibold text-white">
                              {evt.title}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-blue-100/75">
                              <span>
                                {eventDate.toLocaleDateString(undefined, {
                                  weekday: 'short',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                              <span className="inline-flex min-w-0 items-center gap-1">
                                <MapPin className="h-3 w-3 shrink-0 text-blue-200/75" />
                                <span className="truncate">{evt.venue}</span>
                              </span>
                            </div>
                          </div>
                        </div>

                        {evt.status === 'active' ? (
                          <span className="shrink-0 rounded-lg border border-emerald-300/30 bg-emerald-400/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200">
                            Active Service
                          </span>
                        ) : (
                          <span className="shrink-0 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-blue-100">
                            Scheduled
                          </span>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Institutional Trust Indicators */}
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-blue-100/75">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-300" />
                Role-Based Officer Access
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Building2 className="h-4 w-4 text-amber-300" />
                8 Campus Halls Connected
              </span>
              <span className="inline-flex items-center gap-1.5">
                <HeartHandshake className="h-4 w-4 text-sky-300" />
                Integrated First-Timer Care
              </span>
            </div>
          </section>

          {/* Right Column: Elevated Sign In / Sign Up / Verification Card */}
          <section className="order-1 min-w-0 w-full lg:sticky lg:top-8 lg:order-2 lg:col-span-5">
            <div className="mx-auto w-full max-w-md min-w-0 rounded-3xl border border-slate-200/90 bg-white p-5 shadow-[0_24px_70px_-15px_rgba(2,8,28,0.65)] dark:border-slate-700/75 dark:bg-[#0d172e]/95 sm:p-8 lg:max-w-none">
              {verificationEmail ? (
                <div className="space-y-5 py-2 text-center">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-blue-100 bg-blue-50 text-blue-700">
                    <MailCheck className="h-7 w-7" />
                  </div>
                  <div className="space-y-2">
                    <h2 className="text-xl font-extrabold tracking-tight text-slate-900">
                      Email Verification Required
                    </h2>
                    <p className="text-sm leading-relaxed text-slate-600">
                      We have sent you a verification email to{' '}
                      <span className="font-semibold text-slate-900">{verificationEmail}</span>.
                      Please verify it and log in.
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-500">
                    Open the verification link in your inbox (or spam folder) to activate your account. Once verified, click below to sign in.
                  </div>
                  <button
                    type="button"
                    onClick={handleReturnToLogin}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1d4ed8] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#1e40af]"
                  >
                    <span>Proceed to Sign In</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <p className="text-[11px] text-slate-500">
                    Did not receive the link? Return to Sign In, enter your password, and click Sign In to resend the verification email.
                  </p>
                </div>
              ) : (
                <>
                  {hasExplicitRedirect && (
                    <div className="mb-4 flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-semibold text-blue-800">
                      <ShieldCheck className="h-4 w-4 shrink-0 text-blue-600" />
                      <span>
                        Sign in to continue to{' '}
                        {rawRedirect.startsWith('/check-in')
                          ? 'APOCASA QR Check-In'
                          : 'your requested page'}
                        .
                      </span>
                    </div>
                  )}

                  {!bootstrapped && (
                    <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900">
                      <strong>First-Time System Setup:</strong> No Super Admin exists yet. The first
                      verified email or Google account that signs in will initialize APOCASA and
                      receive Super Admin access.
                    </div>
                  )}

                  {/* Segmented Auth Tabs */}
                  <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/90">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('signin');
                        setPassword('');
                        setError('');
                        setInfoMessage('');
                      }}
                      className={`min-h-[40px] rounded-lg px-2 py-2 text-xs font-bold transition ${
                        mode === 'signin'
                          ? 'bg-white text-[#0b1c48] shadow-xs ring-1 ring-slate-200/80 dark:bg-slate-900 dark:text-amber-300 dark:ring-amber-400/25'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('signup');
                        setPassword('');
                        setError('');
                        setInfoMessage('');
                      }}
                      className={`min-h-[40px] rounded-lg px-2 py-2 text-xs font-bold transition ${
                        mode === 'signup'
                          ? 'bg-white text-[#0b1c48] shadow-xs ring-1 ring-slate-200/80 dark:bg-slate-900 dark:text-amber-300 dark:ring-amber-400/25'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      Sign Up
                    </button>
                  </div>

                  <form onSubmit={handleAuthSubmit} className="mt-5 min-w-0 space-y-4 sm:mt-6">
                <div>
                  <h2 className="font-display text-xl font-extrabold tracking-tight text-[#0b1c48]">
                    {mode === 'signin'
                      ? 'Sign In to APOCASA Portal'
                      : 'Join APOCASA Campus Fellowship'}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    {mode === 'signin'
                      ? 'Enter your credentials to access the fellowship portal.'
                      : 'Create your member account to connect with your campus hall and executives.'}
                  </p>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 space-y-2"
                  >
                    <div>{error}</div>
                    {mode === 'signup' && (error.toLowerCase().includes('already exists') || error.toLowerCase().includes('already in use')) && (
                      <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-rose-200/70 font-semibold">
                        <button
                          type="button"
                          onClick={() => {
                            setMode('signin');
                            setError('');
                          }}
                          className="text-blue-700 hover:text-blue-900 underline"
                        >
                          Switch to Sign In →
                        </button>
                        <span className="text-slate-400">·</span>
                        <button
                          type="button"
                          onClick={handleForgotPassword}
                          className="text-blue-700 hover:text-blue-900 underline"
                        >
                          Send Password Reset
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {infoMessage && (
                  <div
                    role="status"
                    className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800"
                  >
                    {infoMessage}
                  </div>
                )}

                {/* If mode === 'signup', collect Full Name, Phone, Hall, Academic Level */}
                {mode === 'signup' && (
                  <>
                    <div>
                      <label
                        htmlFor="signup-name"
                        className="mb-1.5 block text-xs font-semibold text-slate-700"
                      >
                        Full Name *
                      </label>
                      <div className="relative">
                        <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          id="signup-name"
                          type="text"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="e.g. Emmanuel Adjei"
                          className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="signup-phone"
                        className="mb-1.5 block text-xs font-semibold text-slate-700"
                      >
                        Phone Number *
                      </label>
                      <div className="relative">
                        <Phone className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          id="signup-phone"
                          type="tel"
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="e.g. 024 123 4567"
                          className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="signup-hall"
                          className="mb-1.5 block text-xs font-semibold text-slate-700"
                        >
                          Campus Hall *
                        </label>
                        <select
                          id="signup-hall"
                          value={hallId}
                          onChange={(e) => setHallId(Number(e.target.value))}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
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
                        <label
                          htmlFor="signup-level"
                          className="mb-1.5 block text-xs font-semibold text-slate-700"
                        >
                          Academic Level *
                        </label>
                        <select
                          id="signup-level"
                          value={academicLevel}
                          onChange={(e) =>
                            setAcademicLevel(Number(e.target.value) as AcademicLevel)
                          }
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                        >
                          <option value={100}>Level 100</option>
                          <option value={200}>Level 200</option>
                          <option value={300}>Level 300</option>
                          <option value={400}>Level 400</option>
                        </select>
                      </div>
                    </div>
                  </>
                )}

                <div>
                  <label
                    htmlFor="auth-email"
                    className="mb-1.5 block text-xs font-semibold text-slate-700"
                  >
                    {mode === 'signup' ? 'Email Address *' : 'Membership ID, Phone, or Email Address *'}
                  </label>
                  <div className="relative">
                    {mode === 'signin' && !email.includes('@') && email.trim() ? (
                      <IdCard className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-blue-600" />
                    ) : (
                      <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    )}
                    <input
                      id="auth-email"
                      type={mode === 'signup' ? 'email' : 'text'}
                      required
                      autoComplete={mode === 'signup' ? 'email' : 'username'}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={
                        mode === 'signup'
                          ? 'you@campus.edu'
                          : 'e.g. EJFWESCO000526, 024 123 4567, or you@campus.edu'
                      }
                      className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                    />
                  </div>
                  {mode === 'signin' && (
                    <p className="mt-1 text-[11px] text-slate-500">
                      Sign in using your official Fellowship ID, registered phone number, or email address.
                    </p>
                  )}
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor="auth-password"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Password *
                    </label>
                    {mode !== 'signup' && (
                      <button
                        type="button"
                        onClick={handleForgotPassword}
                        disabled={sendingReset || submitting || googleSubmitting}
                        className="text-[11px] font-semibold text-blue-700 transition hover:text-blue-800 hover:underline disabled:opacity-50"
                      >
                        {sendingReset ? 'Sending link...' : 'Forgot password?'}
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password (min 6 characters)"
                      className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-10 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute top-1/2 right-3 -translate-y-1/2 rounded-md p-1 text-slate-400 transition hover:text-slate-700"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting || googleSubmitting}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#0b1c48] via-[#1e3a8a] to-[#2563eb] px-4 py-3 text-center text-sm leading-snug font-bold text-white shadow-sm transition hover:brightness-110 active:scale-[0.99] disabled:opacity-60 sm:px-5"
                >
                  <span className="min-w-0">
                    {submitting
                      ? mode === 'signin'
                        ? 'Signing In...'
                        : 'Creating Member Account...'
                      : mode === 'signin'
                      ? 'Sign In'
                      : 'Create Member Account'}
                  </span>
                  {!submitting && <ArrowRight className="h-4 w-4 shrink-0" />}
                </button>

                <>
                  <div className="relative flex items-center py-1">
                    <div className="grow border-t border-slate-200" />
                    <span className="mx-3 shrink-0 text-[11px] font-medium tracking-wide text-slate-400 uppercase">
                      or continue with
                    </span>
                    <div className="grow border-t border-slate-200" />
                  </div>

                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={submitting || googleSubmitting}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 shadow-xs transition hover:border-slate-400 hover:bg-slate-50 active:scale-[0.99] disabled:opacity-60"
                  >
                    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                      />
                    </svg>
                    <span>
                      {googleSubmitting
                        ? 'Connecting to Google...'
                        : mode === 'signup'
                        ? 'Sign Up with Google'
                        : 'Sign In with Google'}
                    </span>
                  </button>
                </>

                <div className="border-t border-slate-100 pt-4 text-center text-xs text-slate-500">
                  {mode === 'signin' ? (
                    <>
                      Don&apos;t have an account?{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setMode('signup');
                          setPassword('');
                          setError('');
                        }}
                        className="font-semibold text-blue-700 hover:underline"
                      >
                        Create Account
                      </button>
                    </>
                  ) : (
                    <>
                      Already have an account?{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setMode('signin');
                          setPassword('');
                          setError('');
                        }}
                        className="font-semibold text-blue-700 hover:underline"
                      >
                        Sign in instead
                      </button>
                    </>
                  )}
                </div>
              </form>
                </>
              )}
            </div>
          </section>
        </div>
      </main>

      {/* Subtle Institutional Footer */}
      <footer className="relative z-10 border-t border-white/10 py-3.5 text-center text-[11px] text-blue-200/65">
        &copy; {new Date().getFullYear()} APOCASA · Campus Fellowship
      </footer>
    </div>
  );
}

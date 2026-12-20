import { FormEvent, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, UserPlus } from 'lucide-react';
import { fetchHalls, submitPublicSelfRegistration } from '../../lib/dataService';
import { DEFAULT_HALLS, getHallNameByNumber, isFemaleHall } from '../../lib/seedData';
import { AcademicLevel, HallDoc } from '../../types/aposa';

export function SelfRegisterPage() {
  const [searchParams] = useSearchParams();
  const redirectRaw = searchParams.get('redirect') || '';
  const redirectTarget =
    redirectRaw.startsWith('/') && !redirectRaw.startsWith('//') ? redirectRaw : '';

  const [halls, setHalls] = useState<HallDoc[]>(DEFAULT_HALLS);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [academicLevel, setAcademicLevel] = useState<AcademicLevel>(100);
  const [hallId, setHallId] = useState<number>(1);
  const [programOfStudy, setProgramOfStudy] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | ''>('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [doneHall, setDoneHall] = useState<string | null>(null);

  useEffect(() => {
    fetchHalls()
      .then(setHalls)
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const selectedHall = halls.find((h) => h.hallNumber === hallId);
      const res = await submitPublicSelfRegistration({
        fullName,
        phone,
        email,
        academicLevel,
        hallId,
        hallName: selectedHall?.name || getHallNameByNumber(hallId, halls),
        programOfStudy,
        gender,
        dateOfBirth,
      });
      setDoneHall(res.hallName);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-2xl">
      {doneHall ? (
        <div className="rounded-2xl border border-emerald-200 bg-white p-8 text-center shadow-xs">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <CheckCircle2 className="h-9 w-9" />
          </div>
          <h1 className="mt-5 text-2xl font-extrabold text-slate-900">
            Registration Complete!
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Your profile has been added to the APOCASA Fellowship directory under{' '}
            <span className="font-semibold text-slate-900">{doneHall}</span>. You can now use
            your phone number or email for instant QR code service check-in!
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {redirectTarget && (
              <Link
                to={redirectTarget}
                className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-emerald-500"
              >
                Continue to QR Check-In
              </Link>
            )}
            <button
              type="button"
              onClick={() => {
                setDoneHall(null);
                setFullName('');
                setPhone('');
                setEmail('');
                setProgramOfStudy('');
                setGender('');
                setDateOfBirth('');
                setError('');
              }}
              className="rounded-xl bg-[#2563eb] px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Register Another Member
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <UserPlus className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
                Member Self-Registration
              </h1>
              <p className="text-xs text-slate-500 sm:text-sm">
                Register once for seamless QR attendance &amp; hall updates.
              </p>
            </div>
          </div>

            {error && (
              <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Emmanuel Ofori"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Phone Number *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="0244123456"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="emmanuel@campus.edu"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Hall Residence *
                  </label>
                  <select
                    value={hallId}
                    onChange={(e) => setHallId(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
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
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Academic Level *
                  </label>
                  <select
                    value={academicLevel}
                    onChange={(e) => setAcademicLevel(Number(e.target.value) as AcademicLevel)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
                  >
                    <option value={100}>Level 100</option>
                    <option value={200}>Level 200</option>
                    <option value={300}>Level 300</option>
                    <option value={400}>Level 400</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Gender
                  </label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value as 'male' | 'female' | '')}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
                  >
                    <option value="">Select...</option>
                    <option value="male">Brother</option>
                    <option value="female">Sister</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Date of Birth
                  </label>
                  <input
                    type="date"
                    value={dateOfBirth}
                    onChange={(e) => setDateOfBirth(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Program of Study
                </label>
                <input
                  type="text"
                  value={programOfStudy}
                  onChange={(e) => setProgramOfStudy(e.target.value)}
                  placeholder="e.g. BSc Information Technology"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-[#2563eb] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
              >
                {submitting ? 'Registering...' : 'Complete Member Registration'}
              </button>
            </form>
          </div>
        )}
    </div>
  );
}


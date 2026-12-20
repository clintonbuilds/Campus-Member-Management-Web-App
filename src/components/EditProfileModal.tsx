import { FormEvent, useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Mail,
  Phone,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  fetchHalls,
  fetchMemberProfileForUser,
  normalizeMembershipId,
  updateIndividualProfile,
} from '../lib/dataService';
import { DEFAULT_HALLS, getHallNameByNumber, isFemaleHall } from '../lib/seedData';
import { AcademicLevel, HallDoc, MemberDoc } from '../types/aposa';

interface EditProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  onProfileUpdated?: (updatedMember: MemberDoc) => void;
}

export function EditProfileModal({
  isOpen,
  onClose,
  onProfileUpdated,
}: EditProfileModalProps) {
  const { user } = useAuth();
  const [halls, setHalls] = useState<HallDoc[]>(DEFAULT_HALLS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [copiedId, setCopiedId] = useState(false);
  const copiedTimerRef = useRef<number | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) window.clearTimeout(copiedTimerRef.current);
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  // Form Fields
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [hallId, setHallId] = useState<number>(1);
  const [academicLevel, setAcademicLevel] = useState<AcademicLevel>(100);
  const [programOfStudy, setProgramOfStudy] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | ''>('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [membershipId, setMembershipId] = useState('');

  useEffect(() => {
    if (!isOpen || !user) return;

    setError('');
    setSuccess('');
    setLoading(true);

    fetchHalls()
      .then(setHalls)
      .catch(() => {});

    fetchMemberProfileForUser(user.uid, user.email)
      .then((member) => {
        if (member) {
          setFullName(member.fullName || user.fullName || '');
          setPhone(member.phone || '');
          setHallId(member.hallId || user.hallId || 1);
          setAcademicLevel(member.academicLevel || 100);
          setProgramOfStudy(member.programOfStudy || '');
          setGender(member.gender || '');
          setDateOfBirth(member.dateOfBirth || '');
          setMembershipId(member.membershipId || user.membershipId || '');
        } else {
          setFullName(user.fullName || '');
          setHallId(user.hallId || 1);
          setMembershipId(user.membershipId || '');
        }
      })
      .catch(() => {
        setFullName(user.fullName || '');
        setHallId(user.hallId || 1);
        setMembershipId(user.membershipId || '');
      })
      .finally(() => setLoading(false));
  }, [isOpen, user]);

  if (!isOpen || !user) return null;

  const handleCopyId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(true);
      if (copiedTimerRef.current) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => setCopiedId(false), 2000);
    } catch {
      // Ignore clipboard write error
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const cleanName = fullName.trim();
    if (!cleanName || cleanName.length < 2) {
      setError('Please enter your full name (at least 2 characters).');
      return;
    }
    const cleanPhone = phone.trim();
    if (!cleanPhone || cleanPhone.length < 10) {
      setError('Please enter a valid phone number (at least 10 digits).');
      return;
    }

    setSaving(true);
    try {
      const selectedHall = halls.find((h) => h.hallNumber === hallId);
      const resHallName = selectedHall?.name || getHallNameByNumber(hallId, halls);

      const updated = await updateIndividualProfile({
        uid: user.uid,
        fullName: cleanName,
        phone: cleanPhone,
        hallId,
        hallName: resHallName,
        academicLevel,
        roomNumber: '',
        programOfStudy: programOfStudy.trim(),
        gender,
        dateOfBirth: dateOfBirth.trim(),
      });

      setSuccess('Profile updated successfully!');
      if (onProfileUpdated) {
        onProfileUpdated(updated);
      }
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = window.setTimeout(() => {
        onClose();
      }, 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto overscroll-contain bg-slate-950/65 p-3 backdrop-blur-xs sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div className="animate-modal-in my-auto max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto overscroll-contain rounded-2xl bg-white p-5 shadow-2xl border border-slate-200 sm:p-6">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 border border-blue-200/80">
              <User className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900 sm:text-lg">
                Edit Member Profile
              </h2>
              <p className="text-xs text-slate-500">
                Update your contact, residential hall, and academic details.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Status Alerts */}
        {error && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
            {error}
          </div>
        )}
        {success && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>{success}</span>
          </div>
        )}

        {/* Loading Spinner */}
        {loading ? (
          <div className="py-12 text-center text-xs font-semibold text-slate-500">
            <div className="inline-block h-6 w-6 animate-spin rounded-full border-2 border-slate-300 border-t-blue-600 mb-2" />
            <p>Loading profile details...</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            {/* Identity Badge & Immutable Fields Banner */}
            <div className="rounded-xl border border-indigo-200 bg-gradient-to-r from-indigo-50/90 to-blue-50/70 p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-indigo-600 shrink-0" />
                  <span className="font-bold text-slate-800">Official Membership ID:</span>
                </div>
                {membershipId ? (
                  <button
                    type="button"
                    onClick={() => handleCopyId(normalizeMembershipId(membershipId))}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 font-mono text-xs font-bold text-indigo-700 shadow-2xs hover:bg-indigo-50 transition active:scale-95"
                    title="Copy Membership ID"
                  >
                    <span>{normalizeMembershipId(membershipId)}</span>
                    {copiedId ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3 text-indigo-400" />
                    )}
                  </button>
                ) : (
                  <span className="text-slate-500 italic">Assigned upon completion</span>
                )}
              </div>
              <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-600">
                <Mail className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                <span className="truncate">Email: {user.email || 'No email registered'}</span>
              </div>
            </div>

            {/* Full Name */}
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Full Name *
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Emmanuel Kofi Mensah"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                />
              </div>
            </div>

            {/* Phone Number */}
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Phone Number * (for WhatsApp and Fellowship announcements)
              </label>
              <div className="relative">
                <Phone className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="e.g. 024 123 4567"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                />
              </div>
            </div>

            {/* Hall and Level */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Campus Hall *
                </label>
                <div className="relative">
                  <select
                    value={hallId}
                    onChange={(e) => setHallId(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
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
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Academic Level *
                </label>
                <select
                  value={academicLevel}
                  onChange={(e) => setAcademicLevel(Number(e.target.value) as AcademicLevel)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                >
                  <option value={100}>Level 100</option>
                  <option value={200}>Level 200</option>
                  <option value={300}>Level 300</option>
                  <option value={400}>Level 400</option>
                </select>
              </div>
            </div>

            {/* Program of Study */}
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Program of Study (Optional)
              </label>
              <input
                type="text"
                value={programOfStudy}
                onChange={(e) => setProgramOfStudy(e.target.value)}
                placeholder="e.g. BSc Computer Science"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
              />
            </div>

            {/* Gender & Birthday */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Gender (Optional)
                </label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as 'male' | 'female' | '')}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                >
                  <option value="">Prefer not to say</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Birthday (Optional, for celebrations)
                </label>
                <input
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 focus:outline-none"
                />
              </div>
            </div>

            {/* Form Actions */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 transition active:scale-95"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2 text-xs font-bold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50 transition active:scale-95"
              >
                {saving ? (
                  <>
                    <span className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    <span>Saving Changes...</span>
                  </>
                ) : (
                  <span>Save Changes</span>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Cake,
  Eye,
  EyeOff,
  HeartHandshake,
  KeyRound,
  MessageSquare,
  Search,
  Send,
  Settings,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  clearLocalArkeselApiKey,
  fetchCloudArkeselBalance,
  fetchEventAttendance,
  fetchEvents,
  fetchHalls,
  fetchMembers,
  fetchSmsCampaignsAndLogs,
  fetchSmsConfig,
  getLocalArkeselApiKey,
  saveLocalArkeselApiKey,
  saveSmsConfiguration,
  sendArkeselTestSms,
  sendBirthdayWishesSms,
  sendTargetedBulkSms,
} from '../../lib/dataService';
import { DEFAULT_HALLS, isFemaleHall } from '../../lib/seedData';
import {
  EventDoc,
  HallDoc,
  MemberDoc,
  SmsCampaignDoc,
  SmsConfigDoc,
  SmsLogDoc,
} from '../../types/aposa';
import { ToastBanner } from '../../components/ToastBanner';
import { StatCard } from '../../components/StatCard';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';

type BirthdayFilterMode = 'today' | 'month' | 'all';

const DEFAULT_BIRTHDAY_TEMPLATE =
  'Happy Birthday {{firstName}}! APOCASA Campus Fellowship celebrates God’s grace over your life today.';

const BIRTHDAY_PRESETS: Array<{ label: string; text: string }> = [
  {
    label: 'APOCASA Blessing',
    text: DEFAULT_BIRTHDAY_TEMPLATE,
  },
  {
    label: 'Prayer & Favor',
    text: 'Happy Birthday {{firstName}}! May the Lord crown your new year with wisdom, peace, and abundant grace across {{hallName}} and your studies. God bless you!',
  },
  {
    label: 'Short & Warm',
    text: 'Happy Birthday {{fullName}}! APOCASA loves and celebrates you today. Have a joyful and blessed year ahead!',
  },
];

function getMemberBirthMonthDay(m: MemberDoc): { month: number; day: number } | null {
  if (m.birthMonth && m.birthDay) {
    return { month: m.birthMonth, day: m.birthDay };
  }
  if (m.dateOfBirth && /^\d{4}-\d{2}-\d{2}$/.test(m.dateOfBirth)) {
    const [, mm, dd] = m.dateOfBirth.split('-').map(Number);
    if (mm && dd) return { month: mm, day: dd };
  }
  return null;
}

function formatBirthLabel(month: number, day: number): string {
  return new Date(2024, month - 1, day).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export function BulkSmsPage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const [halls, setHalls] = useState<HallDoc[]>(DEFAULT_HALLS);
  const [members, setMembers] = useState<MemberDoc[]>([]);
  const [events, setEvents] = useState<EventDoc[]>([]);
  const [smsConfig, setSmsConfig] = useState<SmsConfigDoc | null>(null);
  const [campaigns, setCampaigns] = useState<SmsCampaignDoc[]>([]);
  const [logs, setLogs] = useState<SmsLogDoc[]>([]);

  const requestedMode = searchParams.get('mode');
  const requestedEventId = searchParams.get('eventId') || '';

  const [title, setTitle] = useState(() =>
    requestedMode === 'absentees' ? 'Care Follow-Up (Missed Meeting)' : 'Fellowship Reminder'
  );
  const [targetMode, setTargetMode] = useState<'all' | 'by_hall' | 'absentees'>(() =>
    requestedMode === 'absentees' ? 'absentees' : 'by_hall'
  );
  const [selectedHalls, setSelectedHalls] = useState<number[]>(() =>
    requestedMode === 'absentees' ? [] : [1]
  );
  const [selectedEventId, setSelectedEventId] = useState(requestedEventId);
  const [presentIds, setPresentIds] = useState<Set<string>>(new Set());
  const [messageBody, setMessageBody] = useState(() =>
    requestedMode === 'absentees'
      ? 'Hello {{firstName}}, we missed you at APOCASA in our last meeting! Praying you are doing great in {{hallName}}. Hope to see you at our next service!'
      : 'Hello {{firstName}}, APOCASA misses you! Join us at our next service and cell fellowship in {{hallName}}.'
  );
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  // Birthday Wishes Composer state
  const [birthdayFilter, setBirthdayFilter] = useState<BirthdayFilterMode>('month');
  const [birthdaySearch, setBirthdaySearch] = useState('');
  const [selectedBirthdayIds, setSelectedBirthdayIds] = useState<string[]>([]);
  const [birthdayMessage, setBirthdayMessage] = useState(DEFAULT_BIRTHDAY_TEMPLATE);
  const [birthdaySending, setBirthdaySending] = useState(false);
  const [birthdayFeedback, setBirthdayFeedback] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);
  const birthdayInitRef = useRef(false);

  // Arkesel Gateway Setup state (secure cloud backend + optional native fallback)
  const [arkeselInput, setArkeselInput] = useState('');
  const [showArkeselInput, setShowArkeselInput] = useState(false);
  const [senderIdInput, setSenderIdInput] = useState('APOCASA');
  const [hasSavedArkeselKey, setHasSavedArkeselKey] = useState<boolean>(() =>
    Boolean(getLocalArkeselApiKey())
  );
  const [showArkeselSetup, setShowArkeselSetup] = useState<boolean>(
    () => !getLocalArkeselApiKey()
  );
  const [testPhone, setTestPhone] = useState('');
  const [savingArkesel, setSavingArkesel] = useState(false);
  const [testingArkesel, setTestingArkesel] = useState(false);
  const [cloudBalance, setCloudBalance] = useState<number | null>(null);
  const [loadingBalance, setLoadingBalance] = useState(false);
  const [loadingPage, setLoadingPage] = useState(true);
  const [arkeselFeedback, setArkeselFeedback] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  const refreshBalance = async () => {
    setLoadingBalance(true);
    try {
      const res = await fetchCloudArkeselBalance();
      setCloudBalance(res.balance);
    } catch {
      // Ignored if key not configured yet
    } finally {
      setLoadingBalance(false);
    }
  };

  const now = new Date();
  const todayMonth = now.getMonth() + 1;
  const todayDay = now.getDate();
  const currentMonthName = now.toLocaleDateString(undefined, { month: 'long' });
  const todayDateStr = now.toDateString();

  const loadAll = async () => {
    if (!user) return;
    try {
      const [hList, mList, eList, cfg, history] = await Promise.all([
        fetchHalls(),
        fetchMembers(user.role, user.hallId),
        fetchEvents(),
        fetchSmsConfig(),
        fetchSmsCampaignsAndLogs(),
      ]);
      setHalls(hList);
      setMembers(mList);
      setEvents(eList);
      setSmsConfig(cfg);
      if (cfg.senderId) {
        setSenderIdInput(cfg.senderId);
      }
      const hasKey = cfg.hasArkeselKey || Boolean(getLocalArkeselApiKey());
      setHasSavedArkeselKey(hasKey);
      if (hasKey) {
        refreshBalance();
      }
      setCampaigns(history.campaigns);
      setLogs(history.logs);
      if (requestedEventId && eList.some((ev) => ev.id === requestedEventId)) {
        setSelectedEventId(requestedEventId);
      } else if (eList[0] && !selectedEventId) {
        setSelectedEventId(eList[0].id);
      }

      if (!birthdayInitRef.current) {
        birthdayInitRef.current = true;
        if (cfg.birthdaySmsTemplate) {
          setBirthdayMessage(cfg.birthdaySmsTemplate);
        }
        const activeOnly = mList.filter((m) => m.status === 'active');
        const todayMatches = activeOnly.filter((m) => {
          const bd = getMemberBirthMonthDay(m);
          return bd?.month === todayMonth && bd?.day === todayDay;
        });
        const monthMatches = activeOnly.filter((m) => getMemberBirthMonthDay(m)?.month === todayMonth);

        if (todayMatches.length > 0) {
          setBirthdayFilter('today');
          setSelectedBirthdayIds(todayMatches.map((m) => m.id));
        } else if (monthMatches.length > 0) {
          setBirthdayFilter('month');
          setSelectedBirthdayIds(monthMatches.map((m) => m.id));
        } else {
          setBirthdayFilter('all');
          setSelectedBirthdayIds([]);
        }
      }
    } finally {
      setLoadingPage(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [user]);

  useEffect(() => {
    if (!user || !selectedEventId) return;
    fetchEventAttendance(selectedEventId, user.role, user.hallId).then((recs) => {
      setPresentIds(new Set(recs.map((r) => r.memberId)));
    });
  }, [selectedEventId, user]);

  const toggleHall = (hallNumber: number) => {
    setSelectedHalls((prev) =>
      prev.includes(hallNumber) ? prev.filter((h) => h !== hallNumber) : [...prev, hallNumber]
    );
  };

  const debouncedBirthdaySearch = useDebouncedValue(birthdaySearch, 180);

  // Birthday celebrants resolution
  const activeMembers = useMemo(
    () => members.filter((m) => m.status === 'active'),
    [members]
  );

  const { todayBirthdays, monthBirthdays, sortedAllForBirthdays } = useMemo(() => {
    const today: MemberDoc[] = [];
    const month: MemberDoc[] = [];

    for (const m of activeMembers) {
      const bd = getMemberBirthMonthDay(m);
      if (bd?.month === todayMonth) {
        month.push(m);
        if (bd.day === todayDay) today.push(m);
      }
    }

    month.sort((a, b) => {
      const bdA = getMemberBirthMonthDay(a);
      const bdB = getMemberBirthMonthDay(b);
      const isTodayA = bdA?.day === todayDay ? 0 : 1;
      const isTodayB = bdB?.day === todayDay ? 0 : 1;
      if (isTodayA !== isTodayB) return isTodayA - isTodayB;
      return (bdA?.day || 99) - (bdB?.day || 99);
    });

    const sortedAll = [...activeMembers].sort((a, b) => {
      const bdA = getMemberBirthMonthDay(a);
      const bdB = getMemberBirthMonthDay(b);
      const scoreA =
        bdA?.month === todayMonth && bdA?.day === todayDay
          ? 0
          : bdA?.month === todayMonth
          ? 1
          : bdA
          ? 2
          : 3;
      const scoreB =
        bdB?.month === todayMonth && bdB?.day === todayDay
          ? 0
          : bdB?.month === todayMonth
          ? 1
          : bdB
          ? 2
          : 3;
      if (scoreA !== scoreB) return scoreA - scoreB;
      return a.fullName.localeCompare(b.fullName);
    });

    return { todayBirthdays: today, monthBirthdays: month, sortedAllForBirthdays: sortedAll };
  }, [activeMembers, todayMonth, todayDay]);

  const baseBirthdayList =
    birthdayFilter === 'today'
      ? todayBirthdays
      : birthdayFilter === 'month'
      ? monthBirthdays
      : sortedAllForBirthdays;

  const filteredBirthdayList = useMemo(() => {
    const q = debouncedBirthdaySearch.trim().toLowerCase();
    if (!q) return baseBirthdayList;
    return baseBirthdayList.filter(
      (m) =>
        m.fullName.toLowerCase().includes(q) ||
        m.hallName.toLowerCase().includes(q) ||
        m.phone.toLowerCase().includes(q)
    );
  }, [baseBirthdayList, debouncedBirthdaySearch]);

  const wishedTodayPhones = useMemo(
    () =>
      new Set(
        logs
          .filter(
            (l) =>
              (l.triggerType === 'birthday_wish' || l.triggerType === 'birthday_cron') &&
              new Date(l.createdAt).toDateString() === todayDateStr
          )
          .map((l) => l.recipientPhone)
      ),
    [logs, todayDateStr]
  );

  const selectedBirthdayMembers = useMemo(() => {
    const idSet = new Set(selectedBirthdayIds);
    return activeMembers.filter((m) => idSet.has(m.id));
  }, [activeMembers, selectedBirthdayIds]);
  const previewCelebrant = selectedBirthdayMembers[0] || filteredBirthdayList[0] || null;
  const previewBirthdayMessage = previewCelebrant
    ? birthdayMessage
        .replace(/\{\{firstName\}\}/g, previewCelebrant.fullName.split(' ')[0] || previewCelebrant.fullName)
        .replace(/\{\{fullName\}\}/g, previewCelebrant.fullName)
        .replace(/\{\{hallName\}\}/g, previewCelebrant.hallName)
    : birthdayMessage;

  const toggleBirthdayMember = (memberId: string) => {
    setSelectedBirthdayIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]
    );
  };

  const handleSelectAllVisibleBirthdays = () => {
    const visibleIds = filteredBirthdayList.map((m) => m.id);
    setSelectedBirthdayIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
  };

  const handleSendBirthdayWishes = async (e: FormEvent) => {
    e.preventDefault();
    setBirthdaySending(true);
    setBirthdayFeedback(null);
    try {
      const res = await sendBirthdayWishesSms({
        memberIds: selectedBirthdayIds,
        messageBody: birthdayMessage,
      });
      setBirthdayFeedback({
        type:
          res.successCount === 0
            ? 'error'
            : res.failedCount > 0
            ? 'warning'
            : 'success',
        text:
          res.failedCount > 0
            ? `Arkesel sent Birthday Wishes: ${res.successCount}/${res.totalRecipients} delivered (${res.failedCount} failed). Check Recent SMS Campaigns & Logs below for details.`
            : `Arkesel delivered Birthday Wishes to all ${res.successCount} celebrant(s): ${res.recipients.join(', ')}.`,
      });
      await loadAll();
    } catch (err) {
      setBirthdayFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to send birthday wishes.',
      });
    } finally {
      setBirthdaySending(false);
    }
  };

  const handleSaveArkeselSetup = async (e: FormEvent) => {
    e.preventDefault();
    setSavingArkesel(true);
    setArkeselFeedback(null);
    try {
      const existingKey = getLocalArkeselApiKey();
      let effectiveSender = senderIdInput.trim().slice(0, 11) || 'APOCASA';
      let savedKey = existingKey;

      if (arkeselInput.trim()) {
        const parsed = saveLocalArkeselApiKey(arkeselInput);
        savedKey = parsed.apiKey;
        if (parsed.senderId && !senderIdInput.trim()) {
          effectiveSender = parsed.senderId;
          setSenderIdInput(parsed.senderId);
        } else if (parsed.senderId && senderIdInput.trim() === 'APOCASA') {
          effectiveSender = parsed.senderId;
          setSenderIdInput(parsed.senderId);
        }
        setHasSavedArkeselKey(true);
        setShowArkeselSetup(false);
        setArkeselInput('');
      } else if (!existingKey) {
        throw new Error(
          'Paste your Arkesel API key (or full Arkesel URL with api_key=...) first.'
        );
      }

      await saveSmsConfiguration({
        activeProvider: 'arkesel',
        senderId: effectiveSender,
        welcomeSmsEnabled: smsConfig?.welcomeSmsEnabled ?? true,
        welcomeSmsTemplate:
          smsConfig?.welcomeSmsTemplate ||
          'Welcome to APOCASA, {{firstName}}! We are blessed to have you worship with us.',
        birthdaySmsEnabled: smsConfig?.birthdaySmsEnabled ?? true,
        birthdaySmsTemplate: smsConfig?.birthdaySmsTemplate || DEFAULT_BIRTHDAY_TEMPLATE,
        arkeselApiKey: savedKey,
      });

      await loadAll();
      await refreshBalance();
      setArkeselFeedback({
        type: 'success',
        text: `Arkesel API key & Sender ID (${effectiveSender}) saved securely in the cloud backend! Any authorized admin worldwide can now send SMS from any browser or device without CORS restrictions.`,
      });
    } catch (err) {
      setArkeselFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save Arkesel configuration.',
      });
    } finally {
      setSavingArkesel(false);
    }
  };

  const handleClearArkeselKey = () => {
    clearLocalArkeselApiKey();
    setHasSavedArkeselKey(false);
    setArkeselInput('');
    setArkeselFeedback({
      type: 'warning',
      text: 'Removed the saved Arkesel API key from this device.',
    });
  };

  const handleTestArkeselSms = async () => {
    setTestingArkesel(true);
    setArkeselFeedback(null);
    try {
      const res = await sendArkeselTestSms({
        toPhone: testPhone,
        senderId: senderIdInput,
      });
      setArkeselFeedback({
        type: res.delivered ? 'success' : 'error',
        text: res.details,
      });
    } catch (err) {
      setArkeselFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Test SMS failed.',
      });
    } finally {
      setTestingArkesel(false);
    }
  };

  // Compute targeted recipient preview
  const targetedMembers = members.filter((m) => {
    if (m.status !== 'active') return false;
    if (targetMode === 'by_hall') {
      return selectedHalls.length > 0 && selectedHalls.includes(m.hallId);
    }
    if (targetMode === 'absentees') {
      if (selectedHalls.length > 0 && !selectedHalls.includes(m.hallId)) return false;
      return !presentIds.has(m.id);
    }
    return true;
  });

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    setSending(true);
    setFeedback(null);
    try {
      const res = await sendTargetedBulkSms({
        title,
        messageBody,
        targetMode,
        hallIds: targetMode === 'all' ? [] : selectedHalls,
        eventId: targetMode === 'absentees' ? selectedEventId : undefined,
      });
      setFeedback({
        type:
          res.successCount === 0
            ? 'error'
            : res.failedCount > 0
            ? 'warning'
            : 'success',
        text:
          res.failedCount > 0
            ? `Arkesel Broadcast finished: ${res.successCount}/${res.totalRecipients} delivered (${res.failedCount} failed). Check Recent SMS Campaigns & Logs below for details.`
            : `Arkesel delivered broadcast SMS to all ${res.successCount} recipient(s) using Sender ID ${smsConfig?.senderId || senderIdInput || 'APOCASA'}.`,
      });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to send SMS broadcast.',
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mx-auto w-full min-w-0 max-w-full space-y-5 sm:space-y-6">
      <ToastBanner
        notice={feedback || birthdayFeedback || arkeselFeedback}
        onDismiss={() => {
          setFeedback(null);
          setBirthdayFeedback(null);
          setArkeselFeedback(null);
        }}
        durationMs={4500}
      />

      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#0b1c48]">
            Bulk SMS &amp; Birthday Wishes
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Campus fellowship broadcast messaging and birthday greetings (Sender ID:{' '}
            <strong className="text-slate-700">{smsConfig?.senderId || 'APOCASA'}</strong>).
          </p>
        </div>
      </div>

      {/* SMS Executive KPI Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label="Arkesel SMS Balance"
          value={
            cloudBalance !== null
              ? `${cloudBalance.toLocaleString()} units`
              : hasSavedArkeselKey
              ? 'Check Balance'
              : 'Not Configured'
          }
          sublabel={hasSavedArkeselKey ? 'Click to refresh balance' : 'Configure Cloud Key below'}
          icon={<KeyRound className="h-5 w-5" />}
          accent={hasSavedArkeselKey ? 'emerald' : 'gold'}
          loading={loadingBalance}
          onClick={hasSavedArkeselKey ? refreshBalance : () => setShowArkeselSetup(true)}
        />
        <StatCard
          label="Targeted Recipients"
          value={targetedMembers.length}
          sublabel={
            targetMode === 'all'
              ? 'All active fellowship members'
              : targetMode === 'by_hall'
              ? `${selectedHalls.length} hall(s) selected`
              : 'Service absentees'
          }
          icon={<Users className="h-5 w-5" />}
          accent="blue"
          loading={loadingPage}
        />
        <StatCard
          label="Today's Birthdays"
          value={todayBirthdays.length}
          sublabel={`${monthBirthdays.length} celebrants in ${currentMonthName}`}
          icon={<Cake className="h-5 w-5" />}
          accent="gold"
          loading={loadingPage}
        />
        <StatCard
          label="Sent Campaigns"
          value={campaigns.length}
          sublabel={`Sender ID: ${smsConfig?.senderId || senderIdInput || 'APOCASA'}`}
          icon={<MessageSquare className="h-5 w-5" />}
          accent="navy"
          loading={loadingPage}
        />
      </div>

      <div
        className={`rounded-2xl border px-4 py-3 text-xs leading-relaxed ${
          hasSavedArkeselKey
            ? 'border-emerald-200 bg-emerald-50/75 text-emerald-950'
            : 'border-amber-200 bg-amber-50/80 text-amber-950'
        }`}
      >
        {hasSavedArkeselKey ? (
          <>
            <strong>Live Cloud Gateway Active:</strong> Personalized broadcasts and birthday wishes
            send directly through Arkesel using Sender ID{' '}
            <strong>{senderIdInput || 'APOCASA'}</strong> via your secure Cloud Backend (accessible from any web browser worldwide).
          </>
        ) : (
          <>
            <strong>Cloud Arkesel Setup:</strong> Configure your Arkesel API key below to enable
            bulk SMS broadcasts and automated birthday wishes worldwide.
          </>
        )}
      </div>

      {/* Arkesel SMS API Gateway Setup */}
      <section className="min-w-0 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs sm:p-6">
        <div
          className={`flex flex-wrap items-center justify-between gap-2 ${
            showArkeselSetup ? 'border-b border-slate-100 pb-3.5' : ''
          }`}
        >
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-amber-400">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Arkesel Cloud SMS Gateway</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {hasSavedArkeselKey
                  ? `Cloud API Key configured (${smsConfig?.arkeselKeyHint || '••••'}) • Sender ID: ${senderIdInput || 'APOCASA'} • Active worldwide across all browsers`
                  : 'Configure your Arkesel API key in the cloud backend once — available to all authorized admins worldwide.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasSavedArkeselKey && (
              <button
                type="button"
                onClick={refreshBalance}
                disabled={loadingBalance}
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-800 transition hover:bg-emerald-100 disabled:opacity-60"
                title="Click to refresh your Arkesel SMS balance"
              >
                <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                <span>
                  {loadingBalance
                    ? 'Checking Balance...'
                    : cloudBalance !== null
                    ? `Balance: ${cloudBalance.toLocaleString()} Units`
                    : 'Check Balance'}
                </span>
              </button>
            )}
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold ${
                hasSavedArkeselKey
                  ? 'bg-blue-100 text-blue-800'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              <Settings className="h-3.5 w-3.5" />
              {hasSavedArkeselKey ? 'Cloud Gateway Active' : 'Not Configured'}
            </span>
            <button
              type="button"
              onClick={() => setShowArkeselSetup((v) => !v)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 transition hover:bg-slate-100"
            >
              {showArkeselSetup ? 'Hide' : hasSavedArkeselKey ? 'Manage / Test Key' : 'Configure Cloud Key'}
            </button>
          </div>
        </div>

        {showArkeselSetup && (
          <>
            <form onSubmit={handleSaveArkeselSetup} className="mt-4 grid gap-3 sm:grid-cols-12">
          <div className="sm:col-span-6">
            <label
              htmlFor="arkesel-api-key"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Arkesel API Key or Full URL
            </label>
            <div className="relative">
              <input
                id="arkesel-api-key"
                type={showArkeselInput ? 'text' : 'password'}
                value={arkeselInput}
                onChange={(e) => setArkeselInput(e.target.value)}
                placeholder={
                  hasSavedArkeselKey
                    ? 'Cloud API key configured (paste new key to replace)'
                    : 'Paste Arkesel API key or full URL...'
                }
                className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-10 pl-3 text-xs focus:border-blue-600 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowArkeselInput((v) => !v)}
                aria-label={showArkeselInput ? 'Hide API key' : 'Show API key'}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
              >
                {showArkeselInput ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="sm:col-span-3">
            <label
              htmlFor="arkesel-sender-id"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              Sender ID (max 11 chars)
            </label>
            <input
              id="arkesel-sender-id"
              type="text"
              maxLength={11}
              required
              value={senderIdInput}
              onChange={(e) => setSenderIdInput(e.target.value)}
              placeholder="APOCASA"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="flex items-end gap-2 sm:col-span-3">
            <button
              type="submit"
              disabled={savingArkesel}
              className="inline-flex flex-1 items-center justify-center rounded-xl bg-slate-900 px-3 py-2 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-60"
            >
              {savingArkesel ? 'Saving...' : 'Save Key'}
            </button>
            {hasSavedArkeselKey && (
              <button
                type="button"
                onClick={handleClearArkeselKey}
                title="Clear saved Arkesel key from this device"
                className="inline-flex items-center justify-center rounded-xl border border-rose-200 bg-white px-2.5 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </form>

            {hasSavedArkeselKey && (
              <div className="mt-3 flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/80 p-3 sm:flex-row sm:items-center">
                <input
                  type="tel"
                  value={testPhone}
                  onChange={(e) => setTestPhone(e.target.value)}
                  placeholder="Test phone number (e.g. 0244123456)"
                  aria-label="Test phone number"
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs focus:border-blue-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleTestArkeselSms}
                  disabled={testingArkesel || !testPhone.trim()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  {testingArkesel ? 'Sending Test...' : 'Send 1 Test SMS'}
                </button>
              </div>
            )}

            <div className="mt-3 rounded-xl border border-blue-100 bg-blue-50/70 p-3 text-xs text-blue-900 leading-relaxed">
              💡 <strong>Cloud SMS Active</strong>: Arkesel dispatch is powered by your secure Railway Cloud backend. Any authorized admin worldwide can send test and bulk broadcasts directly from any web browser without device restrictions or CORS blocks.
            </div>
          </>
        )}
      </section>

      {/* Automation Status Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="min-w-0 w-full flex items-start gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
            <HeartHandshake className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Auto Welcome SMS (First-Timer Trigger)
              </h3>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                  smsConfig?.welcomeSmsEnabled
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                {smsConfig?.welcomeSmsEnabled ? 'Active' : 'Paused'}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Triggered automatically when a visitor submits the &ldquo;I&apos;m New&rdquo; welcome
              slip.
            </p>
          </div>
        </div>

        <div className="flex items-start gap-3.5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-700">
            <Cake className="h-5 w-5" />
          </div>
          <div className="flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-slate-900">
                  Daily Birthday Wishes
                </h3>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                    smsConfig?.birthdaySmsEnabled
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {smsConfig?.birthdaySmsEnabled ? '7:00 AM Daily' : 'Paused'}
                </span>
              </div>
              <a
                href="#birthday-wishes-section"
                className="text-xs font-bold text-sky-700 hover:underline"
              >
                Send Wishes ↓
              </a>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              {todayBirthdays.length > 0
                ? `${todayBirthdays.length} member(s) celebrating today • ${monthBirthdays.length} in ${currentMonthName}.`
                : `${monthBirthdays.length} member(s) celebrating in ${currentMonthName}. Select celebrants below to wish Happy Birthday.`}
            </p>
          </div>
        </div>
      </div>

      {/* Happy Birthday Wishes Composer */}
      <section
        id="birthday-wishes-section"
        className="min-w-0 rounded-2xl border border-sky-200/80 bg-white p-4 shadow-xs sm:p-6"
      >
        <div className="flex flex-col justify-between gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 text-white shadow-xs">
              <Cake className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Happy Birthday Wishes
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Select birthday celebrants and send personalized Happy Birthday SMS wishes across campus.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setBirthdayFilter('today')}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                birthdayFilter === 'today'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Today ({todayBirthdays.length})
            </button>
            <button
              type="button"
              onClick={() => setBirthdayFilter('month')}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                birthdayFilter === 'month'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {currentMonthName} ({monthBirthdays.length})
            </button>
            <button
              type="button"
              onClick={() => setBirthdayFilter('all')}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                birthdayFilter === 'all'
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              All Members ({activeMembers.length})
            </button>
          </div>
        </div>

        <form onSubmit={handleSendBirthdayWishes} className="mt-5 grid gap-6 lg:grid-cols-12">
          {/* Left: Celebrants Selector */}
          <div className="space-y-3 lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Select Celebrants ({selectedBirthdayIds.length} selected)
              </span>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={handleSelectAllVisibleBirthdays}
                  disabled={filteredBirthdayList.length === 0}
                  className="font-semibold text-sky-700 hover:underline disabled:opacity-40"
                >
                  Select All
                </button>
                <span className="text-slate-300">•</span>
                <button
                  type="button"
                  onClick={() => setSelectedBirthdayIds([])}
                  disabled={selectedBirthdayIds.length === 0}
                  className="font-semibold text-slate-500 hover:underline disabled:opacity-40"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={birthdaySearch}
                onChange={(e) => setBirthdaySearch(e.target.value)}
                placeholder="Search name, hall, or phone..."
                className="w-full rounded-xl border border-slate-300 bg-slate-50/70 py-2 pr-3 pl-8 text-xs focus:border-sky-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
              {filteredBirthdayList.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-xs text-slate-500">
                  {birthdayFilter === 'today'
                    ? `No members have a recorded birthday today. Switch to "${currentMonthName}" or "All Members" above to wish someone.`
                    : 'No matching members found.'}
                </div>
              ) : (
                filteredBirthdayList.map((m) => {
                  const bd = getMemberBirthMonthDay(m);
                  const isToday = bd?.month === todayMonth && bd?.day === todayDay;
                  const isChecked = selectedBirthdayIds.includes(m.id);
                  const alreadyWished = wishedTodayPhones.has(m.phone);

                  return (
                    <label
                      key={m.id}
                      className={`flex cursor-pointer items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-xs transition ${
                        isChecked
                          ? 'border-sky-500 bg-sky-50/70 ring-1 ring-sky-500/20'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleBirthdayMember(m.id)}
                          className="h-4 w-4 shrink-0 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate font-bold text-slate-900">{m.fullName}</span>
                            {isToday && (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                Today!
                              </span>
                            )}
                            {alreadyWished && (
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                Wished
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 truncate text-[11px] text-slate-500">
                            {m.hallName} • {m.phone}
                          </div>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700">
                        {bd ? formatBirthLabel(bd.month, bd.day) : 'No DOB'}
                      </span>
                    </label>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: Happy Birthday Greeting Message */}
          <div className="flex flex-col justify-between space-y-4 lg:col-span-7">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="birthday-sms-body"
                  className="text-xs font-semibold uppercase tracking-wide text-slate-600"
                >
                  Birthday Wish Message *
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {BIRTHDAY_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setBirthdayMessage(preset.text)}
                      className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-800 transition hover:bg-sky-100"
                    >
                      <Sparkles className="h-3 w-3" />
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <textarea
                id="birthday-sms-body"
                rows={4}
                required
                maxLength={640}
                value={birthdayMessage}
                onChange={(e) => setBirthdayMessage(e.target.value)}
                placeholder="Write your Happy Birthday greeting..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-sky-600 focus:ring-2 focus:ring-sky-600/15 focus:outline-none"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  Personalize with <code>{'{{firstName}}'}</code>, <code>{'{{fullName}}'}</code>,{' '}
                  <code>{'{{hallName}}'}</code>
                </span>
                <span className="font-medium">
                  {birthdayMessage.length <= 160 ? (
                    <span className="text-emerald-700 font-semibold">1 SMS part (1 credit)</span>
                  ) : (
                    <span className="text-amber-700 font-semibold">
                      {Math.ceil(birthdayMessage.length / 153)} SMS parts ({Math.ceil(birthdayMessage.length / 153)} credits)
                    </span>
                  )}{' '}
                  · {birthdayMessage.length} / 640 chars
                </span>
              </div>

              {previewCelebrant && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
                  <div className="font-bold text-slate-700">
                    Preview for {previewCelebrant.fullName}:
                  </div>
                  <p className="mt-1 leading-relaxed text-slate-600">{previewBirthdayMessage}</p>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={
                birthdaySending ||
                selectedBirthdayIds.length === 0 ||
                !birthdayMessage.trim()
              }
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sky-600 px-5 py-3 text-sm font-bold text-white shadow-xs transition hover:bg-sky-700 disabled:opacity-50"
            >
              <Cake className="h-4 w-4" />
              {birthdaySending
                ? 'Sending Birthday Wishes...'
                : `Send Happy Birthday SMS to ${selectedBirthdayIds.length} Celebrant(s)`}
            </button>
          </div>
        </form>
      </section>

      {/* Broadcast Composer */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <form
          onSubmit={handleSend}
          className="min-w-0 w-full space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6 lg:col-span-2"
        >
          <h2 className="font-display flex items-center gap-2 text-base font-bold text-[#0b1c48]">
            <MessageSquare className="h-4 w-4 text-amber-600" />
            Targeted Broadcast Composer
          </h2>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
              Campaign Label
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase text-slate-600">
              Recipient Targeting
            </label>
            <div className="grid gap-2 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => setTargetMode('all')}
                className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  targetMode === 'all'
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                All Active Members
              </button>
              <button
                type="button"
                onClick={() => setTargetMode('by_hall')}
                className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  targetMode === 'by_hall'
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                Filter by Hall
              </button>
              <button
                type="button"
                onClick={() => setTargetMode('absentees')}
                className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  targetMode === 'absentees'
                    ? 'border-amber-500 bg-amber-500 text-slate-950'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                Missed Recent Meeting
              </button>
            </div>
          </div>

          {targetMode !== 'all' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase text-slate-600">
                  Select Campus Halls {targetMode === 'absentees' ? '(Optional Filter)' : ''}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedHalls(
                      selectedHalls.length === halls.length ? [] : halls.map((h) => h.hallNumber)
                    )
                  }
                  className="text-xs font-semibold text-amber-700 hover:underline"
                >
                  {selectedHalls.length === halls.length ? 'Clear All' : 'Select All 8'}
                </button>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <div className="mb-1 text-[10px] font-bold tracking-wider text-rose-700 uppercase">
                    Female Halls
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {halls.filter(isFemaleHall).map((h) => {
                      const active = selectedHalls.includes(h.hallNumber);
                      return (
                        <button
                          key={h.hallNumber}
                          type="button"
                          onClick={() => toggleHall(h.hallNumber)}
                          className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                            active
                              ? 'bg-slate-900 text-amber-400'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          {h.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <div className="mb-1 text-[10px] font-bold tracking-wider text-blue-700 uppercase">
                    Male Halls
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {halls
                      .filter((h) => !isFemaleHall(h))
                      .map((h) => {
                        const active = selectedHalls.includes(h.hallNumber);
                        return (
                          <button
                            key={h.hallNumber}
                            type="button"
                            onClick={() => toggleHall(h.hallNumber)}
                            className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                              active
                                ? 'bg-slate-900 text-amber-400'
                                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                          >
                            {h.name}
                          </button>
                        );
                      })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {targetMode === 'absentees' && (
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                Reference Meeting (Absentees Who Did Not Check In)
              </label>
              <select
                value={selectedEventId}
                onChange={(e) => setSelectedEventId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {events.map((evt) => (
                  <option key={evt.id} value={evt.id}>
                    {evt.title} ({new Date(evt.eventDate).toLocaleDateString()})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold uppercase text-slate-600">
                Message Body *
              </label>
              <span className="text-xs text-slate-400">
                Tokens: <code>{'{{firstName}}'}</code>, <code>{'{{hallName}}'}</code>
              </span>
            </div>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {[
                {
                  label: 'We Missed You',
                  text: 'Hello {{firstName}}, we missed you at APOCASA in our last meeting! Praying you are doing great in {{hallName}}. Hope to see you at our next service!',
                },
                {
                  label: 'Prayer Night (9 PM)',
                  text: 'Shalom {{firstName}}! Reminder: APOCASA Fellowship Prayers tonight at 9:00 PM. Bring a roommate from {{hallName}}!',
                },
                {
                  label: 'Sunday Invite',
                  text: 'Happy Sunday {{firstName}}! APOCASA Denominational Service starts at 10:00 AM at Great Hall Auditorium. See you and our {{hallName}} family there!',
                },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setMessageBody(preset.text)}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 transition hover:bg-amber-100"
                >
                  <Sparkles className="h-3 w-3 text-amber-600" />
                  {preset.label}
                </button>
              ))}
            </div>
            <textarea
              rows={4}
              required
              maxLength={640}
              value={messageBody}
              onChange={(e) => setMessageBody(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
            />
            <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500">
              <span className="font-medium">
                {messageBody.length <= 160 ? (
                  <span className="text-emerald-700 font-semibold">1 SMS part (1 credit per member)</span>
                ) : (
                  <span className="text-amber-700 font-semibold">
                    {Math.ceil(messageBody.length / 153)} SMS parts ({Math.ceil(messageBody.length / 153)} credits per member)
                  </span>
                )}
              </span>
              <span>{messageBody.length} / 640 characters</span>
            </div>
          </div>

          <button
            type="submit"
            disabled={sending || targetedMembers.length === 0}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-3 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            {sending
              ? 'Sending Broadcast SMS...'
              : `Send SMS to ${targetedMembers.length} Recipient(s)`}
          </button>
        </form>

        {/* Recipient Preview */}
        <div className="w-full max-w-full min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <h3 className="flex min-w-0 items-center gap-1.5 text-sm font-bold text-slate-900">
              <Users className="h-4 w-4 shrink-0 text-slate-500" />
              <span className="break-words">Matched Recipients</span>
            </h3>
            <span className="shrink-0 rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-bold text-amber-400">
              {targetedMembers.length}
            </span>
          </div>

          <div className="mt-3 max-h-80 space-y-2 overflow-y-auto pr-1">
            {targetedMembers.map((m) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="break-words font-semibold text-slate-900">{m.fullName}</div>
                  <div className="break-words text-slate-500">{m.hallName}</div>
                </div>
                <span className="font-mono break-all text-slate-600">{m.phone}</span>
              </div>
            ))}
            {targetedMembers.length === 0 && (
              <div className="py-10 text-center text-xs text-slate-500">
                {targetMode === 'by_hall' && selectedHalls.length === 0
                  ? 'Select at least one hall on the left to match recipients.'
                  : 'No recipients match the selected hall or absentee filter.'}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recent Campaigns & Logs */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
        <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
          <h2 className="font-display text-base font-bold text-[#0b1c48]">
            Recent SMS Campaigns &amp; Logs
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200/80 bg-slate-50/90 text-[11px] font-bold tracking-wider uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3.5 sm:px-6">Date</th>
                <th className="px-4 py-3.5">Campaign / Trigger</th>
                <th className="px-4 py-3.5">Provider</th>
                <th className="px-4 py-3.5">Delivered</th>
                <th className="px-4 py-3.5 sm:px-6">Sample Recipient</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loadingPage && campaigns.length === 0 ? (
                [0, 1, 2, 3].map((rowIdx) => (
                  <tr key={rowIdx}>
                    <td className="px-4 py-3.5 sm:px-6"><div className="skeleton-shimmer h-4 w-28 rounded" /></td>
                    <td className="px-4 py-3.5"><div className="skeleton-shimmer h-4 w-36 rounded" /></td>
                    <td className="px-4 py-3.5"><div className="skeleton-shimmer h-5 w-16 rounded-full" /></td>
                    <td className="px-4 py-3.5"><div className="skeleton-shimmer h-4 w-16 rounded" /></td>
                    <td className="px-4 py-3.5 sm:px-6"><div className="skeleton-shimmer h-4 w-32 rounded" /></td>
                  </tr>
                ))
              ) : campaigns.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center">
                    <div className="mx-auto max-w-xs space-y-1">
                      <p className="font-display text-sm font-bold text-[#0b1c48]">
                        No SMS campaigns sent yet
                      </p>
                      <p className="text-xs text-slate-500">
                        Configure Arkesel Cloud Gateway and launch a targeted broadcast or birthday wish above.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                campaigns.slice(0, 8).map((c) => {
                  const sampleLog = logs.find((l) => l.campaignId === c.id);
                  const failedSample = logs.find(
                    (l) => l.campaignId === c.id && l.status === 'failed' && l.errorMessage
                  );
                  return (
                    <tr key={c.id} className="transition-colors hover:bg-slate-50/80">
                      <td className="px-4 py-3 text-xs font-medium text-slate-500 tabular-nums sm:px-6">
                        {new Date(c.createdAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{c.title}</div>
                        <div className="text-xs capitalize text-slate-500">
                          {c.triggerType.replace(/_/g, ' ')}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold uppercase text-slate-700">
                          {c.provider}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-semibold tabular-nums">
                        <span
                          className={
                            c.successCount === 0 && c.failedCount > 0
                              ? 'rounded-full bg-rose-50 px-2.5 py-0.5 text-rose-700 ring-1 ring-rose-200/80'
                              : c.failedCount > 0
                              ? 'rounded-full bg-amber-50 px-2.5 py-0.5 text-amber-800 ring-1 ring-amber-200/80'
                              : 'rounded-full bg-emerald-50 px-2.5 py-0.5 text-emerald-700 ring-1 ring-emerald-200/80'
                          }
                        >
                          {c.successCount} / {c.totalRecipients}
                        </span>
                        {c.failedCount > 0 && (
                          <div className="mt-1 font-sans text-[11px] font-medium text-rose-600">
                            {c.failedCount} failed
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 sm:px-6">
                        <div>
                          {sampleLog ? `${sampleLog.recipientName} (${sampleLog.recipientPhone})` : '—'}
                        </div>
                        {failedSample?.errorMessage && (
                          <div className="mt-0.5 text-[11px] text-rose-600">
                            {failedSample.errorMessage}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}


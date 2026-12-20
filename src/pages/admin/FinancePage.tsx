import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  Download,
  FileSpreadsheet,
  FileText,
  HeartHandshake,
  Minus,
  Plus,
  Scale,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  addFinanceTransaction,
  createPledge,
  deleteFinanceTransaction,
  fetchFinanceTransactions,
  fetchGeneralSettings,
  fetchPledges,
} from '../../lib/dataService';
import {
  exportFinanceToCsv,
  exportFinanceToExcel,
  exportFinanceToPdf,
  isExpenseTx,
} from '../../lib/exportFinance';
import { ToastBanner } from '../../components/ToastBanner';
import { WindowedListFooter } from '../../components/WindowedListFooter';
import { useWindowedItems } from '../../hooks/useWindowedItems';
import { useTheme } from '../../contexts/ThemeContext';
import { formatMoney } from '../../lib/firebase';
import {
  FinanceCategory,
  FinanceTransactionDoc,
  PaymentMethod,
  PledgeDoc,
  TransactionType,
} from '../../types/aposa';

function getLocalDateString(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const CATEGORY_COLORS: Record<string, string> = {
  // Income
  'General Offering': '#f59e0b',
  'Welfare Dues': '#10b981',
  Pledges: '#6366f1',
  'Special Donation': '#06b6d4',
  'Other Income': '#8b5cf6',
  // Expenses
  'Honorarium / Guest Speaker': '#ec4899',
  'Logistics & Transportation': '#f97316',
  'Refreshments & Food': '#ef4444',
  'Welfare Support / Benevolence': '#14b8a6',
  'Sound & Media Equipment': '#3b82f6',
  'Hall Rental & Venues': '#a855f7',
  'Stationery & Printing': '#64748b',
  'Other Expense': '#e11d48',
};

export function FinancePage() {
  const { user } = useAuth();
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';
  const chartGridColor = isDark ? '#1e293b' : '#e2e8f0';
  const chartAxisColor = isDark ? '#94a3b8' : '#64748b';
  const chartTooltipStyle = isDark
    ? {
        backgroundColor: '#0f172a',
        borderColor: '#334155',
        borderRadius: '0.75rem',
        color: '#f1f5f9',
        fontSize: '12px',
      }
    : {
        backgroundColor: '#ffffff',
        borderColor: '#e2e8f0',
        borderRadius: '0.75rem',
        fontSize: '12px',
      };
  const [tab, setTab] = useState<'ledger' | 'pledges'>('ledger');
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [chartCategoryTab, setChartCategoryTab] = useState<'income' | 'expense'>('income');
  const [transactions, setTransactions] = useState<FinanceTransactionDoc[]>([]);
  const [pledges, setPledges] = useState<PledgeDoc[]>([]);
  const [currency, setCurrency] = useState('GHS');
  const [currentSemester, setCurrentSemester] = useState('2026/2027 - Semester 1');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const feedbackTimerRef = useRef<number | null>(null);

  // Add Transaction modal
  const [showTxModal, setShowTxModal] = useState(false);
  const [txType, setTxType] = useState<TransactionType>('income');
  const [txCategory, setTxCategory] = useState<FinanceCategory>('General Offering');
  const [txAmount, setTxAmount] = useState('');
  const [txDate, setTxDate] = useState(getLocalDateString);
  const [txMethod, setTxMethod] = useState<PaymentMethod>('Cash');
  const [txMemberName, setTxMemberName] = useState('');
  const [txRef, setTxRef] = useState('');
  const [txPledgeId, setTxPledgeId] = useState('');
  const [txNotes, setTxNotes] = useState('');
  const [savingTx, setSavingTx] = useState(false);

  // Add Pledge modal
  const [showPledgeModal, setShowPledgeModal] = useState(false);
  const [pledgerName, setPledgerName] = useState('');
  const [pledgerPhone, setPledgerPhone] = useState('');
  const [pledgeAmount, setPledgeAmount] = useState('');
  const [pledgeDueDate, setPledgeDueDate] = useState('');
  const [pledgeNotes, setPledgeNotes] = useState('');
  const [savingPledge, setSavingPledge] = useState(false);

  const showNotice = (text: string, type: 'success' | 'error' = 'success') => {
    if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    setFeedback({ type, text });
    feedbackTimerRef.current = window.setTimeout(() => setFeedback(null), 4000);
  };

  const loadFinance = async () => {
    setLoading(true);
    try {
      const [txList, pledgeList, settings] = await Promise.all([
        fetchFinanceTransactions(),
        fetchPledges(),
        fetchGeneralSettings(),
      ]);
      setTransactions(txList);
      setPledges(pledgeList);
      setCurrency(settings.currency || 'GHS');
      setCurrentSemester(settings.currentSemester || '2026/2027 - Semester 1');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFinance();
    return () => {
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!showTxModal && !showPledgeModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowTxModal(false);
        setShowPledgeModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showTxModal, showPledgeModal]);

  const { incomeTx, expenseTx, totalIncome, totalExpenses, netBalance } = useMemo(() => {
    const inc: FinanceTransactionDoc[] = [];
    const exp: FinanceTransactionDoc[] = [];
    let incomeSum = 0;
    let expenseSum = 0;

    for (const t of transactions) {
      const amt = Number(t.amount || 0);
      if (isExpenseTx(t)) {
        exp.push(t);
        expenseSum += amt;
      } else {
        inc.push(t);
        incomeSum += amt;
      }
    }

    return {
      incomeTx: inc,
      expenseTx: exp,
      totalIncome: incomeSum,
      totalExpenses: expenseSum,
      netBalance: incomeSum - expenseSum,
    };
  }, [transactions]);

  const { totalPledged, outstandingPledges } = useMemo(() => {
    let pledged = 0;
    let paid = 0;
    for (const p of pledges) {
      pledged += Number(p.amountPledged || 0);
      paid += Number(p.amountPaid || 0);
    }
    return {
      totalPledged: pledged,
      outstandingPledges: Math.max(0, pledged - paid),
    };
  }, [pledges]);

  const filteredTx = useMemo(() => {
    return transactions.filter((tx) => {
      const isExp = isExpenseTx(tx);
      if (typeFilter === 'income' && isExp) return false;
      if (typeFilter === 'expense' && !isExp) return false;
      if (categoryFilter !== 'all' && tx.category !== categoryFilter) return false;
      return true;
    });
  }, [transactions, typeFilter, categoryFilter]);

  const incomeCategoryTotals = useMemo(() => {
    const sums = new Map<string, number>();
    for (const t of incomeTx) {
      sums.set(t.category, (sums.get(t.category) || 0) + Number(t.amount || 0));
    }
    return INCOME_CATEGORIES.map((cat) => ({
      category: cat,
      amount: sums.get(cat) || 0,
      fill: CATEGORY_COLORS[cat] || '#f59e0b',
    })).filter(
      (c) => c.amount > 0 || ['General Offering', 'Welfare Dues', 'Pledges'].includes(c.category)
    );
  }, [incomeTx]);

  const expenseCategoryTotals = useMemo(() => {
    const sums = new Map<string, number>();
    for (const t of expenseTx) {
      sums.set(t.category, (sums.get(t.category) || 0) + Number(t.amount || 0));
    }
    return EXPENSE_CATEGORIES.map((cat) => ({
      category: cat,
      amount: sums.get(cat) || 0,
      fill: CATEGORY_COLORS[cat] || '#ef4444',
    }));
  }, [expenseTx]);

  const activeCategoryChartData =
    chartCategoryTab === 'income' ? incomeCategoryTotals : expenseCategoryTotals;

  // Build dual-stream chronological trend data for Recharts (Income & Expense over time)
  const trendData = useMemo(() => {
    const trendMap = new Map<string, { income: number; expense: number }>();
    [...transactions]
      .sort(
        (a, b) =>
          new Date(a.transactionDate).getTime() - new Date(b.transactionDate).getTime()
      )
      .forEach((tx) => {
        const label = new Date(tx.transactionDate).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
        });
        const cur = trendMap.get(label) || { income: 0, expense: 0 };
        if (isExpenseTx(tx)) {
          cur.expense += Number(tx.amount || 0);
        } else {
          cur.income += Number(tx.amount || 0);
        }
        trendMap.set(label, cur);
      });

    return Array.from(trendMap.entries()).map(([date, val]) => ({
      date,
      income: val.income,
      expense: val.expense,
    }));
  }, [transactions]);

  const txWindow = useWindowedItems(filteredTx, {
    initialCount: 30,
    step: 30,
    resetKey: `${tab}|${typeFilter}|${categoryFilter}`,
  });

  if (!user) return null;

  const openNewTxModal = (defaultType: TransactionType = 'income') => {
    setTxType(defaultType);
    setTxCategory(defaultType === 'income' ? 'General Offering' : 'Honorarium / Guest Speaker');
    setTxAmount('');
    setTxDate(getLocalDateString());
    setTxMethod('Cash');
    setTxMemberName('');
    setTxRef('');
    setTxPledgeId('');
    setTxNotes('');
    setShowTxModal(true);
  };

  const handleSaveTx = async (e: FormEvent) => {
    e.preventDefault();
    const parsedAmount = Number(txAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      showNotice('Please enter a valid transaction amount greater than 0.', 'error');
      return;
    }

    setSavingTx(true);
    try {
      await addFinanceTransaction({
        type: txType,
        category: txCategory,
        amount: parsedAmount,
        currency,
        semester: currentSemester,
        transactionDate: txDate,
        paymentMethod: txMethod,
        referenceNumber: txRef,
        memberName: txMemberName,
        pledgeId: txType === 'income' && txCategory === 'Pledges' && txPledgeId ? txPledgeId : null,
        notes: txNotes,
        recordedByUid: user.uid,
        recordedByName: user.fullName,
      });
      setShowTxModal(false);
      setTxAmount('');
      setTxMemberName('');
      setTxRef('');
      setTxNotes('');
      setTxPledgeId('');
      await loadFinance();
      showNotice(
        txType === 'expense' ? 'Expense entry recorded in ledger.' : 'Income entry recorded in ledger.'
      );
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Unable to record finance entry.', 'error');
    } finally {
      setSavingTx(false);
    }
  };

  const handleSavePledge = async (e: FormEvent) => {
    e.preventDefault();
    if (!pledgerName.trim()) {
      showNotice('Please enter the name of the pledger or donor.', 'error');
      return;
    }
    const parsedPledge = Number(pledgeAmount);
    if (!Number.isFinite(parsedPledge) || parsedPledge <= 0) {
      showNotice('Please enter a valid pledge amount greater than 0.', 'error');
      return;
    }

    setSavingPledge(true);
    try {
      await createPledge({
        pledgerName: pledgerName.trim(),
        pledgerPhone: pledgerPhone.trim(),
        semester: currentSemester,
        amountPledged: parsedPledge,
        dueDate: pledgeDueDate,
        notes: pledgeNotes.trim(),
        createdByUid: user.uid,
      });
      setShowPledgeModal(false);
      setPledgerName('');
      setPledgerPhone('');
      setPledgeAmount('');
      setPledgeDueDate('');
      setPledgeNotes('');
      await loadFinance();
      showNotice('Pledge commitment created.');
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Unable to create pledge.', 'error');
    } finally {
      setSavingPledge(false);
    }
  };

  const handleDeleteTx = async (txId: string) => {
    try {
      await deleteFinanceTransaction(txId);
      await loadFinance();
      showNotice('Ledger entry deleted.');
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Unable to delete entry.', 'error');
    }
  };

  const openPledgePaymentModal = (pledge: PledgeDoc) => {
    setTxType('income');
    setTxCategory('Pledges');
    setTxMemberName(pledge.pledgerName);
    setTxPledgeId(pledge.id);
    setTxAmount(String(Math.max(0, pledge.amountPledged - pledge.amountPaid)));
    setTxNotes(`Payment toward pledge: ${pledge.notes || pledge.id}`);
    setShowTxModal(true);
  };

  const availableCategoriesForFilter =
    typeFilter === 'income'
      ? INCOME_CATEGORIES
      : typeFilter === 'expense'
      ? EXPENSE_CATEGORIES
      : [...INCOME_CATEGORIES, ...EXPENSE_CATEGORIES];

  return (
    <div className="mx-auto w-full min-w-0 max-w-full space-y-5 sm:space-y-6">
      <ToastBanner notice={feedback} onDismiss={() => setFeedback(null)} durationMs={4000} />

      <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-[#0b1c48]">
            Finance Ledger &amp; Analytics
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {currentSemester} • Income, Offerings, Expenditures, Disbursements &amp; Pledges.
          </p>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-end sm:flex-wrap">
          {/* Primary Green & Red Action Tabs */}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <button
              type="button"
              onClick={() => openNewTxModal('income')}
              className="inline-flex min-h-[44px] sm:min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 active:scale-[0.98]"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span>Record Income</span>
            </button>
            <button
              type="button"
              onClick={() => openNewTxModal('expense')}
              className="inline-flex min-h-[44px] sm:min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-rose-700 active:scale-[0.98]"
            >
              <Minus className="h-4 w-4 shrink-0" />
              <span>Record Expense</span>
            </button>
          </div>

          {/* Export Report Actions */}
          <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center">
            <button
              type="button"
              disabled={filteredTx.length === 0}
              onClick={() => void exportFinanceToPdf(filteredTx, currentSemester, currency)}
              className="inline-flex min-h-[42px] sm:min-h-[38px] items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-45 shadow-xs"
            >
              <FileText className="h-3.5 w-3.5 text-rose-600 shrink-0" />
              <span className="hidden sm:inline">Export </span>PDF
            </button>
            <button
              type="button"
              disabled={filteredTx.length === 0}
              onClick={() => void exportFinanceToExcel(filteredTx, currentSemester)}
              className="inline-flex min-h-[42px] sm:min-h-[38px] items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-45 shadow-xs"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              <span className="hidden sm:inline">Export </span>Excel
            </button>
            <button
              type="button"
              disabled={filteredTx.length === 0}
              onClick={() => exportFinanceToCsv(filteredTx, currentSemester)}
              className="inline-flex min-h-[42px] sm:min-h-[38px] items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-45 shadow-xs"
            >
              <Download className="h-3.5 w-3.5 text-sky-600 shrink-0" />
              <span className="hidden sm:inline">Export </span>CSV
            </button>
          </div>
        </div>
      </div>

      {/* Financial Health KPIs: Income, Expenses, Net Balance, Pledges */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        {/* Total Income */}
        <div className="w-full max-w-full min-w-0 rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-emerald-50/70 via-white to-emerald-50/30 p-4 shadow-xs dark:border-emerald-500/30 dark:from-emerald-950/45 dark:via-slate-900 dark:to-slate-900 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wide text-emerald-800">
            <span className="min-w-0 break-words">Total Income</span>
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
              <ArrowDownRight className="h-4 w-4" />
            </div>
          </div>
          {loading ? (
            <div className="skeleton-shimmer mt-2 h-8 w-28 rounded-lg" />
          ) : (
            <div className="font-display mt-2 break-words text-xl font-extrabold text-emerald-950 tabular-nums sm:text-2xl">
              {formatMoney(totalIncome, currency)}
            </div>
          )}
          <p className="mt-1 break-words text-xs text-emerald-700/80 tabular-nums">
            {incomeTx.length} collection entries
          </p>
        </div>

        {/* Total Expenses */}
        <div className="w-full max-w-full min-w-0 rounded-2xl border border-rose-200/80 bg-gradient-to-br from-rose-50/70 via-white to-rose-50/30 p-4 shadow-xs dark:border-rose-500/30 dark:from-rose-950/45 dark:via-slate-900 dark:to-slate-900 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wide text-rose-800">
            <span className="min-w-0 break-words">Total Expenses</span>
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-700">
              <ArrowUpRight className="h-4 w-4" />
            </div>
          </div>
          {loading ? (
            <div className="skeleton-shimmer mt-2 h-8 w-28 rounded-lg" />
          ) : (
            <div className="font-display mt-2 break-words text-xl font-extrabold text-rose-950 tabular-nums sm:text-2xl">
              {formatMoney(totalExpenses, currency)}
            </div>
          )}
          <p className="mt-1 break-words text-xs text-rose-700/80 tabular-nums">
            {expenseTx.length} disbursement entries
          </p>
        </div>

        {/* Net Balance (Surplus / Deficit) */}
        <div
          className={`w-full max-w-full min-w-0 rounded-2xl border p-4 sm:p-5 shadow-xs ${
            netBalance >= 0
              ? 'border-[#0b1c48] bg-gradient-to-br from-[#06112e] to-[#0b1c48] text-white'
              : 'border-rose-900 bg-rose-950 text-white'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wide text-blue-200">
            <span className="min-w-0 break-words">
              Net Balance ({netBalance >= 0 ? 'Surplus' : 'Deficit'})
            </span>
            <Scale className="h-4 w-4 shrink-0 text-amber-400" />
          </div>
          {loading ? (
            <div className="mt-2 h-8 w-28 animate-pulse rounded-lg bg-white/15" />
          ) : (
            <div
              className={`font-display mt-2 break-words text-xl font-extrabold tabular-nums sm:text-2xl ${
                netBalance >= 0 ? 'text-amber-400' : 'text-rose-300'
              }`}
            >
              {formatMoney(netBalance, currency)}
            </div>
          )}
          <p className="mt-1 break-words text-xs text-blue-200/75">
            Income minus Expenses
          </p>
        </div>

        {/* Outstanding Pledges */}
        <div className="w-full max-w-full min-w-0 rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <span className="min-w-0 break-words">Unfulfilled Pledges</span>
            <HeartHandshake className="h-4 w-4 shrink-0 text-blue-600" />
          </div>
          {loading ? (
            <div className="skeleton-shimmer mt-2 h-8 w-28 rounded-lg" />
          ) : (
            <div className="font-display mt-2 break-words text-xl font-extrabold text-[#0b1c48] tabular-nums sm:text-2xl">
              {formatMoney(outstandingPledges, currency)}
            </div>
          )}
          <p className="mt-1 break-words text-xs text-slate-500 tabular-nums">
            {pledges.length} total commitments ({formatMoney(totalPledged, currency)} target)
          </p>
        </div>
      </div>

      {/* Dual Charts: Timeline Trend & Category Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Chart 1: Income vs Expense Timeline */}
        <div className="min-w-0 w-full rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">
              Income vs Expenses Trend ({currency})
            </h2>
            <div className="flex items-center gap-3 text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5 text-emerald-700">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                Income
              </span>
              <span className="inline-flex items-center gap-1.5 text-rose-700">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
                Expenses
              </span>
            </div>
          </div>

          {trendData.length === 0 ? (
            <div className="mt-4 flex h-64 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 text-xs text-slate-500">
              {loading ? 'Loading chart data...' : 'No transactions recorded yet.'}
            </div>
          ) : (
            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <AreaChart data={trendData}>
                  <defs>
                    <linearGradient id="incomeGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="expenseGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#ef4444" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
                  <XAxis dataKey="date" tick={{ fontSize: 12, fill: chartAxisColor }} stroke={chartGridColor} />
                  <YAxis tick={{ fontSize: 12, fill: chartAxisColor }} stroke={chartGridColor} />
                  <Tooltip
                    contentStyle={chartTooltipStyle}
                    formatter={(val, name) => [
                      formatMoney(Number(val ?? 0), currency),
                      name === 'income' ? 'Income' : 'Expense',
                    ]}
                  />
                  <Area
                    type="monotone"
                    dataKey="income"
                    stroke="#059669"
                    strokeWidth={2}
                    fill="url(#incomeGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="expense"
                    stroke="#dc2626"
                    strokeWidth={2}
                    fill="url(#expenseGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Chart 2: Category Breakdown (Toggle Income vs Expense) */}
        <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">Category Breakdown</h2>
            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setChartCategoryTab('income')}
                className={`rounded-md px-2 py-1 transition ${
                  chartCategoryTab === 'income'
                    ? 'bg-white text-emerald-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Income
              </button>
              <button
                type="button"
                onClick={() => setChartCategoryTab('expense')}
                className={`rounded-md px-2 py-1 transition ${
                  chartCategoryTab === 'expense'
                    ? 'bg-white text-rose-800 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Expenses
              </button>
            </div>
          </div>

          {activeCategoryChartData.length === 0 ? (
            <div className="mt-4 flex h-64 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 text-xs text-slate-500">
              {loading
                ? 'Loading chart data...'
                : `No ${chartCategoryTab === 'income' ? 'income' : 'expense'} entries recorded.`}
            </div>
          ) : (
            <div className="mt-4 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart data={activeCategoryChartData} layout="vertical" margin={{ left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
                  <XAxis type="number" tick={{ fontSize: 11, fill: chartAxisColor }} stroke={chartGridColor} />
                  <YAxis dataKey="category" type="category" width={100} tick={{ fontSize: 10, fill: chartAxisColor }} stroke={chartGridColor} />
                  <Tooltip
                    contentStyle={chartTooltipStyle}
                    formatter={(val) => [formatMoney(Number(val ?? 0), currency), 'Total']}
                  />
                  <Bar dataKey="amount" radius={[0, 6, 6, 0]}>
                    {activeCategoryChartData.map((entry) => (
                      <Cell key={entry.category} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Tabs: Ledger vs Pledges */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('ledger')}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
              tab === 'ledger'
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            Ledger Entries ({filteredTx.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('pledges')}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
              tab === 'pledges'
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            Pledges Tracker ({pledges.length})
          </button>
        </div>

        {tab === 'ledger' ? (
          <div className="flex flex-wrap items-center gap-2">
            {/* Type Filter Pills */}
            <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setTypeFilter('all');
                  setCategoryFilter('all');
                }}
                className={`rounded-lg px-2.5 py-1 transition ${
                  typeFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All ({transactions.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setTypeFilter('income');
                  setCategoryFilter('all');
                }}
                className={`rounded-lg px-2.5 py-1 transition ${
                  typeFilter === 'income'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Income ({incomeTx.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setTypeFilter('expense');
                  setCategoryFilter('all');
                }}
                className={`rounded-lg px-2.5 py-1 transition ${
                  typeFilter === 'expense'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Expenses ({expenseTx.length})
              </button>
            </div>

            {/* Category Dropdown */}
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold"
            >
              <option value="all">All Categories</option>
              {availableCategoriesForFilter.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowPledgeModal(true)}
            className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5 text-amber-400" />
            New Pledge Commitment
          </button>
        )}
      </div>

      {tab === 'ledger' ? (
        <div className="space-y-3">
        <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200/80 bg-slate-50/90 text-[11px] font-bold tracking-wider uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3.5">Date</th>
                  <th className="px-4 py-3.5">Type</th>
                  <th className="px-4 py-3.5">Category</th>
                  <th className="px-4 py-3.5">Method &amp; Ref</th>
                  <th className="px-4 py-3.5">Donor / Payee / Notes</th>
                  <th className="px-4 py-3.5 text-right">Amount</th>
                  <th className="px-4 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && filteredTx.length === 0 ? (
                  [0, 1, 2, 3, 4].map((rowIdx) => (
                    <tr key={rowIdx}>
                      <td className="px-4 py-3.5"><div className="skeleton-shimmer h-4 w-20 rounded" /></td>
                      <td className="px-4 py-3.5"><div className="skeleton-shimmer h-5 w-16 rounded-full" /></td>
                      <td className="px-4 py-3.5"><div className="skeleton-shimmer h-5 w-24 rounded-lg" /></td>
                      <td className="px-4 py-3.5"><div className="skeleton-shimmer h-4 w-20 rounded" /></td>
                      <td className="px-4 py-3.5"><div className="skeleton-shimmer h-4 w-36 rounded" /></td>
                      <td className="px-4 py-3.5"><div className="skeleton-shimmer ml-auto h-4 w-20 rounded" /></td>
                      <td className="px-4 py-3.5"><div className="skeleton-shimmer ml-auto h-7 w-7 rounded-lg" /></td>
                    </tr>
                  ))
                ) : (
                  txWindow.visibleItems.map((tx) => {
                  const isExp = isExpenseTx(tx);
                  return (
                    <tr key={tx.id} className="cv-row transition-colors hover:bg-slate-50/80">
                      <td className="px-4 py-3 text-xs font-medium text-slate-600 tabular-nums">
                        {new Date(tx.transactionDate).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            isExp
                              ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-200/80'
                              : 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80'
                          }`}
                        >
                          {isExp ? '- Expense' : '+ Income'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-800">
                          {tx.category}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        <div>{tx.paymentMethod}</div>
                        {tx.referenceNumber && (
                          <div className="font-mono text-slate-400 tabular-nums">{tx.referenceNumber}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        <div className="font-semibold">
                          {tx.memberName || (isExp ? 'General Disbursement' : 'General Collection')}
                        </div>
                        {tx.notes && <div className="text-slate-500">{tx.notes}</div>}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono text-xs font-extrabold tabular-nums sm:text-sm ${
                          isExp ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {isExp ? '-' : '+'}
                        {formatMoney(tx.amount, tx.currency)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteTx(tx.id)}
                          className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                          title="Delete entry"
                          aria-label="Delete finance entry"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                }))}
                {!loading && filteredTx.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center">
                      <div className="mx-auto max-w-xs space-y-1.5">
                        <p className="font-display text-sm font-bold text-[#0b1c48]">
                          No ledger entries found
                        </p>
                        <p className="text-xs text-slate-500">
                          No transactions match your current filters, or nothing has been recorded yet.
                        </p>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        <WindowedListFooter
          sentinelRef={txWindow.sentinelRef}
          shownCount={txWindow.shownCount}
          totalCount={txWindow.totalCount}
          hasMore={txWindow.hasMore}
          onLoadMore={txWindow.loadMore}
          itemLabel="entries"
        />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {pledges.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500 md:col-span-2">
              No pledges recorded yet. Click &ldquo;New Pledge Commitment&rdquo; to track member
              pledges.
            </div>
          ) : (
            pledges.map((plg) => {
              const pct = Math.min(
                100,
                Math.round((plg.amountPaid / Math.max(1, plg.amountPledged)) * 100)
              );
              return (
                <div
                  key={plg.id}
                  className="w-full max-w-full min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="break-words text-base font-bold text-slate-900">{plg.pledgerName}</div>
                      <div className="break-words text-xs text-slate-500">
                        {plg.pledgerPhone || 'No phone'} • {plg.notes || plg.semester}
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold capitalize ${
                        plg.status === 'fulfilled'
                          ? 'bg-emerald-100 text-emerald-800'
                          : plg.status === 'partial'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {plg.status}
                    </span>
                  </div>

                  <div className="mt-4 flex justify-between text-xs font-semibold text-slate-700">
                    <span>Paid: {formatMoney(plg.amountPaid, currency)}</span>
                    <span>Target: {formatMoney(plg.amountPledged, currency)}</span>
                  </div>
                  <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-indigo-600 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  {plg.status !== 'fulfilled' && (
                    <button
                      type="button"
                      onClick={() => openPledgePaymentModal(plg)}
                      className="mt-4 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                    >
                      Record Pledge Payment
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Record Transaction Modal (Income vs Expense) */}
      {showTxModal && (
        <div
          className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto overscroll-contain bg-slate-950/65 p-3 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowTxModal(false);
          }}
        >
          <div className="animate-modal-in my-auto max-h-[calc(100dvh-1.5rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl bg-white p-4 shadow-xl sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-lg font-bold text-slate-900">
                {txType === 'expense' ? 'Record Fellowship Expense' : 'Record Fellowship Income'}
              </h3>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShowTxModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveTx} className="mt-4 space-y-3.5">
              {/* Type Switcher */}
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                  Transaction Type *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setTxType('income');
                      setTxCategory('General Offering');
                    }}
                    className={`rounded-xl border py-2 text-xs font-bold transition ${
                      txType === 'income'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-500/20'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    + Income / Collection
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTxType('expense');
                      setTxCategory('Honorarium / Guest Speaker');
                    }}
                    className={`rounded-xl border py-2 text-xs font-bold transition ${
                      txType === 'expense'
                        ? 'border-rose-600 bg-rose-50 text-rose-800 ring-2 ring-rose-500/20'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    - Expense / Disbursement
                  </button>
                </div>
              </div>

              {/* Dynamic Category Selector */}
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                  Category *
                </label>
                <select
                  value={txCategory}
                  onChange={(e) => setTxCategory(e.target.value as FinanceCategory)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {txType === 'income'
                    ? INCOME_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))
                    : EXPENSE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                </select>
              </div>

              {txType === 'income' && txCategory === 'Pledges' && pledges.length > 0 && (
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                    Link to Existing Pledge (Optional)
                  </label>
                  <select
                    value={txPledgeId}
                    onChange={(e) => setTxPledgeId(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Standalone Pledge Entry</option>
                    {pledges.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.pledgerName} ({formatMoney(p.amountPaid, currency)} /{' '}
                        {formatMoney(p.amountPledged, currency)})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                    Amount ({currency}) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={txAmount}
                    onChange={(e) => setTxAmount(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                    Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                    Payment Method
                  </label>
                  <select
                    value={txMethod}
                    onChange={(e) => setTxMethod(e.target.value as PaymentMethod)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="Cash">Cash</option>
                    <option value="Mobile Money">Mobile Money</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Card">Card</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                    Reference No.
                  </label>
                  <input
                    type="text"
                    value={txRef}
                    onChange={(e) => setTxRef(e.target.value)}
                    placeholder="MOMO / Receipt ID"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                  {txType === 'expense' ? 'Payee / Recipient / Vendor' : 'Member / Contributor Name'}
                </label>
                <input
                  type="text"
                  value={txMemberName}
                  onChange={(e) => setTxMemberName(e.target.value)}
                  placeholder={
                    txType === 'expense'
                      ? 'e.g. Rev. Guest Speaker, Campus Bus, Food Caterer'
                      : 'Optional for General Offering'
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                  Notes
                </label>
                <input
                  type="text"
                  value={txNotes}
                  onChange={(e) => setTxNotes(e.target.value)}
                  placeholder="Purpose or service description..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowTxModal(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTx}
                  className={`rounded-xl px-5 py-2 text-sm font-bold text-white transition disabled:opacity-60 ${
                    txType === 'expense'
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {savingTx
                    ? 'Saving...'
                    : txType === 'expense'
                    ? 'Save Expense'
                    : 'Save Income'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Pledge Modal */}
      {showPledgeModal && (
        <div
          className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto overscroll-contain bg-slate-950/65 p-3 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowPledgeModal(false);
          }}
        >
          <div className="animate-modal-in my-auto max-h-[calc(100dvh-1.5rem)] w-full max-w-md overflow-y-auto overscroll-contain rounded-2xl bg-white p-4 shadow-xl sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-lg font-bold text-slate-900">New Pledge Commitment</h3>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setShowPledgeModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSavePledge} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                  Pledger Name *
                </label>
                <input
                  type="text"
                  required
                  value={pledgerName}
                  onChange={(e) => setPledgerName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                    Phone
                  </label>
                  <input
                    type="tel"
                    value={pledgerPhone}
                    onChange={(e) => setPledgerPhone(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                    Amount Pledged *
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={pledgeAmount}
                    onChange={(e) => setPledgeAmount(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                  Due Date
                </label>
                <input
                  type="date"
                  value={pledgeDueDate}
                  onChange={(e) => setPledgeDueDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold uppercase text-slate-600">
                  Purpose / Notes
                </label>
                <input
                  type="text"
                  value={pledgeNotes}
                  onChange={(e) => setPledgeNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPledgeModal(false)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPledge}
                  className="rounded-xl bg-slate-900 px-5 py-2 text-sm font-bold text-white disabled:opacity-60"
                >
                  {savingPledge ? 'Creating...' : 'Create Pledge'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

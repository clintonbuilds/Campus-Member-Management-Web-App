import { FinanceTransactionDoc } from '../types/aposa';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from './dataService';

export function isExpenseTx(tx: FinanceTransactionDoc): boolean {
  return (
    tx.type === 'expense' ||
    EXPENSE_CATEGORIES.includes(tx.category as (typeof EXPENSE_CATEGORIES)[number])
  );
}

function formatTxDateSafe(isoDate?: string): string {
  if (!isoDate) return '';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return String(isoDate).slice(0, 10);
  return d.toISOString().slice(0, 10);
}

function formatTxDisplayDate(isoDate?: string): string {
  if (!isoDate) return '—';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return String(isoDate);
  return d.toLocaleDateString();
}

function safeTxAmount(amount: unknown): number {
  const n = Number(amount);
  return Number.isFinite(n) ? n : 0;
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function exportFinanceToPdf(
  transactions: FinanceTransactionDoc[],
  semesterLabel: string,
  currency: string = 'GHS'
) {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new jsPDF();

  doc.setFontSize(16);
  doc.setTextColor(15, 23, 42);
  doc.text('APOCASA — Campus Fellowship', 14, 18);

  doc.setFontSize(11);
  doc.setTextColor(71, 85, 105);
  doc.text(`Financial Ledger Report — ${semesterLabel}`, 14, 26);
  doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 32);

  const incomeTx = transactions.filter((t) => !isExpenseTx(t));
  const expenseTx = transactions.filter(isExpenseTx);

  const totalIncome = incomeTx.reduce((sum, t) => sum + safeTxAmount(t.amount), 0);
  const totalExpense = expenseTx.reduce((sum, t) => sum + safeTxAmount(t.amount), 0);
  const netBalance = totalIncome - totalExpense;

  const summaryRows: Array<[string, string, string]> = [];

  summaryRows.push(['--- REVENUE & COLLECTIONS ---', '', '']);
  INCOME_CATEGORIES.forEach((cat) => {
    const sum = incomeTx
      .filter((t) => t.category === cat)
      .reduce((acc, t) => acc + safeTxAmount(t.amount), 0);
    if (sum > 0) {
      summaryRows.push(['Income', cat, `${currency} ${sum.toFixed(2)}`]);
    }
  });
  summaryRows.push(['TOTAL INCOME', 'All Collections & Offerings', `${currency} ${totalIncome.toFixed(2)}`]);

  summaryRows.push(['--- EXPENDITURES & DISBURSEMENTS ---', '', '']);
  EXPENSE_CATEGORIES.forEach((cat) => {
    const sum = expenseTx
      .filter((t) => t.category === cat)
      .reduce((acc, t) => acc + safeTxAmount(t.amount), 0);
    if (sum > 0) {
      summaryRows.push(['Expense', cat, `${currency} ${sum.toFixed(2)}`]);
    }
  });
  summaryRows.push(['TOTAL EXPENSES', 'All Operational Disbursements', `${currency} ${totalExpense.toFixed(2)}`]);

  summaryRows.push([
    netBalance >= 0 ? 'NET SURPLUS' : 'NET DEFICIT',
    'Total Income minus Total Expenses',
    `${currency} ${netBalance.toFixed(2)}`,
  ]);

  autoTable(doc, {
    startY: 38,
    head: [['Section', 'Category / Breakdown', 'Amount']],
    body: summaryRows,
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42] },
    styles: { fontSize: 9 },
  });

  const finalY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 85;

  autoTable(doc, {
    startY: finalY + 10,
    head: [['Date', 'Type', 'Category', 'Method', 'Member / Payee / Ref', 'Amount', 'Recorded By']],
    body: transactions.map((tx) => {
      const isExp = isExpenseTx(tx);
      const sign = isExp ? '-' : '+';
      const amt = safeTxAmount(tx.amount);
      return [
        formatTxDisplayDate(tx.transactionDate),
        isExp ? 'Expense' : 'Income',
        tx.category,
        tx.paymentMethod,
        [tx.memberName, tx.referenceNumber].filter(Boolean).join(' • ') || tx.notes || '—',
        `${sign}${currency} ${amt.toFixed(2)}`,
        tx.recordedByName || '—',
      ];
    }),
    theme: 'striped',
    headStyles: { fillColor: [217, 119, 6] },
    styles: { fontSize: 8 },
  });

  const safeSlug = semesterLabel.replace(/[^a-z0-9]/gi, '_').toLowerCase();
  doc.save(`apocasa_finance_${safeSlug}.pdf`);
}

export async function exportFinanceToExcel(
  transactions: FinanceTransactionDoc[],
  semesterLabel: string
) {
  const XLSX = await import('xlsx');
  const rows = transactions.map((tx) => {
    const isExp = isExpenseTx(tx);
    const amt = safeTxAmount(tx.amount);
    return {
      Date: formatTxDateSafe(tx.transactionDate),
      Type: isExp ? 'Expense' : 'Income',
      Category: tx.category,
      Amount: amt,
      'Signed Amount': isExp ? -amt : amt,
      Currency: tx.currency,
      'Payment Method': tx.paymentMethod,
      Reference: tx.referenceNumber || '',
      'Member / Payee': tx.memberName || '',
      Semester: tx.semester,
      Notes: tx.notes || '',
      'Recorded By': tx.recordedByName,
    };
  });

  const incomeTx = transactions.filter((t) => !isExpenseTx(t));
  const expenseTx = transactions.filter(isExpenseTx);
  const totalIncome = incomeTx.reduce((sum, t) => sum + safeTxAmount(t.amount), 0);
  const totalExpense = expenseTx.reduce((sum, t) => sum + safeTxAmount(t.amount), 0);
  const netBalance = totalIncome - totalExpense;

  const summaryRows = [
    { Metric: 'Total Income', Amount: totalIncome },
    { Metric: 'Total Expenses', Amount: totalExpense },
    { Metric: 'Net Balance', Amount: netBalance },
  ];

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Ledger Transactions');
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Financial Summary');

  const safeSlug = semesterLabel.replace(/[^a-z0-9]/gi, '_').toLowerCase();
  XLSX.writeFile(workbook, `apocasa_finance_${safeSlug}.xlsx`);
}

export function exportFinanceToCsv(
  transactions: FinanceTransactionDoc[],
  semesterLabel: string
) {
  const headers = [
    'Date',
    'Type',
    'Category',
    'Amount',
    'SignedAmount',
    'Currency',
    'PaymentMethod',
    'Reference',
    'MemberOrPayee',
    'Semester',
    'Notes',
    'RecordedBy',
  ];
  const lines = [headers.map(escapeCsvCell).join(',')];

  for (const tx of transactions) {
    const isExp = isExpenseTx(tx);
    const amt = safeTxAmount(tx.amount);
    lines.push(
      [
        formatTxDateSafe(tx.transactionDate),
        isExp ? 'Expense' : 'Income',
        tx.category,
        amt,
        isExp ? -amt : amt,
        tx.currency,
        tx.paymentMethod,
        tx.referenceNumber || '',
        tx.memberName || '',
        tx.semester,
        tx.notes || '',
        tx.recordedByName,
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }

  const csv = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeSlug = semesterLabel.replace(/[^a-z0-9]/gi, '_').toLowerCase();
  link.href = url;
  link.download = `apocasa_finance_${safeSlug}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

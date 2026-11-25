import type { DB, Tx } from './types';
import { formatMoney } from './money';
import { categoryById, accountById } from './selectors';

function esc(v: string): string {
  return `"${v.replace(/"/g, '""')}"`;
}

function monthLabel(month: string): string {
  return month;
}

/** CSV بترميز UTF-8 مع BOM يفتح صحيحاً في إكسل */
export function txsToCsv(db: DB, txs: Tx[]): string {
  const head = ['date', 'kind', 'amount', 'currency', 'account', 'category', 'note'];
  const lines = [head.join(',')];
  for (const tx of txs) {
    lines.push(
      [
        tx.date.slice(0, 10),
        tx.kind,
        (tx.amount / 100).toFixed(2),
        tx.currency,
        esc(accountById(db, tx.accountId)?.name ?? ''),
        esc(categoryById(db, tx.categoryId)?.name ?? ''),
        esc(tx.note ?? ''),
      ].join(','),
    );
  }
  return '\uFEFF' + lines.join('\r\n');
}

export interface MonthlyReport {
  month: string;
  incomeSypMinor: number;
  expenseSypMinor: number;
  netSypMinor: number;
  txCount: number;
}

export function monthlyReport(db: DB, month: string): MonthlyReport {
  let income = 0;
  let expense = 0;
  let count = 0;
  for (const tx of db.txs) {
    if (tx.date.slice(0, 7) !== month) continue;
    count += 1;
    if (tx.kind === 'income') income += tx.amount;
    else if (tx.kind === 'expense') expense += tx.amount;
  }
  return { month, incomeSypMinor: income, expenseSypMinor: expense, netSypMinor: income - expense, txCount: count };
}

function money(db: DB, minor: number, cur: Parameters<typeof formatMoney>[1]): string {
  return formatMoney(minor, cur, { hidden: db.settings.hideAmounts === true });
}

/** HTML بسيط يُحوَّل PDF عبر expo-print */
export function monthlyReportHtml(db: DB, month: string): string {
  const r = monthlyReport(db, month);
  const rows = db.txs
    .filter((tx) => tx.date.slice(0, 7) === month)
    .slice(0, 200)
    .map(
      (tx) =>
        `<tr><td>${tx.date.slice(0, 10)}</td><td>${tx.kind === 'income' ? 'دخل' : tx.kind === 'expense' ? 'مصروف' : 'تحويل'}</td><td>${money(db, tx.amount, tx.currency)}</td><td>${accountById(db, tx.accountId)?.name ?? ''}</td><td>${categoryById(db, tx.categoryId)?.name ?? ''}</td><td>${tx.note ?? ''}</td></tr>`,
    )
    .join('');
  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>
    body{font-family:-apple-system,'Segoe UI',Tahoma,sans-serif;padding:24px;direction:rtl}
    h1{font-size:20px;margin:0 0 4px} .sub{color:#666;font-size:12px;margin-bottom:16px}
    .cards{display:flex;gap:8px;margin-bottom:16px}
    .card{flex:1;border:1px solid #ddd;border-radius:10px;padding:10px;text-align:center}
    .card .v{font-size:16px;font-weight:800;margin-top:4px}
    table{width:100%;border-collapse:collapse;font-size:11px}
    th,td{border:1px solid #e2e2e2;padding:5px;text-align:right}
    th{background:#f5f2ea}
  </style></head><body>
  <h1>محفظتي — تقرير ${monthLabel(month)}</h1>
  <div class="sub">كل الأرقام بعملتها الأصلية · مولّد داخل الجهاز</div>
  <div class="cards">
    <div class="card"><div>دخل</div><div class="v">${money(db, r.incomeSypMinor, 'SYP')}</div></div>
    <div class="card"><div>مصروف</div><div class="v">${money(db, r.expenseSypMinor, 'SYP')}</div></div>
    <div class="card"><div>الصافي</div><div class="v">${money(db, r.netSypMinor, 'SYP')}</div></div>
  </div>
  <table><thead><tr><th>التاريخ</th><th>النوع</th><th>المبلغ</th><th>الحساب</th><th>التصنيف</th><th>ملاحظة</th></tr></thead>
  <tbody>${rows || '<tr><td colspan="6">لا حركات</td></tr>'}</tbody></table>
  </body></html>`;
}

export function accountStatementHtml(db: DB, accountId: string): string {
  const acc = accountById(db, accountId);
  const txs = db.txs.filter((tx) => tx.accountId === accountId).slice(0, 200);
  const balance = txs.reduce((s, tx) => s + (tx.kind === 'income' ? tx.amount : tx.kind === 'expense' ? -tx.amount : 0), (acc?.opening ?? 0));
  const rows = txs
    .map((tx) => `<tr><td>${tx.date.slice(0, 10)}</td><td>${tx.kind}</td><td>${money(db, tx.amount, tx.currency)}</td><td>${tx.note ?? ''}</td></tr>`)
    .join('');
  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>body{font-family:sans-serif;padding:24px;direction:rtl}table{width:100%;border-collapse:collapse;font-size:11px}th,td{border:1px solid #ddd;padding:5px;text-align:right}th{background:#f5f2ea}h1{font-size:19px}</style></head><body>
  <h1>كشف حساب: ${acc?.name ?? accountId}</h1>
  <p>الرصيد الحالي: <b>${money(db, balance, acc?.currency ?? 'SYP')}</b></p>
  <table><thead><tr><th>التاريخ</th><th>النوع</th><th>المبلغ</th><th>ملاحظة</th></tr></thead><tbody>${rows || '<tr><td colspan="4">لا حركات</td></tr>'}</tbody></table>
  </body></html>`;
}

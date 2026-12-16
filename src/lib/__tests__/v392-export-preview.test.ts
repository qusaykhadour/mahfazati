// Copyright © 2026 Qusay Khadour. All Rights Reserved.
/**
 * v3.9.2 — بوابة معاينة التقرير على **كل** مسارات التصدير والمشاركة.
 *
 * قبل هذا الإصدار: التقارير (الشهر/السند) فقط تمرّ بالمعاينة، أما كشف الديون
 * والحركات المحددة وتصدير الإعدادات (PDF شهري + CSV) فكانت تفتح المشاركة/الكتابة
 * مباشرة. الفحوص هنا:
 *  - `textToPreviewLines` (نقي) يُنتج أسطر معاينة من CSV ويحترم `hideAmounts`.
 *  - كل مسار تصدير يمرّ بـ`ReportPreviewModal` عبر دالة «مشاركة/حفظ» صريحة.
 *  - النسخة الاحتياطية المشفّرة `.mfz` تبقى الاستثناء الوحيد (منتقي النظام مباشرة).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  MAX_PREVIEW_LINES,
  htmlToPreviewLines,
  maskAmountsInText,
  textToPreviewLines,
} from '../report-preview';

const ROOT = join(__dirname, '..', '..', '..');
const readSource = (relativePath: string): string => readFileSync(join(ROOT, relativePath), 'utf8');

const SAMPLE_CSV = ['date,kind,amount', '2026-12-01,expense,25000', '', '2026-12-02,income,90000'].join(
  '\n'
);

describe('معاينة نص CSV', () => {
  it('كل سطر مصدر يصير سطر معاينة، والفارغ يُسقط', () => {
    const lines = textToPreviewLines(SAMPLE_CSV);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe('date,kind,amount');
    expect(lines[1]).toBe('2026-12-01,expense,25000');
  });

  it('يحترم سقف الأسطر', () => {
    const many = Array.from({ length: 400 }, (_, index) => `row-${index}`).join('\n');
    expect(textToPreviewLines(many).length).toBe(MAX_PREVIEW_LINES);
    expect(textToPreviewLines(many, { maxLines: 4 })).toHaveLength(4);
  });

  it('وضع إخفاء المبالغ يقنّع كل رقم', () => {
    const masked = textToPreviewLines(SAMPLE_CSV, { hideAmounts: true }).join(' ');
    expect(masked).not.toMatch(/[0-9٠-٩]/);
    expect(masked).toContain('•');
    // الأرقام تُقنَّع، وعلامات الترقيم تبقى (الفواصل ليست مبالغ)
    expect(maskAmountsInText('12,500')).toBe('••,•••');
  });

  it('قيم فاسدة لا ترمي', () => {
    expect(textToPreviewLines('')).toEqual([]);
    expect(textToPreviewLines(undefined as unknown as string)).toEqual([]);
    expect(textToPreviewLines(SAMPLE_CSV, { maxLines: 0 }).length).toBe(1);
  });

  it('مسار HTML كما هو لم يتغيّر', () => {
    expect(htmlToPreviewLines('<p>صافي 1,250,000</p>', { hideAmounts: true })[0]).toContain('•');
  });
});

describe('كل مسار تصدير يمرّ من المعاينة', () => {
  it('كشف ديون الشخص: يبني ثم يعرض، والمشاركة من زر المعاينة', () => {
    const debts = readSource('src/app/debts.tsx');
    expect(debts).toContain('ReportPreviewModal');
    expect(debts).toContain('setDebtPreview(');
    expect(debts).toContain('shareDebtPreview');
    const shareIndex = debts.indexOf('const shareDebtPreview');
    expect(shareIndex).toBeGreaterThan(-1);
    // sharePdf لا يُستدعى إلا داخل دالة المشاركة بعد المعاينة
    expect(debts.slice(shareIndex)).toContain('sharePdf(debtPreview.html');
  });

  it('الحركات المحددة: معاينة في مساري الهاتف واللوحي', () => {
    const txs = readSource('src/app/transactions.tsx');
    expect(txs).toContain('ReportPreviewModal');
    expect(txs).toContain('exportPreviewGate');
    // One stable host serves the adaptive tree at every width.
    expect(txs.split('{exportPreviewGate}').length - 1).toBe(1);
    expect(txs).toContain('<MasterDetailView');
    expect(txs).not.toMatch(/if\s*\(isMasterDetail\)\s*\{\s*return/);
    const shareIndex = txs.indexOf('const shareExportPreview');
    expect(txs.slice(shareIndex)).toContain('sharePdf(exportPreview.html');
  });

  it('تصدير الإعدادات (PDF + CSV): معاينة أولاً ولا كتابة مباشرة', () => {
    const settings = readSource('src/app/settings.tsx');
    expect(settings).toContain('ReportPreviewModal');
    expect(settings).toContain('openMonthlyPdfPreview');
    expect(settings).toContain('openCsvPreview');
    expect(settings).toContain('saveExportPreview');
    expect(settings).toContain('previewText={exportPreview?.text}');
    // المساران القديمان (كتابة بلا معاينة) مُزالان
    expect(settings).not.toContain('exportMonthlyPdfQuietly');
    expect(settings).not.toContain('exportCsvQuietly');
  });

  it('التقارير والسند يبقيان على المعاينة (لا تراجع)', () => {
    const reports = readSource('src/app/reports.tsx');
    const txForm = readSource('src/components/TxForm.tsx');
    expect(reports).toContain('ReportPreviewModal');
    expect(txForm).toContain('ReportPreviewModal');
  });

  it('النسخة المشفّرة .mfz هي الاستثناء الوحيد: SAF مباشرة', () => {
    const settings = readSource('src/app/settings.tsx');
    // المسار المشفّر يبقى كما هو (لا معاينة نصية لملف مشفّر)
    expect(settings).toContain('shareTextFile');
    expect(settings).toContain('saveBackupQuiet');
    expect(settings).toContain('encryptBackupToMfz');
    // ولا يُعرض عبر ReportPreviewModal
    expect(settings).not.toContain('previewText={lastBackup');
  });
});

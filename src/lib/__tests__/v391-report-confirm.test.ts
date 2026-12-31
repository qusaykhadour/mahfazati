// Copyright © 2026 Qusay Khadour. All Rights Reserved.
/**
 * v3.9.1 — معاينة التقرير قبل المشاركة، والنوافذ الموحّدة بدل `Alert` النظامي.
 *
 * `htmlToPreviewLines` نقية تماماً (لا React) فتُختبر مباشرة، والطابور يُختبر
 * بمساريه: مضيف مركَّب (طابور) وغياب المضيف (Alert احتياطي).
 */
jest.mock('react-native', () => ({ Alert: { alert: jest.fn() } }));

import { Alert } from 'react-native';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  MAX_PREVIEW_LINES,
  decodeEntities,
  htmlToPreviewLines,
  maskAmountsInText,
  reportPreviewTitle,
  stripHtml,
} from '../report-preview';
import {
  __resetConfirmQueueForTests,
  currentConfirmRequest,
  pendingConfirmCount,
  requestConfirm,
  requestNotice,
  resolveConfirmRequest,
  subscribeConfirmQueue,
} from '../confirm-queue';

const alertMock = Alert.alert as unknown as jest.Mock;
const ROOT = join(__dirname, '..', '..', '..');
const readSource = (relativePath: string): string => readFileSync(join(ROOT, relativePath), 'utf8');

const SAMPLE_HTML = `<!doctype html><html dir="rtl"><head><style>p{color:red}</style></head>
<body><h1>كشف حساب · تموز 2026</h1>
<p>صافي الشهر: 1,250,000 ل.س</p>
<table><tr><td>طعام</td><td>250,000</td></tr><tr><td>مواصلات</td><td>100,000</td></tr></table>
<p>&nbsp;</p><p>المجموع &amp; الضريبة</p></body></html>`;

beforeEach(() => {
  alertMock.mockReset();
  __resetConfirmQueueForTests();
});

describe('تنظيف HTML إلى أسطر معاينة', () => {
  it('يزيل الأنماط والوسوم ويحذف الأسطر الفارغة', () => {
    const lines = htmlToPreviewLines(SAMPLE_HTML);
    expect(lines[0]).toContain('كشف حساب');
    expect(lines.join(' ')).not.toContain('<');
    expect(lines.join(' ')).not.toContain('color:red');
    expect(lines.every((line) => line.trim().length > 0)).toBe(true);
  });

  it('يفكّ كيانات HTML الشائعة', () => {
    // `&nbsp;` يعطي مسافة عادية — قد تتكرر مع المسافة المجاورة، فالمقارنة بعد الضغط
    expect(decodeEntities('a &amp; b &lt;c&gt; &nbsp;d').replace(/\s+/g, ' ')).toBe('a & b <c> d');
    expect(stripHtml('<p>المجموع &amp; الضريبة</p>')).toContain('&');
  });

  it('يحترم سقف الأسطر', () => {
    const many = Array.from({ length: 500 }, (_, index) => `<p>سطر ${index}</p>`).join('');
    expect(htmlToPreviewLines(many).length).toBe(MAX_PREVIEW_LINES);
    expect(htmlToPreviewLines(many, { maxLines: 5 }).length).toBe(5);
  });

  it('وضع إخفاء المبالغ يقنّع كل الأرقام في المعاينة', () => {
    const masked = htmlToPreviewLines(SAMPLE_HTML, { hideAmounts: true });
    const joined = masked.join(' ');
    expect(joined).not.toMatch(/[0-9٠-٩]/);
    expect(joined).toContain('•');
    expect(maskAmountsInText('1٢3')).toBe('•••••');
  });

  it('عنوان المعاينة يتبع اللغة', () => {
    expect(reportPreviewTitle('monthly', 'ar', 'تموز 2026')).toBe('كشف حساب الشهر · تموز 2026');
    expect(reportPreviewTitle('receipt', 'en')).toBe('Transaction receipt');
  });
});

describe('طابور النوافذ الموحّد — مسار المضيف', () => {
  it('المضيف المركَّب يمنع Alert: الطلب يُدرَج ويُحلّ بالزر', async () => {
    const seen: boolean[] = [];
    const unsubscribe = subscribeConfirmQueue(() => seen.push(true));
    const pending = requestConfirm({ message: 'حذف المساحة؟', danger: true });
    expect(pendingConfirmCount()).toBe(1);
    expect(alertMock).not.toHaveBeenCalled();
    expect(currentConfirmRequest()?.danger).toBe(true);
    expect(currentConfirmRequest()?.buttons.map((button) => button.id)).toEqual([
      'cancel',
      'confirm',
    ]);
    resolveConfirmRequest('confirm');
    await expect(pending).resolves.toBe(true);
    expect(pendingConfirmCount()).toBe(0);
    expect(seen.length).toBeGreaterThan(0);
    unsubscribe();
  });

  it('الإلغاء يعيد false، وإغلاق خارجي يُعيد معرّف cancel', async () => {
    const unsubscribe = subscribeConfirmQueue(() => undefined);
    const pending = requestConfirm({ message: 'تأكيد؟' });
    resolveConfirmRequest(null);
    await expect(pending).resolves.toBe(false);
    unsubscribe();
  });

  it('تنبيه إخباري بزر واحد يُحلّ بالضغط', async () => {
    const unsubscribe = subscribeConfirmQueue(() => undefined);
    const pending = requestNotice('تم الحفظ', { title: 'نجاح' });
    expect(currentConfirmRequest()?.buttons).toHaveLength(1);
    resolveConfirmRequest('close');
    await expect(pending).resolves.toBeUndefined();
    unsubscribe();
  });
});

describe('طابور النوافذ الموحّد — مسار احتياطي بلا مضيف', () => {
  it('يستعمل Alert بنفس الأزرار ولا يُدرج طلباً معلّقاً', async () => {
    const pending = requestConfirm({
      title: 'العنوان',
      message: 'الرسالة',
      confirmLabel: 'تأكيد',
      cancelLabel: 'إلغاء',
    });
    expect(alertMock).toHaveBeenCalledTimes(1);
    expect(pendingConfirmCount()).toBe(0);
    const [title, message, buttons] = alertMock.mock.calls[0];
    expect(title).toBe('العنوان');
    expect(message).toBe('الرسالة');
    expect((buttons as { text: string }[]).map((button) => button.text)).toEqual([
      'إلغاء',
      'تأكيد',
    ]);
    (buttons as { onPress?: () => void }[])[1].onPress?.();
    await expect(pending).resolves.toBe(true);
  });

  it('التنبيه الإخباري بلا مضيف لا يعلّق الوعد', async () => {
    await expect(requestNotice('رسالة', { title: 'عنوان' })).resolves.toBeUndefined();
    expect(alertMock).toHaveBeenCalledTimes(1);
  });

  it('تعذّر عرض Alert = رفض بلا رمي', async () => {
    alertMock.mockImplementationOnce(() => {
      throw new Error('no ui');
    });
    await expect(requestConfirm({ message: 'x' })).resolves.toBe(false);
  });
});

describe('ربط الشاشات: لا نافذة نظام في أي مسار', () => {
  it('لا يوجد Alert.alert في أي شاشة أو مكوّن (وحده الاحتياطي في confirm-queue)', () => {
    const files = [
      'src/app/settings.tsx',
      'src/app/profiles.tsx',
      'src/app/debts.tsx',
      'src/app/reports.tsx',
      'src/app/transactions.tsx',
      'src/components/TxForm.tsx',
      'src/components/QuickTemplatesBar.tsx',
      'src/components/recovery/EmergencyRecoverySetupScreen.tsx',
      'src/lib/pdf-guard.ts',
      'src/lib/share.ts',
    ];
    for (const file of files) {
      expect({ file, alert: readSource(file).includes('Alert.alert') }).toEqual({
        file,
        alert: false,
      });
    }
  });

  it('المضيف مركَّب مرة واحدة في الجذر', () => {
    const layout = readSource('src/app/_layout.tsx');
    expect(layout).toContain('ThemedConfirmDialogHost');
    expect(layout.split('<ThemedConfirmDialogHost />').length - 1).toBe(1);
  });

  it('شاشة التقارير تفتح المعاينة قبل المشاركة ولا تشارك مباشرة', () => {
    const reports = readSource('src/app/reports.tsx');
    expect(reports).toContain('ReportPreviewModal');
    expect(reports).toContain('sharePreview');
    // sharePdf يُستدعى من داخل دالة المشاركة فقط (بعد المعاينة)
    const shareIndex = reports.indexOf('const sharePreview');
    expect(shareIndex).toBeGreaterThan(-1);
    expect(reports.slice(shareIndex)).toContain('sharePdf(preview.html');
  });

  it('نموذج الحركة يعرض السند قبل المشاركة', () => {
    const txForm = readSource('src/components/TxForm.tsx');
    expect(txForm).toContain('ReportPreviewModal');
    expect(txForm).toContain('reportPreviewTitle');
  });
});

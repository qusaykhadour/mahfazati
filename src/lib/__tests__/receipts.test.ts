import { safeReceiptFileName, MAX_RECEIPT_BYTES, RECEIPT_MAX_WIDTH } from '../receipts';

/**
 * اختبارات أمان أسماء ملفات الإيصالات — الجزء النقي من وحدة الإيصالات:
 * الاسم يجب أن يكون مسطّحاً داخل مجلد الشخصية، بلا أي مسار أو اجتياز.
 */
describe('safeReceiptFileName — أمان أسماء ملفات الإيصالات', () => {
  it('يقبل معرّف حركة عادي ويضيف الامتداد المشفّر', () => {
    expect(safeReceiptFileName('tx-abc123')).toBe('tx-abc123.enc');
    expect(safeReceiptFileName('tx-1_2.3')).toBe('tx-1_2.3.enc');
  });

  it('يرفض اجتياز المسار والفواصل', () => {
    expect(safeReceiptFileName('../etc/passwd')).toBeNull();
    expect(safeReceiptFileName('..\\secret')).toBeNull();
    expect(safeReceiptFileName('a/b')).toBeNull();
    expect(safeReceiptFileName('/abs')).toBeNull();
    expect(safeReceiptFileName('a b')).toBeNull();
  });

  it('يرفض الفراغ والأسماء غير الصالحة أو الطويلة جداً', () => {
    expect(safeReceiptFileName('')).toBeNull();
    expect(safeReceiptFileName('   ')).toBeNull();
    expect(safeReceiptFileName('-leading')).toBeNull();
    expect(safeReceiptFileName('x'.repeat(80))).toBeNull();
  });

  it('حدود الحجم والضغط مضبوطة بثوابت معقولة', () => {
    expect(MAX_RECEIPT_BYTES).toBeGreaterThan(0);
    expect(MAX_RECEIPT_BYTES).toBeLessThanOrEqual(5_000_000);
    expect(RECEIPT_MAX_WIDTH).toBeGreaterThanOrEqual(720);
  });
});

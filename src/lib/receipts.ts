import { decryptText, encryptText, isEncryptedPayload } from './guarded-crypt';
import { clearAllReceiptDirs } from './cleanup';
import { getProfileScope } from './storage';
import type { ReceiptRef } from './types';

/**
 * إيصالات/فواتير مشفّرة محلياً — بلا سيرفر وبلا استثناءات.
 *
 * الرحلة: صورة يختارها المستخدم ← ضغط وتصغير في الذاكرة (expo-image-manipulator)
 *   ← base64 ← تشفير AES بنفس مسار قاعدة البيانات (crypt.encryptText)
 *   ← كتابة نص مشفّر داخل مجلد التطبيق المعزول: documentDirectory/receipts/<profile>/<txId>.enc
 *
 * أي قراءة للعرض تعيد فك التشفير في الذاكرة فقط، ولا يُكتب أي ملف صريح على القرص أبداً.
 * كل الاستدعاءات لملفات النظام تمر عبر require داخل الدالة حتى تبقى الوحدة قابلة للتحميل
 * في بيئة الاختبار (Node) بلا وحدات أصلية.
 */

/** سقف حجم الإيصال بعد الضغط — يمنع حفظ صور ضخمة على جهاز بذاكرة صغيرة */
export const MAX_RECEIPT_BYTES = 2_500_000;
/** سقف العرض بالبكسل بعد التصغير — كافٍ لقراءة إيصال بضغطة واحدة */
export const RECEIPT_MAX_WIDTH = 1080;
/** نسبة ضغط JPEG — توازن بين الوضوح والحجم */
export const RECEIPT_QUALITY = 0.6;

function fsModule(): typeof import('expo-file-system') {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return require('expo-file-system') as typeof import('expo-file-system');
}

function imageModule(): typeof import('expo-image-manipulator') {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return require('expo-image-manipulator') as typeof import('expo-image-manipulator');
}

/** اسم ملف آمن — بلا مسارات ولا أحرف تسمح بالخروج من المجلد */
export function safeReceiptFileName(txId: string): string | null {
  const clean = (txId ?? '').trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,60}$/.test(clean)) return null;
  if (clean.includes('..')) return null;
  return `${clean}.enc`;
}

/** مجلد الإيصالات للشخصية الحالية — يُنشأ تلقائياً عند أول استعمال */
function receiptsDir(scopeId = getProfileScope()): InstanceType<typeof import('expo-file-system').Directory> {
  const { Directory, Paths } = fsModule();
  const scope = (scopeId ?? 'default').replace(/[^A-Za-z0-9._-]/g, '_');
  const dir = new Directory(Paths.document, 'receipts', scope);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

function receiptFile(txId: string, scopeId = getProfileScope()): InstanceType<typeof import('expo-file-system').File> | null {
  const name = safeReceiptFileName(txId);
  if (!name) return null;
  const { File } = fsModule();
  return new File(receiptsDir(scopeId), name);
}

/** يضغط الصورة ويحفظها مشفّرة — يعيد مرجع الإيصال أو null عند الفشل */
export async function saveReceipt(txId: string, sourceUri: string): Promise<ReceiptRef | null> {
  try {
    const scopeAtStart = getProfileScope();
    const fileName = safeReceiptFileName(txId);
    if (!fileName || !sourceUri) return null;

    const { SaveFormat, manipulateAsync } = imageModule();
    const result = await manipulateAsync(sourceUri, [{ resize: { width: RECEIPT_MAX_WIDTH } }], {
      base64: true,
      compress: RECEIPT_QUALITY,
      format: SaveFormat.JPEG,
    });
    const base64 = result.base64;
    if (!base64) return null;
    // الحجم التقريبي للبايتات من طول base64 بلا ترميز فعلي للذاكرة
    const bytes = Math.floor((base64.length * 3) / 4);
    if (bytes <= 0 || bytes > MAX_RECEIPT_BYTES) return null;

    if (scopeAtStart !== getProfileScope()) return null;
    const file = receiptFile(txId,scopeAtStart);
    if (!file) return null;
    const payload = await encryptText(base64);
    if (scopeAtStart !== getProfileScope() || !isEncryptedPayload(payload)) return null;
    await file.write(payload);

    return {
      fileName,
      mime: 'image/jpeg',
      bytes,
      addedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

/** يقرأ الإيصال ويفك تشفيره ويعيده كـ data URI جاهز للعرض — null إن تعذّر */
export async function loadReceiptDataUri(ref: ReceiptRef | undefined | null): Promise<string | null> {
  try {
    if (!ref) return null;
    const file = receiptFile(ref.fileName.replace(/\.enc$/, ''));
    if (!file || !file.exists) return null;
    const raw = await file.text();
    if (!raw) return null;
    const base64 = isEncryptedPayload(raw) ? await decryptText(raw) : raw;
    if (!base64) return null;
    const mime = ref.mime || 'image/jpeg';
    return `data:${mime};base64,${base64}`;
  } catch {
    return null;
  }
}

/** يحذف ملف الإيصال من القرص — يُستدعى عند حذف الحركة */
export async function removeReceiptFile(ref: ReceiptRef | undefined | null, scopeId = getProfileScope()): Promise<void> {
  try {
    if (!ref) return;
    const file = receiptFile(ref.fileName.replace(/\.enc$/, ''), scopeId);
    if (file && file.exists) file.delete();
  } catch {
    // الحذف المتعثر لا يعطل حذف الحركة — الملف يبقى مشفراً وتُمسح المجموعة عند purgeAll
  }
}

/**
 * يمسح إيصالات **كل الشخصيات** مرة واحدة — يُستدعى بعد المسح الشامل فقط.
 * كان يمسح مجلد الشخصية الحالية، فرُفعت المسؤولية إلى cleanup.clearAllReceiptDirs
 * (جذر document/receipts) حتى لا تبقى صور لشخصيات أخرى بعد المسح، وبقيت هذه
 * الدالة واجهة متوافقة لمن يناديها.
 */
export async function clearAllReceipts(): Promise<void> {
  await clearAllReceiptDirs();
}

/** Copy the encrypted file without moving or decoding the original. */
export function copyLedgerReceipt(ref: ReceiptRef, source: string, target: string, txId: string): ReceiptRef {
  const src = receiptFile(ref.fileName.replace(/\.enc$/, ''),source);
  const fileName = safeReceiptFileName(txId);
  const dest = receiptFile(txId,target);
  if (!fileName || !src || !dest) throw Error('ledger-receipt-path');
  if (src.exists) {
    if (!dest.exists) src.copy(dest);
    if (!dest.exists || dest.size !== src.size) throw Error('ledger-receipt-copy');
  }
  return { ...ref, fileName };
}

import AsyncStorage from '@react-native-async-storage/async-storage';
import { decryptText, encryptText, isEncryptedPayload } from './guarded-crypt';
import { getProfileStorageKey } from './storage';
import { CURRENCY_ORDER } from './money';
import type { Currency, Tx } from './types';

/**
 * محرّك القوالب السريعة — **لكل مساحة (شخصية) على حدة، ومشفَّر على القرص**.
 *
 * قواعد التصميم:
 *  - لا نص صريح أبداً في AsyncStorage: الحمولة تُشفَّر بـ`encryptText` (نفس مفتاح
 *    الجهاز المستخدم لقاعدة البيانات) ولا تُقرأ إلا بعد اجتياز فحص MAC.
 *  - المفتاح مأخوذ من `getProfileStorageKey('templates.v1')` وقت كل عملية، فيتبع
 *    المساحة النشطة التي يضبطها `setProfileScope` عند الإقلاع/التبديل بلا حالة مخزّنة هنا.
 *  - لا يرمي أي تصدير أبداً: تلف الحمولة أو فشل التشفير/القرص يرجع `null`/`[]`/`false`.
 *  - لا يستورد React ولا المتجر: `applyTemplate(id, addTx)` يأخذ دالة الإضافة كوسيطة،
 *    فتبقى الوحدة نقية وقابلة للاختبار في Node.
 */

/** صيغة الحمولة المحفوظة — تُرقَّم لاحقاً إن تغيّر الشكل */
export const TEMPLATES_VERSION = 1;
/** اسم المفتاح الأساس (يُلحَق بالمساحة عبر getProfileStorageKey) */
const TEMPLATES_BASE_KEY = 'templates.v1';
/** سقف عدد القوالب — حماية من تضخّم لا نهائي */
export const MAX_TEMPLATES = 100;
/** أقصى مبلغ بأصغر وحدة (مطابق لسقف التطبيق) */
const MAX_AMOUNT_MINOR = 1_000_000_000_000_000;

export type TemplateKind = 'expense' | 'income';

export interface Template {
  id: string;
  name: string;
  emoji: string;
  kind: TemplateKind;
  accountId: string;
  categoryId?: string;
  /** بأصغر وحدة بعملة القالب (عدد صحيح موجب) */
  amountMinor: number;
  currency: Currency;
  /** ISO وقت الإنشاء */
  createdAt: string;
}

/** مدخلات الحفظ — المعرّف اختياري: وجوده = تعديل/استبدال، غيابه = قالب جديد */
export interface TemplateInput {
  id?: string;
  name: string;
  emoji?: string;
  kind: TemplateKind;
  accountId: string;
  categoryId?: string;
  amountMinor: number;
  currency: Currency;
}

/** توقيع `addTx` في المتجر: يعيد معرّف الحركة التي أنشأها */
export type AddTxFn = (input: Omit<Tx, 'id'>, id?: string) => string;

/* ==================== تنظيف/تحقق (لا يرمي أبداً) ==================== */

function boundedText(value: unknown, min: number, max: number): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (text.length < min || text.length > max) return null;
  return text;
}

/** مبلغ بأصغر وحدة: عدد صحيح موجب لا يتجاوز السقف، وإلا null */
function sanitizeAmount(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const minor = Math.round(value);
  if (!Number.isInteger(minor) || minor <= 0 || minor > MAX_AMOUNT_MINOR) return null;
  return minor;
}

function sanitizeCurrency(value: unknown): Currency | null {
  return CURRENCY_ORDER.includes(value as Currency) ? (value as Currency) : null;
}

function sanitizeKind(value: unknown): TemplateKind | null {
  return value === 'expense' || value === 'income' ? value : null;
}

function sanitizeId(value: unknown): string | null {
  return boundedText(value, 1, 64);
}

/**
 * قالب واحد من أي مصدر (قرص/استيراد): كل حقل يُفحص وحده، وأي قالب تالف يُسقَط
 * بدل أن يُسقِط القائمة كلها.
 */
function sanitizeTemplate(raw: unknown): Template | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Record<string, unknown>;
  const id = sanitizeId(item.id);
  const name = boundedText(item.name, 1, 60);
  const kind = sanitizeKind(item.kind);
  const accountId = sanitizeId(item.accountId);
  const amountMinor = sanitizeAmount(item.amountMinor);
  const currency = sanitizeCurrency(item.currency);
  if (!id || !name || !kind || !accountId || amountMinor === null || !currency) return null;
  const emoji = boundedText(item.emoji, 1, 16) ?? '🧾';
  const categoryId = item.categoryId == null ? null : sanitizeId(item.categoryId);
  const createdAt = boundedText(item.createdAt, 4, 40) ?? new Date().toISOString();
  const template: Template = { id, name, emoji, kind, accountId, amountMinor, currency, createdAt };
  if (categoryId) template.categoryId = categoryId;
  return template;
}

/** قائمة من الحمولة المفكوكة: عناصر صالحة فقط، بلا تكرار معرّفات، وبالسقف */
function sanitizeTemplateList(raw: unknown): Template[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const items: Template[] = [];
  for (const entry of raw) {
    const template = sanitizeTemplate(entry);
    if (!template || seen.has(template.id)) continue;
    seen.add(template.id);
    items.push(template);
    if (items.length >= MAX_TEMPLATES) break;
  }
  return items;
}

/** مفتاح التخزين الفعلي للمساحة النشطة — يُقرأ وقت كل عملية لا مرة واحدة */
function templatesKey(): string {
  return getProfileStorageKey(TEMPLATES_BASE_KEY);
}

/* ==================== قراءة/كتابة مشفّرة ==================== */

async function readTemplates(): Promise<Template[]> {
  try {
    const raw = await AsyncStorage.getItem(templatesKey());
    if (!raw) return [];
    // حصراً مشفّرة: أي نص صريح على القرص يعتبر تلفاً ولا يُقرأ (fail-closed)
    if (!isEncryptedPayload(raw)) return [];
    const text = await decryptText(raw);
    const parsed = JSON.parse(text) as { version?: unknown; items?: unknown };
    if (!parsed || typeof parsed !== 'object') return [];
    return sanitizeTemplateList(parsed.items);
  } catch {
    // تلف/عبث/مفتاح آخر → قائمة فارغة، بلا رمي
    return [];
  }
}

async function writeTemplates(items: Template[]): Promise<boolean> {
  try {
    const payload = JSON.stringify({ version: TEMPLATES_VERSION, items: sanitizeTemplateList(items) });
    const encrypted = await encryptText(payload);
    await AsyncStorage.setItem(templatesKey(), encrypted);
    return true;
  } catch {
    // وضع locked أو فشل قرص: لا كتابة (fail-closed) ولا رمي
    return false;
  }
}

/**
 * تسلسل عمليات الكتابة: نقرتان سريعتان لا تُنتجان «قراءة-تعديل-كتابة» متداخلة
 * تفقد إحداهما الأخرى. الطابور نفسه لا يرمي أبداً.
 */
let writeChain: Promise<unknown> = Promise.resolve();

function serialize<T>(task: () => Promise<T>): Promise<T> {
  const run = writeChain.then(task, task);
  writeChain = run.catch(() => undefined);
  return run;
}

function newTemplateId(): string {
  return `tpl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/* ==================== الواجهة العامة ==================== */

/** قائمة قوالب المساحة النشطة (الأحدث أولاً) — فارغة عند الفشل، لا ترمي */
export async function listTemplates(): Promise<Template[]> {
  return readTemplates();
}

/**
 * حفظ قالب (إضافة أو تعديل). يعيد القالب المحفوظ بعد التنظيف، أو `null` عند
 * أي فشل (مدخلات غير صالحة، بلوغ السقف، تعذّر التشفير/الكتابة).
 */
export function saveTemplate(input: TemplateInput): Promise<Template | null> {
  return serialize(async () => {
    try {
      const name = boundedText(input?.name, 1, 60);
      const kind = sanitizeKind(input?.kind);
      const accountId = sanitizeId(input?.accountId);
      const amountMinor = sanitizeAmount(input?.amountMinor);
      const currency = sanitizeCurrency(input?.currency);
      if (!name || !kind || !accountId || amountMinor === null || !currency) return null;

      const emoji = boundedText(input?.emoji, 1, 16) ?? '🧾';
      const categoryId = input?.categoryId == null ? null : sanitizeId(input.categoryId);
      const requestedId = sanitizeId(input?.id);
      const items = await readTemplates();
      const existingIndex = requestedId ? items.findIndex((item) => item.id === requestedId) : -1;
      const createdAt =
        existingIndex >= 0 ? items[existingIndex].createdAt : new Date().toISOString();
      // معرّف صريح لقالب غير موجود = إنشاء بهذا المعرّف (يستعمله الاستيراد لاحقاً)
      const id = requestedId ?? newTemplateId();

      if (existingIndex < 0 && items.length >= MAX_TEMPLATES) return null;

      const template: Template = { id, name, emoji, kind, accountId, amountMinor, currency, createdAt };
      if (categoryId) template.categoryId = categoryId;

      const next =
        existingIndex >= 0
          ? items.map((item, index) => (index === existingIndex ? template : item))
          : [template, ...items];

      return (await writeTemplates(next)) ? template : null;
    } catch {
      return null;
    }
  });
}

/** حذف قالب بالمعرّف — true إن حُذف فعلاً، ولا يرمي */
export function deleteTemplate(id: string): Promise<boolean> {
  return serialize(async () => {
    try {
      const targetId = sanitizeId(id);
      if (!targetId) return false;
      const items = await readTemplates();
      const next = items.filter((item) => item.id !== targetId);
      if (next.length === items.length) return false;
      return await writeTemplates(next);
    } catch {
      return false;
    }
  });
}

/**
 * تسجيل حركة من قالب فوراً: تاريخ اليوم، والمبلغ/العملة/الحساب/التصنيف كما في القالب،
 * ولقطة سعر الصرف تُترك لمسار `addTx` في المتجر (المصدر الوحيد للقطات المجمّدة).
 * يعيد معرّف الحركة أو `null` — لا يرمي حتى لو رمت `addTx`.
 */
export async function applyTemplate(id: string, addTx: AddTxFn): Promise<string | null> {
  try {
    if (typeof addTx !== 'function') return null;
    const targetId = sanitizeId(id);
    if (!targetId) return null;
    const items = await readTemplates();
    const template = items.find((item) => item.id === targetId);
    if (!template) return null;
    const input: Omit<Tx, 'id'> = {
      kind: template.kind,
      amount: template.amountMinor,
      currency: template.currency,
      accountId: template.accountId,
      date: new Date().toISOString(),
      note: template.name,
    };
    if (template.categoryId) input.categoryId = template.categoryId;
    const created = addTx(input);
    return typeof created === 'string' && created.length > 0 ? created : null;
  } catch {
    return null;
  }
}

/** للاختبارات فقط: مسح قوالب المساحة النشطة وطابور الكتابة — لا يرمي */
export async function __resetTemplatesForTests(): Promise<void> {
  writeChain = Promise.resolve();
  try {
    await AsyncStorage.removeItem(templatesKey());
  } catch {
    // تجاهل: التصفير في الاختبارات أفضل جهد
  }
}

/** مفتاح التخزين الفعلي (للاختبارات/التشخيص) — يتبع المساحة النشطة */
export function templatesStorageKey(): string {
  return templatesKey();
}

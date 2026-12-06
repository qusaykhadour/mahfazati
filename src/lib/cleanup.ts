/**
 * تنظيف بقايا الملفات على القرص (إيصالات + كاش مؤقت).
 *
 * وحدة معزولة بشكل مقصود: لا تستورد شيئاً من storage.ts أو receipts.ts أو crypt.ts
 * (تفادي دورة استيراد — storage و receipts يستوردانها، وهي لا تعرف عنهما شيئاً).
 *
 * كل استدعاء لوحدات النظام يمر عبر require **داخل** الدالة، بنفس نمط receipts.ts،
 * حتى تُحمَّل الوحدة في Node/jest حيث لا توجد وحدات أصلية. وكل الأخطاء مكتومة:
 * التنظيف ميزة لا شرط، ولا يجوز أن يُسقط التطبيق أو يُفشل المسح الشامل.
 */

/** جذر مجلد الإيصالات داخل مستندات التطبيق — يجمع كل الشخصيات */
const RECEIPTS_ROOT_DIR = 'receipts';

/**
 * مدخلات كاش تُترك كما هي: أصول/حزم expo-updates.
 * حذفها يجبر التطبيق على إعادة تنزيلها من الشبكة، والتطبيق مصمّم للعمل بلا شبكة.
 */
const CACHE_KEEP_PREFIXES = ['ExponentAsset', 'EXUpdates', 'expo-updates'];

function fsModule(): typeof import('expo-file-system') {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return require('expo-file-system') as typeof import('expo-file-system');
}

function isKeptCacheEntry(name: string): boolean {
  return CACHE_KEEP_PREFIXES.some((prefix) => name.startsWith(prefix));
}

/**
 * يمسح جذر مجلد الإيصالات كاملاً (كل الشخصيات مرة واحدة) — آمن التكرار.
 * delete() يرمي خطأً إن كان المجلد غير موجود، لذا نتحقق من exists أولاً.
 */
export async function clearAllReceiptDirs(): Promise<void> {
  try {
    const { Directory, Paths } = fsModule();
    const root = new Directory(Paths.document, RECEIPTS_ROOT_DIR);
    if (root.exists) root.delete();
  } catch {
    // الوحدة الأصلية غائبة (Node/jest) أو الحذف تعذّر — لا شيء نفعله
  }
}

/**
 * يمسح محتويات مجلد الكاش (نسخ مستندات/صور مؤقتة من image-manipulator) —
 * يحذف المدخلات لا المجلد نفسه، ويُبقي أصول expo-updates، وآمن التكرار.
 */
export async function cleanupCacheDir(): Promise<void> {
  try {
    const { Paths } = fsModule();
    const cache = Paths.cache;
    if (!cache.exists) return;
    for (const entry of cache.list()) {
      try {
        if (isKeptCacheEntry(entry.name)) continue;
        if (entry.exists) entry.delete();
      } catch {
        // عنصر واحد تعذّر حذفه (قيد استخدام/صلاحية) — نكمل الباقي
      }
    }
  } catch {
    // تجاهل: لا مفتاح ولا أوامر ملفات في هذه البيئة
  }
}

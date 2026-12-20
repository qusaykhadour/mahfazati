import type { BiometricPreference } from './biometric';

export type Currency = 'SYP' | 'TRY' | 'USD' | 'EUR' | 'CNY';

/** 🔒 v3.9.2 — خيارات مهلة القفل التلقائي (مصدر المنطق: `src/lib/lock-guard.ts`) */
export type AutoLockMode = 'immediate' | '30s' | '60s' | '5m';

/**
 * 🎨 v3.9.2 — تفضيل المظهر: اختيار صريح (`light`/`dark`) أو **`system`** الذي يتبع
 * وضع النظام (فاتح/داكن) لحظة بلحظة. الغياب أو القيمة الفاسدة تُقرأ `system` في
 * `normalizeThemePreference` (الافتراضي الجديد لكل تثبيت، والاختيار الصريح يبقى كما هو).
 */
export type ThemePreference = 'light' | 'dark' | 'system';

/** السوق المعتد في سوريا: parallel = السوق السودا (الموازي)، official = السعر الرسمي (المصرف) */
export type RateMarket = 'parallel' | 'official';

export type AccountKind = 'cash' | 'bank' | 'wallet';

export type TxKind = 'expense' | 'income' | 'transfer';

export type CategoryKind = 'expense' | 'income';

export interface Budget {
  id: string;
  categoryId: string;
  /** السقف الشهري بأصغر وحدة بالعملة الأساس (ليرة) */
  capMinor: number;
  /** شهر 'YYYY-MM' */
  month: string;
}

export interface RecurringRule {
  id: string;
  kind: 'expense' | 'income';
  name: string;
  amount: number;
  currency: Currency;
  accountId: string;
  categoryId?: string;
  /** اختياري: يوم الشهر 1-31؛ بدونه تُقترح من السجل */
  dayOfMonth?: number | null;
  /** آخر تنفيذ (ISO) */
  lastRun?: string | null;
  note?: string;
}

export interface Account {
  id: string;
  name: string;
  kind: AccountKind;
  currency: Currency;
  /** رصيد افتتاحي بأصغر وحدة */
  opening: number;
  /** أرشفة/تجميد بدل الحذف */
  archived?: boolean;
}

/**
 * جزء من حركة مقسومة: مبلغ صغير بأصغر وحدة **بعملة الحركة نفسها** (لا عملة أخرى)،
 * منسوب لتصنيف واحد. الحركة الواحدة إمّا تصنيف واحد (`categoryId`) أو أجزاء (`splits`)،
 * ولا تُجمع الاثنان معاً حتى لا يتكرر الاحتساب في التقارير.
 */
export interface TxSplit {
  id: string;
  categoryId: string;
  /** بأصغر وحدة (عدد صحيح)، بعملة الحركة الأم */
  amount: number;
  note?: string;
}

export interface Tx {
  paymentDebtId?: string;
  paymentSpaceId?: string;
  id: string;
  kind: TxKind;
  /** المبلغ بأصغر وحدة، دائماً موجب */
  amount: number;
  currency: Currency;
  accountId: string;
  /** للتحويل فقط: الحساب المستقبل */
  toAccountId?: string;
  /** للتحويل فقط: المبلغ الواصل بأصغر وحدة بعملة الحساب المستقبل */
  toAmount?: number;
  transferGroupId?: string;
  linkedTransferRole?: 'fx-difference' | 'fx-gain' | 'commission';
  affectsBalance?: boolean;
  transferFx?: { commissionMinor?: number; currency: Currency; referenceMinor: number; differenceMinor: number; rate: number; referenceRate: number };
  categoryId?: string;
  note?: string;
  /** ISO date */
  date: string;
  /**
   * لقطة سعر الصرف السائد لحظة تسجيل الحركة (لقطة مجمّدة).
   * الغرض: ألا تتغير أرقام التقارير التاريخية عند تحديث جدول الأسعار لاحقاً.
   * تُملأ تلقائياً في addTx لكل حركة بعملة أجنبية.
   */
  appliedRate?: AppliedRate;
  /** إيصال/فاتورة مرفقة مشفرة داخل مجلد التطبيق المعزول */
  receipt?: ReceiptRef;
  /**
   * تقسيم الحركة على عدة تصنيفات (اختياري). عند وجوده هو المصدر الوحيد لنسب
   * المصروف للتصنيفات، ومجموعه يساوي مبلغ الحركة بالضبط (يُتحقق منه بـBigInt).
   * غيابه = الحركة كلها على `categoryId`.
   */
  splits?: TxSplit[];
}

/** لقطة سعر الصرف المجمّدة مع الحركة */
export interface AppliedRate {
  /** كم ليرة تُدفع لشراء وحدة من العملة */
  buy: number;
  /** كم ليرة تُقبض عند بيع وحدة من العملة */
  sell: number;
  market: RateMarket;
  /** ISO وقت التقاط اللقطة */
  at: string;
}

/** مرجع إيصال مشفر محفوظ على الجهاز — الملف نفسه مشفر بمفتاح الجهاز */
export interface ReceiptRef {
  /** اسم الملف داخل مجلد الإيصالات (بلا مسار، بلا امتداد حقيقي) */
  fileName: string;
  /** نوع الصورة الأصلي بعد الضغط */
  mime: string;
  /** حجم البايت بعد الضغط وقبل التشفير */
  bytes: number;
  /** ISO وقت الإرفاق */
  addedAt: string;
}

/** نقطة واحدة في السجل التاريخي لأسعار الصرف */
export interface RatePoint {
  /** يوم الالتقاط YYYY-MM-DD (نقطة واحدة لكل عملة/سوق في اليوم) */
  day: string;
  currency: Currency;
  market: RateMarket;
  buy: number;
  sell: number;
  source?: string;
  /** ISO وقت الالتقاط الفعلي */
  at: string;
}

export type DebtDirection = 'owed' | 'owing';

export interface Debt {
  id: string;
  /** owed = لي عند الناس، owing = عليّ للناس */
  direction: DebtDirection;
  person: string;
  amount: number;
  /** المسدَّد بأصغر وحدة */
  paid: number;
  /** The payment account may belong to another workspace. */
  hasLinkedPayments?: boolean;
  currency: Currency;
  note?: string;
  date: string;
  /** تاريخ استحقاق اختياري (ISO) */
  dueDate?: string | null;
  /** ربط الدين بتذكير/موعد (اختياري) — يستخدمه محرّك التذكيرات */
  reminderId?: string;
  /** أرشفة دين منتهٍ بدل الحذف */
  archived?: boolean;
}

export interface Goal {
  id: string;
  name: string;
  target: number;
  saved: number;
  currency: Currency;
  note?: string;
}

export interface Category {
  id: string;
  name: string;
  kind: CategoryKind;
  color: string;
  emoji: string;
}

/** سعر عملة واحدة مقابل الليرة: شراء = كم ليرة تعطيها لشراء وحدة منها، بيع = كم ليرة تأخذ عند بيعها */
export interface RateQuote {
  buy: number;
  sell: number;
  updatedAt?: string;
  source?: string;
  /** يدوي = المستخدم أدخله بنفسه ولا يجيبه التحديث التلقائي */
  manual?: boolean;
}

/** أسعار عملة واحدة في السوقين */
export interface CurrencyRates {
  parallel: RateQuote;
  official: RateQuote;
}

export interface Settings {
  /**
   * 🎨 v3.9.2 — `system` افتراضي التثبيت الجديد: يتبع وضع الجهاز تلقائياً
   * (`useColorScheme`)، ويُطبَّق عالمياً على كل الشاشات والنوافذ. اختيار المستخدم
   * الصريح (`light`/`dark`) يُحفظ كما هو ولا يُغيَّر بأي ترحيل.
   */
  theme: ThemePreference;
  /** العملة الأساس للتجميع والتقارير — سوريا: الليرة السورية */
  baseCurrency: Currency;
  balancePrimary?: Currency;
  balanceSecondary?: Currency;
  pinLockEnabled?: boolean;
  biometricEnabled?: boolean;
  /** تفضيل وسيلة الفتح الحيوي — يُعتمد فقط مع تفعيل PIN والفتح الحيوي. */
  biometricPreference?: BiometricPreference;
  /** السوق المعتد للتحويل والتقارير */
  preferredMarket: RateMarket;
  /** جدول الأسعار: لكل عملة سعرا السوق السودا والرسمي مقابل الليرة */
  rates: Partial<Record<Currency, CurrencyRates>>;
  /** قفل التطبيق بالبصمة/الوجه مع قفل تلقائي بعد الغياب */
  lockEnabled?: boolean;
  /** إخفاء كل الأرقام (وضع العين) */
  hideAmounts?: boolean;
  /** اكتملت شاشة الترحيب الأولى */
  welcomed?: boolean;
  /** اسم المالك (اختياري، للترحيب) */
  userName?: string;
  /**
   * بطاقة أسعار الصرف في الرئيسية: مطويّة (true) أم متوسّعة (false)؟
   * الغياب = مطويّة (الافتراضي المطلوب)، فنسخ المستخدمين القدامى تفتح مطويّة
   * بلا أي ترحيل. `storage.ts` يدمج الإعدادات الخام كما هي فتبقى القيمة محفوظة،
   * ولا حاجة لتعديل `storage.ts` — يُستحسن فقط تطبيعها هناك مع بقية الحقول
   * المنطقية إن أضاف المنسّق السطر:
   *   `next.rateCardCollapsed = next.rateCardCollapsed !== false;`
   */
  rateCardCollapsed?: boolean;
  /**
   * 🧩 v3.9.2 — حالة الأقسام الثانوية القابلة للطيّ في الشاشة الرئيسية.
   *
   * المفتاح = معرّف القسم (`details`, `alerts` …)، والقيمة = مطويّ (true) أم متوسّع.
   * الغياب يعني «مطويّ» لكل قسم ثانوي (الافتراضي النظيف المرتّب)، فالنسخ القديمة
   * تفتح الشاشة الرئيسية مرتبة بلا أي ترحيل. الاختيار يُحفظ من زر الطيّ نفسه.
   */
  homeSectionsCollapsed?: Record<string, boolean>;
  /**
   * 🔒 v3.9.2 — مهلة القفل التلقائي: `immediate` | `30s` | `60s` | `5m`.
   *
   * الغياب = `immediate` (الافتراضي الآمن): أي خروج حقيقي من الواجهة يُنهي جلسة
   * التحقق، والعودة تُظهر شاشة القفل فوراً. المنطق كله في `src/lib/lock-guard.ts`
   * (`resolveAutoLockMs` / `normalizeAutoLockMode`) — لا شاشة تحسب مهلة يدوياً.
   */
  autoLockMode?: AutoLockMode;
  /**
   * 🈯 هل اختار المستخدم لغة التطبيق صراحةً في نافذة **أول تشغيل**؟
   *
   * الغرض: نافذة اختيار اللغة (العربية/English) تظهر **مرة واحدة فقط في عمر التثبيت**،
   * قبل أي تنقّل، ثم لا تعود أبداً — لا عند إعادة التشغيل ولا بعد تبديل المساحة.
   *
   * قيم الحقل ومعناها:
   *  - `false` = تثبيت جديد لم يختر لغته بعد (قيمة `defaultDB().settings`) → النافذة تظهر.
   *  - `true`  = تم الاختيار (أو مستخدم قديم رُقّي تلقائياً) → لا نافذة.
   *  - الغياب في نسخة محفوظة قديمة = مستخدم قائم سبق أن عمل بالتطبيق، فيُرقّى إلى
   *    `true` داخل `migrateSettings` كي لا تُقفل عليه شاشة جديدة عند التحديث.
   */
  hasChosenLanguage?: boolean;
}

export interface DB {
  ledgerSources?: string[];
  version: number;
  accounts: Account[];
  txs: Tx[];
  debts: Debt[];
  goals: Goal[];
  categories: Category[];
  budgets: Budget[];
  recurring: RecurringRule[];
  /** السجل التاريخي لأسعار الصرف — نقطة لكل عملة/سوق في اليوم (مقصوصة تلقائياً) */
  rateHistory: RatePoint[];
  settings: Settings;
}

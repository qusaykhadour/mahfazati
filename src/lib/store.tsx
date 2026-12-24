import { accountMembers, groupKey, putMovement } from './transfer-group';
import { hasAccountPayments, hasDebtPayments, isDebtPayment, preservesPayments } from './payment-integrity';
import { isLedgerLocked, lockLedger } from './ledger-commit';
import { hasPinSet } from './pin-access';
import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useColorScheme } from 'react-native';
import { defaultDB, saveDB, loadDB, setProfileScope, parseExternalLedger, purgeAll } from './storage';
import { preservePrivacySettings } from './privacy-settings';
import { bootstrap } from './boot';
import { deleteSpace, getActiveProfileId, listProfiles, setActiveProfileId } from './profiles';
import { planSpaceDelete, settleDatabaseAfterDelete } from './space-delete';
import { normalizeThemePreference, themeOf, type Theme } from './theme';
import type {
  Account,
  Budget,
  Category,
  DB,
  Debt,
  Goal,
  RecurringRule,
  Settings,
  ThemePreference,
  Tx,
} from './types';
import { todayISO } from './selectors';
import { assertMoneyMinor, snapshotRate } from './money';
import { appendRateHistory } from './rate-history';
import { clearCryptState } from './crypt';
import { clearAllReceipts, removeReceiptFile } from './receipts';
import { cancelPlannedNotifications } from './notifications';
import { hydrateLock, saveUserLock } from './user-lock';
import { autoSaveDB, getProfileScope, type AutoSaveError } from './storage';
import { restoreRows, runRule, withoutAccount } from './wallet-changes';
import { pushUndo, dismiss as dismissUndo } from '../context/UndoContext';
import { accountsWithOrder } from './account-reorder';
import { hapticTxSaved } from './haptics';
import { isLiveLedgerSupported } from './ledger-source';
import { purgeLiveLedgerSpace } from '../db/live-ledger';

export function newId(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

interface StoreValue {
  db: DB;
  ready: boolean;
  ledgerBlocked: boolean;
  autoSaveError?: AutoSaveError;
  retryAutoSave: () => void;
  /**
   * 🚪 v4.0.0 / Phase 4B-8 — هل استقرّت الحالة بعد آخر تحميل/تبديل مساحة؟
   *
   * `false` خلال أي انتقال (تبديل مساحة، حذف مساحة، إعادة تحميل) و`true` بعد أن
   * تُنشر الحالة النهائية. الشاشة الرئيسية لا توجّه إلى `/onboarding` إلا وهي
   * `true`، فلا تلتقط حالة وسطى (`welcomed: false` مؤقتاً) وتقفز إلى الترحيب.
   */
  bootReady: boolean;
  /** عدد ملفات المستخدمين على الجهاز — 1 أو أقل يعني بلا تعدد مستخدمين */
  profileCount: number;
  ownerId?: string | null;
  theme: Theme;
  /**
   * 🎨 v3.9.2 — `system` صار خياراً أول: يُحلّ إلى وضع الجهاز لحظة تلوّنه،
   * و`light`/`dark` اختيار صريح يُحفظ حرفياً.
   */
  setTheme: (theme: ThemePreference) => void;
  /** يضيف حركة ويعيد معرّفها — معرّف صريح اختياري لربط إيصال مشفّر قبل الحفظ */
  addTx: (input: Omit<Tx, 'id'>, id?: string) => string;
  updateTx: (id: string, patch: Partial<Tx>) => void;
  /**
   * يمسح كل بيانات المساحة الحالية. **لا يرمي أبداً**: أي فشل في المسح يعود
   * كنتيجة `{ ok: false, error }` كي تعرضه شاشة الإعدادات بأمان بدل رفض غير مُعالَج.
   */
  removeTx: (id: string) => void;
  addAccount: (input: Omit<Account, 'id'>) => void;
  updateAccount: (id: string, patch: Partial<Account>) => void;
  /**
   * إعادة ترتيب الحسابات النشطة فقط — v4.6.0 / M1.
   * تحديث وظيفي واحد على أحدث حالة للمساحة، مثل patch، دون replaceDB (فلا يُلغي التراجع).
   */
  reorderAccounts: (orderedActiveIds: string[]) => void;
  removeAccount: (id: string) => void;
  addDebt: (input: Omit<Debt, 'id'>) => void;
  updateDebt: (id: string, patch: Partial<Debt>) => void;
  removeDebt: (id: string) => void;
  addGoal: (input: Omit<Goal, 'id'>) => void;
  updateGoal: (id: string, patch: Partial<Goal>) => void;
  removeGoal: (id: string) => void;
  setAccountArchived: (id: string, archived: boolean) => void;
  setDebtArchived: (id: string, archived: boolean) => void;
  addBudget: (input: Omit<Budget, 'id'>) => void;
  removeBudget: (id: string) => void;
  addRecurring: (input: Omit<RecurringRule, 'id' | 'lastRun'>) => void;
  removeRecurring: (id: string) => void;
  runRecurring: (id: string) => void;
  addCategory: (input: Omit<Category, 'id'>) => void;
  removeCategory: (id: string) => { ok: true } | { ok: false; reason: 'used-in-splits' | 'blocked' };
  updateSettings: (patch: Partial<Settings>) => void;
  /**
   * 🔒 نسخة **منتظرة** من `updateSettings` (v3.7.2): تُطبّق التعديل وتكتبه على
   * القرص **قبل** أن تعود، فترمي إن فشلت الكتابة.
   *
   * سبب وجودها: الحفظ التلقائي يقع في `useEffect` بعد التصيير (غير مُنتظَر)، فلو
   * قُتل التطبيق في تلك النافذة الضيقة ضاع التعديل. الموضع الوحيد الذي لا يجوز أن
   * يضيع فيه هو علم «اختيار اللغة الأولى» (`hasChosenLanguage`) — لأن ضياعه يعني
   * عودة نافذة اللغة، وهو العطل الذي أُصلح في هذا الإصدار.
   */
  updateSettingsNow: (patch: Partial<Settings>) => Promise<void>;
  replaceDB: (next: DB) => void;
  switchProfile: (id: string, welcome?: Pick<Settings, 'welcomed'|'userName'>) => Promise<void>;
  reloadActiveProfile: () => Promise<void>;
  /**
   * 🗑️ حذف مساحة **ذرّياً**: يحدّث المساحة النشِطة والفهرس و`welcomed` دفعةً واحدة،
   * بلا لحظة وسطى ينشر فيها المتجر مخزوناً افتراضياً (انظر `src/lib/space-delete.ts`).
   * يعيد عدد المساحات المتبقية كي تقرّر الشاشة وحدها وجهة ما بعد الحذف.
   */
  deleteSpaceAtomic: (spaceId: string) => Promise<{ remaining: number }>;
  importFromText: (text: string) => void;
  resetAll: () => Promise<{ ok: boolean; error?: string }>;
  exportText: () => string;
}

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<DB>(defaultDB);
  const [ready, setReady] = useState(false);
  const [bootReady, setBootReady] = useState(false);
  const [ownerId, setOwnerId] = useState<string|null>(null);
  const [profileCount, setProfileCount] = useState(0);
  /**
   * 🎨 v3.9.2 — وضع النظام الحالي (فاتح/داكن). يقرأه `useColorScheme` من المنصّة
   * ويتحدّث فوراً عند تبديل المستخدم لسمة النظام، فيُطبَّق تفضيل `system` عالمياً
   * على كل الشاشات والنوافذ بلا إعادة تشغيل. `null` (منصّة لا توفّره) ⇒ الداكن.
   */
  const systemScheme = useColorScheme();
  // false بعد إقلاع فاشل (مخزون تالف بلا استعادة) — يمنع الحفظ التلقائي فوق المخزون
  const writableRef = useRef(true);
  const switchingProfileRef = useRef(false);
  const [ledgerBlocked, setLedgerBlocked] = useState(false);
  const [saveFailure, setSaveFailure] = useState<{ scope: string | null; error: AutoSaveError }>();
  const [retry, setRetry] = useState(0);
  const pendingSave = useRef<Promise<void>>(Promise.resolve());
  /**
   * 🔔 v4.6.0 / M3 — رجعة «حُفظت الحركة» لا تُطلق إلا بعد نجاح الالتزام الدائم
   * (SQLite الصفّي أو AsyncStorage حسب العلم). نتذكّر آخر مصفوفة حركات أُكِّدت
   * في الحفظ، وطلباً صريحاً من addTx/updateTx؛ فلا رجعة للتحميل الأول ولا للتراجع
   * ولا عند فشل الكتابة.
   */
  const txSaveRequested = useRef(false);
  const lastSavedTxBaseline = useRef<DB['txs'] | null>(null);
  const lastSaveScope = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await bootstrap();
        if (!alive) return;
        setLedgerBlocked(!res.ok);
        writableRef.current = res.ok;
        const loaded = await hydrateLock(res.db, getProfileScope());
        if (!alive) return;
        setOwnerId(loaded.owner);
        setDb(loaded.db);
        setProfileCount(res.profileCount);
      } finally {
        // الجاهزية تُضبط دائماً مهما حدث — لا شاشة بداية معلقة أبداً
        if (alive) {
          setReady(true);
          // 🚪 الحالة استقرّت بعد الإقلاع: التوجيه مسموح من الآن
          setBootReady(true);
        }
      }
    })().catch(() => {
      if (!alive) return;
      writableRef.current = false;
      lockLedger(getProfileScope());
      setLedgerBlocked(true);
      setDb(defaultDB());
      setBootReady(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  // الحفظ فقط بعد اكتمال الإقلاع وعندما يكون المخزون قابلاً للكتابة
  useEffect(() => {
    if (!ready || !writableRef.current || switchingProfileRef.current) return;
    const scope = getProfileScope();
    if (lastSaveScope.current !== scope) {
      lastSaveScope.current = scope;
      lastSavedTxBaseline.current = db.txs;
      txSaveRequested.current = false;
    }
    let current = true;
    // تسلسل الكتابات يمنع انتهاء حفظ قديم بعد حفظ أحدث. نتجاوز اللقطات المنتظرة التي استُبدلت.
    pendingSave.current = pendingSave.current.then(async () => {
      if (!current || getProfileScope() !== scope || !writableRef.current) return;
      const result = await autoSaveDB(db);
      if (current && getProfileScope() === scope) {
        if (result.ok && db.txs !== lastSavedTxBaseline.current) {
          const requested = txSaveRequested.current;
          lastSavedTxBaseline.current = db.txs;
          txSaveRequested.current = false;
          // بعد نجاح الالتزام الدائم فقط — web no-op وفشل الرجعة لا يعطل الحفظ
          if (requested) hapticTxSaved();
        }
        setSaveFailure(previous => {
          if (result.ok) return undefined;
          if (previous?.scope === scope && previous.error === result.error) return previous;
          return { scope, error: result.error };
        });
      }
    });
    return () => { current = false; };
  }, [db, ready, retry]);

  const value = useMemo<StoreValue>(() => {
    const ownerScope = getProfileScope();
    const inScope = () => !ledgerBlocked && writableRef.current && !isLedgerLocked(ownerScope) &&
      !switchingProfileRef.current && ownerScope === getProfileScope();
    const patch = (fn: (current: DB) => DB) => {
      // أي تعديل من المستخدم إجراء صريح — يُخوّل الكتابة حتى بعد إقلاع فاشل
      if (!inScope()) return;
      setDb(current => {
        if (!inScope()) return current;
        const next = fn(current);
        return preservesPayments(current, next) ? next : current;
      });
    };

    const reloadActiveProfile = async () => {
      dismissUndo();
      switchingProfileRef.current = true;
      writableRef.current = false;
      setBootReady(false);
      try {
        await pendingSave.current;
        const [storedId, profiles] = await Promise.all([getActiveProfileId(), listProfiles()]);
        /**
         * 🛡️ v4.0.0 / Phase 4B-8 — معرّف المساحة النشِطة لا يشير أبداً إلى
         * مساحة محذوفة.
         *
         * العطل الميداني: بعد حذف مساحة بقيت `activeProfileId` تحمل معرّفها في
         * التخزين، فيقرأ `loadDB` نطاقاً غير موجود فيعيد مخزوناً افتراضياً
         * (`welcomed: false`) — فيُوجَّه المستخدم إلى شاشة الترحيب كأنه أول
         * تشغيل وتضيع بياناته من أمامه. الحلّ: نتحقّق قبل أي قراءة، وإن كان
         * المعرّف غير موجود نبدّله **ذرّياً** إلى أول مساحة متبقية ونحفظه.
         * ولا نصعد إلى `/onboarding` إلا عندما تصبح القائمة فارغة فعلاً.
         */
        let profileId = storedId;
        if (profiles.length === 0) {
          profileId = null;
        } else if (!storedId || !profiles.some((profile) => profile.id === storedId)) {
          profileId = profiles[0].id;
          await setActiveProfileId(profileId);
        }
        const chosen = profiles.find(row=>row.id===profileId);
        if (chosen) {
          profileId = profiles.find(row=>row.userId===chosen.userId)!.id;
          if (profileId !== storedId) await setActiveProfileId(profileId);
        }
        setProfileScope(profileId);
        const result = await loadDB({ explicitReload: true });
        setLedgerBlocked(!result.ok);
        const hydrated = await hydrateLock(result.db,profileId);
        setOwnerId(hydrated.owner);
        setDb(hydrated.db);
        setProfileCount(profiles.length);
        writableRef.current = result.ok;
      } finally {
        switchingProfileRef.current = false;
        // 🚪 نُعلن استقرار الحالة بعد نشرها — لا توجيه قبل هذه اللحظة
        setBootReady(true);
      }
    };

    const switchProfile = async (id: string, welcome?: Pick<Settings, 'welcomed'|'userName'>) => {
      if (!inScope()) return;
      switchingProfileRef.current = true;
      setBootReady(false);
      const writable = writableRef.current;
      try {
        const profiles = await listProfiles();
        if (!profiles.some(profile => profile.id === id)) throw new Error('profile-not-found');
        await pendingSave.current;
        if (writable) await saveDB(db);
        await setActiveProfileId(id);
        await reloadActiveProfile();
      if (welcome && writableRef.current && getProfileScope() === id) {
        setDb(current=>({...current,settings:{...current.settings,...welcome}}));
      }
      } catch (error) {
        setProfileScope(ownerScope);
        writableRef.current = writable;
        if (ownerScope) await setActiveProfileId(ownerScope).catch(() => undefined);
        throw error;
      } finally {
        switchingProfileRef.current = false;
        setBootReady(true);
      }
    };

    /**
     * 🗑️ v4.0.0 / Phase 4B-8 — حذف مساحة في **انتقال حالة ذرّي واحد**.
     *
     * الخطوات كلها هنا (لا في الشاشة) لأن نشر الحالة بينها هو ما أنتج العطل:
     *   ١) قرار نقي واحد: من يبقى؟ ومن يصبح نشِطاً؟ (`planSpaceDelete`).
     *   ٢) تثبيت النطاق على المساحة الباقية **قبل** محو مفاتيح المحذوفة، فلا تُقرأ
     *      لحظة واحدة نطاقٌ محذوف.
     *   ٣) الحذف الفعلي (الفهرس + كل مفاتيح بيانات المساحة).
     *   ٤) قراءة مخزون الباقية، ثم **فرض `welcomed: true`** عليه ما دامت هناك مساحة.
     *   ٥) نشر واحد: `setDb` + `setProfileCount` + `bootReady` معاً.
     *
     * بذلك لا يوجد أي لحظة وسطى يكون فيها `db.settings.welcomed === false` مع بقاء
     * مساحة — وهي اللحظة التي كانت الشاشة الرئيسية تلتقطها فتقفز إلى `/onboarding`.
     */
    const deleteSpaceAtomic = async (spaceId: string): Promise<{ remaining: number }> => {
      dismissUndo();
      switchingProfileRef.current = true;
      writableRef.current = false;
      setBootReady(false);
      try {
        await pendingSave.current;
        const [storedId, profiles] = await Promise.all([getActiveProfileId(), listProfiles()]);
        const plan = planSpaceDelete(profiles, storedId, spaceId);

        // ٢) النطاق على الباقية أولاً (أو بلا نطاق إن لم تبقَ مساحة)
        setProfileScope(plan.nextActiveId);
        // ٣) الحذف: فهرس + مفاتيح البيانات
        await deleteSpace(spaceId);
        // إزالة صفوف الدفتر الصفّي لهذه المساحة (إن وُجدت) — لا تلمس مساحة أخرى.
        // ننتظر النسخ الخلفية أولاً كي لا يُعاد إنشاء مفاتيح بعد حذفها.
        try {
          const { flushLiveSecondaryBackups } = await import('./storage');
          await flushLiveSecondaryBackups();
        } catch {
          // أفضل جهد — الحذف لا يفشل بسبب نسخة خلفية
        }
        if (isLiveLedgerSupported()) {
          try {
            await purgeLiveLedgerSpace(spaceId);
          } catch {
            // فشل تنظيف SQLite لا يُبطل حذف المساحة (يبقى صفاً مشفّراً بلا مفتاح)
          }
        }
        if (plan.nextActiveId) await setActiveProfileId(plan.nextActiveId);

        // ٤) قراءة المخزون الناتج — وفرض علم الترحيب الصحيح من القرار لا من المخزون
        const loaded = plan.nextActiveId
          ? await loadDB()
          : { db: defaultDB(), ok: true };
        const nextDb = settleDatabaseAfterDelete(loaded.db, plan);

        // ٥) نشر واحد ذرّي
        writableRef.current = loaded.ok;
        setLedgerBlocked(!loaded.ok);
        const hydrated = await hydrateLock(nextDb,plan.nextActiveId);
        setOwnerId(hydrated.owner);
        setDb(hydrated.db);
        setProfileCount(plan.remainingCount);
        return { remaining: plan.remainingCount };
      } finally {
        switchingProfileRef.current = false;
        setBootReady(true);
      }
    };

    return {
      db,
      ready,
      ledgerBlocked,
      autoSaveError: saveFailure?.scope === ownerScope ? saveFailure.error : undefined,
      retryAutoSave: () => {
        if (inScope() && writableRef.current && saveFailure?.scope === ownerScope) {
          setRetry((attempt) => attempt + 1);
        }
      },
      bootReady,
      profileCount,
      ownerId,
      theme: themeOf(db.settings.theme, systemScheme),
      setTheme: (theme) =>
        patch((current) => ({
          ...current,
          settings: { ...current.settings, theme: normalizeThemePreference(theme) },
        })),

      addTx: (input, explicitId) => {
        const id = explicitId ?? newId('tx');
        if (isDebtPayment({ ...input, id })) throw Error('linked-debt-payment');
        // حارس صارم قبل أي كتابة: لا كسور ولا قيم خارج السقف تدخل المخزن.
        // النماذج تتحقق أصلاً بـparseAmount، فهذا الحارس خطّ دفاع أخير (يرمي RangeError).
        assertMoneyMinor(input.amount, `tx.amount:${id}`);
        if (input.toAmount !== undefined) assertMoneyMinor(input.toAmount, `tx.toAmount:${id}`);
        if (input.splits) {
          for (const split of input.splits) {
            assertMoneyMinor(split.amount, `tx.split.amount:${id}:${split.id}`);
          }
        }
        if (inScope()) txSaveRequested.current = true;
        patch((current) => {
          // لقطة سعر مجمّدة: أرقام التقارير القديمة لا تتغير بعد تحديث جدول الأسعار
          const tx: Tx = { ...input, id };
          const snapshot = input.appliedRate ?? snapshotRate(current.settings, input.currency);
          if (snapshot) tx.appliedRate = snapshot;
          else delete tx.appliedRate;
          return { ...current, txs: putMovement(current.txs,tx,current.settings,true) };
        });
        return id;
      },
      updateTx: (id, next) => {
        if (isDebtPayment(next) || (next.id !== undefined && next.id !== id)) return;
        // نفس حارس `addTx`: التعديل لا يمرّر مبلغاً كسرياً أو خارج السقف
        if (next.amount !== undefined) assertMoneyMinor(next.amount, `tx.amount:${id}`);
        if (next.toAmount !== undefined) assertMoneyMinor(next.toAmount, `tx.toAmount:${id}`);
        if (next.splits) {
          for (const split of next.splits) {
            assertMoneyMinor(split.amount, `tx.split.amount:${id}:${split.id}`);
          }
        }
        const target = db.txs.find((row) => row.id === id);
        if (target && !target.linkedTransferRole && !isDebtPayment(target) && inScope()) {
          txSaveRequested.current = true;
        }
        patch((current) => {
            const tx=current.txs.find(row=>row.id===id);
            if (!tx || tx.linkedTransferRole || isDebtPayment(tx)) return current;
            const merged: Tx = { ...tx, ...next };
            // تغيير العملة يبطل اللقطة القديمة — نلتقط سعراً جديداً
            if (next.currency && next.currency !== tx.currency) {
              const snapshot = snapshotRate(current.settings, next.currency);
              if (snapshot) merged.appliedRate = snapshot;
              else delete merged.appliedRate;
            }
            if ((next.toAccountId && next.toAccountId!==tx.toAccountId || next.currency && next.currency!==tx.currency) && !next.transferFx) delete merged.transferFx;
            return {...current,txs:putMovement(current.txs,merged,current.settings)};
        });
      },
      removeTx: (id) => {
        const parent = db.txs.find(row=>row.id===id)?.transferGroupId ?? id;
        const victim = db.txs.find((tx) => tx.id === parent);
        if (!victim || !inScope() || isDebtPayment(victim)) return;
        pushUndo({
          label: victim.note ?? victim.kind,
          onFinalize: () => { if (victim.receipt) void removeReceiptFile(victim.receipt, ownerScope); },
          restore: () => patch(current => ({...current,
            txs:restoreRows(current.txs,db.txs,row => groupKey(row) === parent)})),
        });
        patch((current) => ({ ...current, txs: current.txs.filter((tx) => groupKey(tx) !== parent) }));
      },

      addAccount: (input) =>
        patch((current) => ({
          ...current,
          accounts: [...current.accounts, { ...input, id: newId('acc') }],
        })),
      updateAccount: (id, next) =>
        patch((current) => ({
          ...current,
          accounts: current.accounts.map((a) => (a.id === id ? { ...a, ...next } : a)),
        })),
      reorderAccounts: (orderedActiveIds) =>
        patch((current) => {
          const accounts = accountsWithOrder(current.accounts, orderedActiveIds);
          return accounts === current.accounts ? current : { ...current, accounts: accounts as Account[] };
        }),
      removeAccount: (id) => {
        const account = db.accounts.find(a => a.id === id);
        if (!account || !inScope() || hasAccountPayments(db, id)) return;
        const related = accountMembers(db.txs,id);
        pushUndo({
          label: account.name,
          onFinalize: () => {
            for (const tx of db.txs) if (related(tx) && tx.receipt) void removeReceiptFile(tx.receipt, ownerScope);
          },
          restore: () => patch(current => ({
            ...current,
            accounts: restoreRows(current.accounts,db.accounts,a => a.id === id),
            recurring: restoreRows(current.recurring,db.recurring,rule => rule.accountId === id),
            txs: restoreRows(current.txs,db.txs,related),
          })),
        });
        patch(current => withoutAccount(current,id));
      },
      addDebt: (input) =>
        patch((current) => ({
          ...current,
          debts: [{ ...input, id: newId('debt') }, ...current.debts],
        })),
      updateDebt: (id, next) =>
        patch((current) => ({
          ...current,
          debts: current.debts.map((d) => (d.id === id ? { ...d, ...next } : d)),
        })),
      removeDebt: (id) => {
        const person = db.debts.find((d) => d.id === id)?.person ?? id;
        if (!inScope() || hasDebtPayments(db, id)) return;
        pushUndo({
          label: person,
          restore: () => patch(current => ({...current,
            debts: restoreRows(current.debts,db.debts,d => d.id === id)})),
        });
        patch((current) => ({ ...current, debts: current.debts.filter((d) => d.id !== id) }));
      },

      addGoal: (input) =>
        patch((current) => ({
          ...current,
          goals: [{ ...input, id: newId('goal') }, ...current.goals],
        })),
      updateGoal: (id, next) =>
        patch((current) => ({
          ...current,
          goals: current.goals.map((g) => (g.id === id ? { ...g, ...next } : g)),
        })),
      removeGoal: (id) =>
        patch((current) => ({ ...current, goals: current.goals.filter((g) => g.id !== id) })),

      setAccountArchived: (id, archived) =>
        patch((current) => ({
          ...current,
          accounts: current.accounts.map((a) => (a.id === id ? { ...a, archived } : a)),
        })),
      setDebtArchived: (id, archived) =>
        patch((current) => ({
          ...current,
          debts: current.debts.map((d) => (d.id === id ? { ...d, archived } : d)),
        })),

      addBudget: (input) =>
        patch((current) => ({
          ...current,
          budgets: [
            // سقف واحد لكل تصنيف/شهر — الاستبدال صامت
            ...current.budgets.filter((b) => !(b.categoryId === input.categoryId && b.month === input.month)),
            { ...input, id: newId('bud') },
          ],
        })),
      removeBudget: (id) =>
        patch((current) => ({ ...current, budgets: current.budgets.filter((b) => b.id !== id) })),

      addRecurring: (input) =>
        patch((current) => ({
          ...current,
          recurring: [...current.recurring, { ...input, id: newId('rec'), lastRun: null }],
        })),
      removeRecurring: (id) =>
        patch((current) => ({ ...current, recurring: current.recurring.filter((r) => r.id !== id) })),
      runRecurring: (id) => {
        const today = todayISO();
        const txId = newId('tx');
        patch(current => runRule(current,id,today,txId));
      },
      addCategory: (input) =>
        patch((current) => ({
          ...current,
          categories: [...current.categories, { ...input, id: newId('cat') }],
        })),
      removeCategory: (id) => {
        if (!inScope()) return { ok: false, reason: 'blocked' };
        if (db.txs.some((tx) => tx.splits?.some((split) => split.categoryId === id))) {
          return { ok: false, reason: 'used-in-splits' };
        }
        patch((current) => {
          if (current.txs.some((tx) => tx.splits?.some((split) => split.categoryId === id))) {
            return current;
          }
          return {
            ...current,
            categories: current.categories.filter((c) => c.id !== id),
            budgets: current.budgets.filter((b) => b.categoryId !== id),
            txs: current.txs.map((tx) =>
              tx.categoryId === id ? { ...tx, categoryId: undefined } : tx
            ),
          };
        });
        return { ok: true };
      },

      updateSettings: (next) => {
        if (!inScope()) return;
        // Enabling requires the awaited PIN check and durable path in updateSettingsNow.
        if (next.lockEnabled === true) throw Error('use-verified-lock-activation');
        if (ownerId && ('lockEnabled' in next || 'autoLockMode' in next)) {
          void saveUserLock(ownerId,{...db.settings,...next}).catch(() => {
            patch(current => ({...current,settings:{...current.settings,lockEnabled:true,autoLockMode:'immediate'}}));
          });
        }
        patch((current) => {
          const settings = { ...current.settings, ...next };
          // أي كتابة على جدول الأسعار تُسجَّل في السجل التاريخي (نقطة لكل عملة/سوق في اليوم)
          const rateHistory = next.rates
            ? appendRateHistory(current.rateHistory, next.rates)
            : current.rateHistory;
          return { ...current, settings, rateHistory };
        });
      },

      /**
       * حفظ منتظر: الكتابة على القرص أولاً، ثم حالة الذاكرة.
       * الترتيب مقصود: لو فشلت الكتابة لا تتغيّر الحالة، فلا تُغلق الواجهة على
       * وعدٍ لم يُنفَّذ — والمستدعي (نافذة اللغة) يعرض الخطأ ويُبقي النافذة.
       */
      updateSettingsNow: async (next) => {
        if (!inScope()) return;
        if (next.lockEnabled === true && !(await hasPinSet())) throw Error('pin-required');
        if (!inScope()) return;
        const settings = { ...db.settings, ...next };
        const rateHistory = next.rates
          ? appendRateHistory(db.rateHistory, next.rates)
          : db.rateHistory;
        if (ownerId && ('lockEnabled' in next || 'autoLockMode' in next)) {
          await saveUserLock(ownerId,settings);
          if (!inScope()) return;
        }
        await pendingSave.current;
        if (!inScope()) return;
        await saveDB({ ...db, settings, rateHistory });
        patch((current) => {
          const mergedSettings = { ...current.settings, ...next };
          const mergedHistory = next.rates
            ? appendRateHistory(current.rateHistory, next.rates)
            : current.rateHistory;
          return { ...current, settings: mergedSettings, rateHistory: mergedHistory };
        });
      },

      replaceDB: (next) => {
        if (!inScope() || !preservesPayments(db, next)) return;
        dismissUndo();
        patch(() => ({ ...next, version: 2 }));
      },

      switchProfile,
      reloadActiveProfile,
      deleteSpaceAtomic,

      importFromText: (text) => {
        if (!inScope()) return;
        const imported = parseExternalLedger(text);
        patch(current => ({ ...imported, settings: preservePrivacySettings(current.settings, imported.settings) }));
      },

      resetAll: async () => {
        // ترتيب مقصود: منع أي كتابة أثناء المسح، ثم مسح المخزون والملفات والتنبيهات،
        // ثم تصفير نطاق الشخصية والمفاتيح في الذاكرة وعدّاد الشخصيات.
        // العقد: لا رفض غير مُعالَج — النتيجة تعود للواجهة دائماً.
        dismissUndo();
      switchingProfileRef.current = true;
        writableRef.current = false;
        let failure: string | null = null;
        try {
          await pendingSave.current;
          await purgeAll();
          await clearAllReceipts();
          await cancelPlannedNotifications();
          // لا نترك أي بقايا في الذاكرة: نطاق الشخصية + مفاتيح التشفير المشتقة
          setProfileScope(null);
        setOwnerId(null);
          clearCryptState();
          setProfileCount(0);
        } catch (error) {
          // فشل المسح لا يُسقط الشاشة: نُبقي البيانات كما هي ونعيد سبب الفشل نصاً
          failure = error instanceof Error ? error.message : String(error);
        } finally {
          switchingProfileRef.current = false;
          // الكتابة تُفتح فقط بعد نجاح المسح — وإلا فقد نكتب قاعدة فارغة فوق بقايا فاشلة
          writableRef.current = failure === null;
        }
        if (failure !== null) return { ok: false, error: failure };
        setDb(defaultDB());
        return { ok: true };
      },

      exportText: () => JSON.stringify(db, null, 2),
    };
  }, [db, ready, bootReady, profileCount, systemScheme, ownerId, saveFailure, ledgerBlocked]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const value = useContext(StoreContext);
  if (!value) throw new Error('useStore must be used inside StoreProvider');
  return value;
}

export function nowISO(): string {
  return todayISO();
}

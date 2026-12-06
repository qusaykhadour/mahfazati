import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { defaultDB, saveDB, loadDB, setProfileScope, parseImportedDB, purgeAll } from './storage';
import { bootstrap } from './boot';
import { getActiveProfileId, listProfiles, setActiveProfileId } from './profiles';
import { themeOf, type Theme } from './theme';
import type { Account, Budget, Category, DB, Debt, Goal, RecurringRule, Settings, Tx } from './types';
import { todayISO } from './selectors';

export function newId(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

interface StoreValue {
  db: DB;
  ready: boolean;
  /** عدد ملفات المستخدمين على الجهاز — 1 أو أقل يعني بلا تعدد مستخدمين */
  profileCount: number;
  theme: Theme;
  setTheme: (theme: 'light' | 'dark') => void;
  addTx: (input: Omit<Tx, 'id'>) => void;
  updateTx: (id: string, patch: Partial<Tx>) => void;
  removeTx: (id: string) => void;
  addAccount: (input: Omit<Account, 'id'>) => void;
  updateAccount: (id: string, patch: Partial<Account>) => void;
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
  removeCategory: (id: string) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  replaceDB: (next: DB) => void;
  switchProfile: (id: string) => Promise<void>;
  reloadActiveProfile: () => Promise<void>;
  importFromText: (text: string) => void;
  resetAll: () => Promise<void>;
  exportText: () => string;
}

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [db, setDb] = useState<DB>(defaultDB);
  const [ready, setReady] = useState(false);
  const [profileCount, setProfileCount] = useState(0);
  // false بعد إقلاع فاشل (مخزون تالف بلا استعادة) — يمنع الحفظ التلقائي فوق المخزون
  const writableRef = useRef(true);
  const switchingProfileRef = useRef(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await bootstrap();
        if (!alive) return;
        writableRef.current = res.ok;
        setDb(res.db);
        setProfileCount(res.profileCount);
      } finally {
        // الجاهزية تُضبط دائماً مهما حدث — لا شاشة بداية معلقة أبداً
        if (alive) setReady(true);
      }
    })().catch(() => {
      if (!alive) return;
      writableRef.current = true;
      setDb(defaultDB());
    });
    return () => {
      alive = false;
    };
  }, []);

  // الحفظ فقط بعد اكتمال الإقلاع وعندما يكون المخزون قابلاً للكتابة
  useEffect(() => {
    if (!ready || !writableRef.current || switchingProfileRef.current) return;
    saveDB(db).catch(() => {});
  }, [db, ready]);

  const value = useMemo<StoreValue>(() => {
    const patch = (fn: (current: DB) => DB) => {
      // أي تعديل من المستخدم إجراء صريح — يُخوّل الكتابة حتى بعد إقلاع فاشل
      writableRef.current = true;
      setDb((current) => fn(current));
    };

    const reloadActiveProfile = async () => {
      switchingProfileRef.current = true;
      writableRef.current = false;
      try {
        const [profileId, profiles] = await Promise.all([getActiveProfileId(), listProfiles()]);
        setProfileScope(profileId);
        const result = await loadDB();
        setDb(result.db);
        setProfileCount(profiles.length);
        writableRef.current = result.ok;
      } finally {
        switchingProfileRef.current = false;
      }
    };

    const switchProfile = async (id: string) => {
      const profiles = await listProfiles();
      if (!profiles.some((profile) => profile.id === id)) {
        throw new Error('الشخصية المطلوبة غير موجودة');
      }
      await saveDB(db);
      switchingProfileRef.current = true;
      writableRef.current = false;
      try {
        setProfileScope(id);
        await setActiveProfileId(id);
        await reloadActiveProfile();
      } finally {
        switchingProfileRef.current = false;
      }
    };

    return {
      db,
      ready,
      profileCount,
      theme: themeOf(db.settings.theme),
      setTheme: (theme) =>
        patch((current) => ({ ...current, settings: { ...current.settings, theme } })),

      addTx: (input) =>
        patch((current) => ({ ...current, txs: [{ ...input, id: newId('tx') }, ...current.txs] })),
      updateTx: (id, next) =>
        patch((current) => ({
          ...current,
          txs: current.txs.map((tx) => (tx.id === id ? { ...tx, ...next } : tx)),
        })),
      removeTx: (id) =>
        patch((current) => ({ ...current, txs: current.txs.filter((tx) => tx.id !== id) })),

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
      removeAccount: (id) =>
        patch((current) => ({
          ...current,
          accounts: current.accounts.filter((a) => a.id !== id),
          txs: current.txs.filter((tx) => tx.accountId !== id && tx.toAccountId !== id),
        })),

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
      removeDebt: (id) =>
        patch((current) => ({ ...current, debts: current.debts.filter((d) => d.id !== id) })),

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
      runRecurring: (id) =>
        patch((current) => {
          const rule = current.recurring.find((r) => r.id === id);
          if (!rule) return current;
          const today = todayISO();
          // الحركة تُضاف بأقل وحدة بعملة الحساب، وأيضاً نسخة today بتاريخ اليوم
          const tx: Tx = {
            id: newId('tx'),
            kind: rule.kind,
            amount: rule.amount,
            currency: rule.currency,
            accountId: rule.accountId,
            categoryId: rule.categoryId,
            note: rule.note ?? rule.name,
            date: today,
          };
          return {
            ...current,
            txs: [tx, ...current.txs],
            recurring: current.recurring.map((r) => (r.id === id ? { ...r, lastRun: today } : r)),
          };
        }),

      addCategory: (input) =>
        patch((current) => ({
          ...current,
          categories: [...current.categories, { ...input, id: newId('cat') }],
        })),
      removeCategory: (id) =>
        patch((current) => ({
          ...current,
          categories: current.categories.filter((c) => c.id !== id),
          txs: current.txs.map((tx) =>
            tx.categoryId === id ? { ...tx, categoryId: undefined } : tx
          ),
        })),

      updateSettings: (next) =>
        patch((current) => ({ ...current, settings: { ...current.settings, ...next } })),

      replaceDB: (next) => {
        writableRef.current = true;
        setDb({ ...next, version: 2 });
      },

      switchProfile,
      reloadActiveProfile,

      importFromText: (text) => {
        writableRef.current = true;
        setDb(parseImportedDB(text));
      },

      resetAll: async () => {
        await purgeAll();
        writableRef.current = true;
        setDb(defaultDB());
      },

      exportText: () => JSON.stringify(db, null, 2),
    };
  }, [db, ready]);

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

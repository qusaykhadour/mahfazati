/**
 * تبويبات الشريط السفلي — بيانات نقية قابلة للاختبار.
 *
 * ملاحظة مقصودة: «الإعدادات» ليست هنا. أيقونة الترس ⚙️ في الشريط العلوي تفتح
 * نفس الشاشة، ووجودها في المكانين تكرار يربك المستخدم ويستهلك مساحة التبويبات.
 *
 * 🔷 v4.0.0 / Phase 4A-2 — الترتيب الرسمي الخمسة (هاتف + Rail التابلت):
 *   الرئيسية · الحركات · الحسابات · الديون · التقارير
 *
 * «المدخرات» (`/savings`) خرجت من شريط التنقّل لأن قسمها صار **مدمجاً داخل شاشة
 * الحسابات** (`src/app/accounts.tsx`)، والتبويب الفارغ الذي يفتح شاشة فرعية كان
 * يزاحم «الحركات» — وهي مركز العمل اليومي في التطبيق. المسار `/savings` يبقى
 * عاملاً كمسار احتياطي (Deep Link/اختصار)، فلا ينكسر أي رابط داخلي أو خارجي.
 */
export interface TabItem {
  route: string;
  key: string;
  emoji: string;
}

export const TAB_ITEMS: readonly TabItem[] = [
  { route: '/', key: 'tab.home', emoji: '🏠' },
  { route: '/transactions', key: 'tab.transactions', emoji: '🧾' },
  { route: '/accounts', key: 'tab.accounts', emoji: '💳' },
  { route: '/debts', key: 'tab.debts', emoji: '🤝' },
  { route: '/reports', key: 'tab.reports', emoji: '📊' },
] as const;

/**
 * تبويبات الشريط السفلي — بيانات نقية قابلة للاختبار.
 *
 * ملاحظة مقصودة: «الإعدادات» ليست هنا. أيقونة الترس ⚙️ في الشريط العلوي تفتح
 * نفس الشاشة، ووجودها في المكانين تكرار يربك المستخدم ويستهلك مساحة التبويبات.
 */
export interface TabItem {
  route: string;
  key: string;
  emoji: string;
}

export const TAB_ITEMS: readonly TabItem[] = [
  { route: '/', key: 'tab.home', emoji: '🏠' },
  { route: '/accounts', key: 'tab.accounts', emoji: '💳' },
  { route: '/debts', key: 'tab.debts', emoji: '🤝' },
  { route: '/savings', key: 'tab.savings', emoji: '🎯' },
  { route: '/reports', key: 'tab.reports', emoji: '📊' },
] as const;

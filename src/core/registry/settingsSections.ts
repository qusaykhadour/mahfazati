/**
 * سجل أقسام الإعدادات (Settings Sections Registry) — WS-0
 *
 * يربط كل ميزة بقسم إعداداتها الخاص، مع علم تفعيل وترتيب عرض.
 */

import { SettingsSectionDescriptor } from '../contracts';

const sections = new Map<string, SettingsSectionDescriptor>();

/** يسجل قسم إعدادات */
export function registerSettingsSection(descriptor: SettingsSectionDescriptor): void {
  if (sections.has(descriptor.id)) {
    throw new Error(`settings-section-duplicate: ${descriptor.id}`);
  }
  sections.set(descriptor.id, descriptor);
}

/** يحصل على قسم إعدادات بالمعرف */
export function getSettingsSection(id: string): SettingsSectionDescriptor | undefined {
  return sections.get(id);
}

/** يحصل على جميع أقسام الإعدادات مرتبة حسب `order` */
export function getAllSettingsSections(): SettingsSectionDescriptor[] {
  return Array.from(sections.values()).sort((a, b) => a.order - b.order);
}

/** يحصل على الأقسام المفعّلة فقط (حسب أعلام الميزات) */
export function getEnabledSettingsSections(flags: Record<string, boolean>): SettingsSectionDescriptor[] {
  return getAllSettingsSections().filter((s) => flags[s.featureFlag] ?? true);
}

/** للاختبارات فقط: إعادة الضبط */
export function __resetSettingsSectionsForTests(): void {
  sections.clear();
}
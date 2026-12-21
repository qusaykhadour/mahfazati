import { AppIcon, resolveAppIconName } from './AppIcon';
// Copyright © 2026 Qusay Khadour. All Rights Reserved.
/**
 * 🧩 `CollapsibleSection` — بطاقة قابلة للطيّ في الشاشة الرئيسية (v3.9.2).
 *
 * الغرض: تخفيف زحمة `Dashboard`. تبقى البطاقات الجوهرية (صافي الثروة والرصيد،
 * الإجراءات السريعة، الملخّص الشهري) ظاهرة دائماً، وتنتقل الأقسام الثانوية
 * (التحليلات، تنبيهات الديون، صافي الديون، المتكررة) إلى أقسام مطويّة افتراضياً
 * بترويسة واحدة واضحة لكل قسم.
 *
 * العقد:
 *  - الترويسة كلها زر واحد: `accessibilityRole="button"` + `accessibilityState={{ expanded }}`
 *    + هدف لمس ≥ 48dp + سهم يدور بزاوية (يعمل في RTL وLTR بلا محرف مقلوب).
 *  - الحالة تُمرَّر من الشاشة (`collapsed`) وهي محفوظة في `settings.homeSectionsCollapsed`
 *    — لا حالة داخلية، فلا يختلف ما يراه المستخدم عن ما حُفظ.
 *  - الطيّ لا يفكّك المحتوى: البطاقة تُركَّب دائماً و`display: 'none'` تُخفيه. السبب:
 *    تفكيك المكوّنات عند كل طيّ يُعيد حسابات `BigInt` والرسوم المتراكمة؛ الإخفاء
 *    يحفظ الأداء والحالة معاً.
 */
import React from 'react';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from './AppText';
import { Card, IconTile, useAppLayout, useTheme } from './ui';

export interface CollapsibleSectionProps {
  /** معرّف ثابت للقسم — مفتاح الحفظ في الإعدادات */
  id: string;
  title: string;
  /** أيقونة السياق (إيموجي) */
  icon?: string;
  /** سطر ملخّص يظهر في الترويسة (يبقى مرئياً عند الطيّ) */
  summary?: string;
  collapsed: boolean;
  onToggle: () => void;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function CollapsibleSection({
  id,
  title,
  icon,
  summary,
  collapsed,
  onToggle,
  children,
  style,
}: CollapsibleSectionProps): React.JSX.Element {
  const theme = useTheme();
  const { rowStyle, textStyle } = useAppLayout();
  const contentId = `collapsible-${id}`;
  /**
   * 🔒 v3.9.3 — نقرة واحدة = تبديل واحد.
   *
   * العطل الميداني (لقطات ar-phone-light 132–136 وen-phone-dark 86–88): الترويسة
   * أحياناً «لا تفتح». السبب المرجَّح أن نقرتين متقاربتين (أو إعادة إرسال اللمسة بعد
   * تمرير بسيط) تُنفّذ `onToggle` مرتين، فالحالة تُحفظ ثم تُعاد إلى ما كانت عليه
   * فيرى المستخدم بطاقة «لا تتغيّر». الحارس يحوّل أي نقرتين خلال ٣٥٠ مللي إلى نقرة واحدة.
   */
  const lastToggleRef = React.useRef(0);
  const handleToggle = React.useCallback(() => {
    const now = Date.now();
    if (now - lastToggleRef.current < 350) return;
    lastToggleRef.current = now;
    onToggle();
  }, [onToggle]);

  return (
    <Card style={[{ gap: 0, padding: 0, borderRadius: 18, borderWidth: 1, overflow: 'hidden' }, style]}>
      <Pressable
        onPress={handleToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: !collapsed }}
        aria-expanded={!collapsed}
        accessibilityHint={title}
        // هدف لمس أوسع عمودياً بلا تغيير الشكل: الترويسة قد تقع قرب شريط الإيماءات
        hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
        style={({ pressed }) => ({
          ...rowStyle,
          alignItems: 'center',
          gap: 8,
          minHeight: 66,
          paddingVertical: 9,
          paddingHorizontal: 14,
          backgroundColor: collapsed ? theme.card : theme.primarySoft,
          borderTopLeftRadius: 15, borderTopRightRadius: 15,
          borderBottomLeftRadius: collapsed ? 15 : 0, borderBottomRightRadius: collapsed ? 15 : 0,
          opacity: pressed ? 0.72 : 1,
        })}
      >
        {icon ? (
          <IconTile name={resolveAppIconName(icon)} section={icon} />
        ) : null}
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={[textStyle, { color: theme.text, fontWeight: '600', fontSize: 15 }]}>
            {title}
          </Text>
          {summary ? (
            <Text
              style={[textStyle, { color: theme.muted, fontSize: 13, lineHeight: 20 },
                summary.startsWith('SQLite') && {direction:'ltr', writingDirection:'ltr'}]}
            >
              {summary}
            </Text>
          ) : null}
        </View>
        <AppIcon name={collapsed ? "chevron-down" : "chevron-up"} color={theme.muted} size={18} />
      </Pressable>

      <View
        nativeID={contentId}
        style={{ gap: 14, padding: 14, display: collapsed ? 'none' : 'flex' }}
      >
        {children}
      </View>
    </Card>
  );
}

export default CollapsibleSection;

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
import { Pressable, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Card, useAppLayout, useTheme } from './ui';
import { radius, touch } from '../theme/design-tokens';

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
    <Card style={[{ gap: 8 }, style]}>
      <Pressable
        onPress={handleToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: !collapsed }}
        accessibilityHint={title}
        // هدف لمس أوسع عمودياً بلا تغيير الشكل: الترويسة قد تقع قرب شريط الإيماءات
        hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
        style={({ pressed }) => ({
          ...rowStyle,
          alignItems: 'center',
          gap: 8,
          minHeight: touch.min,
          paddingVertical: 6,
          paddingHorizontal: 2,
          borderRadius: radius.input,
          opacity: pressed ? 0.72 : 1,
        })}
      >
        {icon ? (
          <Text style={{ fontSize: 16, textAlign: 'center' }}>{icon}</Text>
        ) : null}
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[textStyle, { color: theme.text, fontWeight: '800', fontSize: 13 }]}>
            {title}
          </Text>
          {summary ? (
            <Text
              numberOfLines={1}
              style={[textStyle, { color: theme.muted, fontSize: 11 }]}
            >
              {summary}
            </Text>
          ) : null}
        </View>
        {/* السهم يدور بدل تبديل المحرف — يبقى منطقياً في الاتجاهين */}
        <Text
          style={{
            color: theme.muted,
            fontSize: 12,
            fontWeight: '900',
            textAlign: 'center',
            transform: [{ rotate: collapsed ? '0deg' : '180deg' }],
          }}
        >
          ▾
        </Text>
      </Pressable>

      <View
        nativeID={contentId}
        style={{ gap: 8, display: collapsed ? 'none' : 'flex' }}
      >
        {children}
      </View>
    </Card>
  );
}

export default CollapsibleSection;

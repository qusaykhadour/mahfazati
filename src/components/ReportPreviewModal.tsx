import { SheetHandle } from './SheetHandle';
import { AppIcon } from './AppIcon';
// Copyright © 2026 Qusay Khadour. All Rights Reserved.
/**
 * 👁️ `ReportPreviewModal` — معاينة التقرير قبل المشاركة (v3.9.1).
 *
 * العطل الذي أُصلح: الضغط على «تقرير/تصدير» كان يفتح **نافذة المشاركة النظامية
 * مباشرة** قبل أن يرى المستخدم ما يخرج من جهازه. الآن:
 *   ١) تُفتح هذه النافذة أولاً بمعاينة منظّمة لما سيُشارك (عناوين وأرقام كما في PDF).
 *   ٢) زر **«مشاركة»** صريح يستدعي المشاركة بإرادة المستخدم ثم يُغلِق.
 *   ٣) زر **«إغلاق»** يخرج بلا أي مشاركة.
 * لا مشاركة تلقائية في أي مسار. ومع `hideAmounts` تُقنَّع كل الأرقام في المعاينة
 * (وفوقها تنبيه) قبل أي خروج للملف.
 *
 * الهوية: Royal Emerald / Royal Ivory من `useTheme()` فقط، والعربية/الإنجليزية من
 * `useI18n()`، وكل الأزرار بأهداف لمس ≥ 48dp. لا تبعية جديدة: `Modal` من RN.
 */
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Modal } from './AppModal';
import { Text } from './AppText';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Btn, SoftButton, useAppLayout, useTheme } from './ui';
import { useI18n } from '../lib/i18n';
import { htmlToPreviewLines, maskAmountsInText, textToPreviewLines } from '../lib/report-preview';
import { useCloseOnAppStateLoss } from '../lib/app-state-close';
import { borderWidth, elevationFor, jadeHeader, radius, spacing, touch } from '../theme/design-tokens';

const previewAction = { flex: 1, minWidth: touch.min, minHeight: touch.min };

export interface ReportPreviewModalProps {
  visible: boolean;
  /** عنوان التقرير (كشف شهر/سند حركة/كشف ديون) */
  title: string;
  /** محتوى التقرير (HTML نفسه الذي سيُكتب في الملف) */
  html: string;
  /**
   * نص خام للمعاينة بدل HTML (v3.9.2) — يستعمله تصدير CSV الذي لا HTML له.
   * عند تمريره تُعرض أسطره هي، وتُهمَل `html`.
   */
  previewText?: string;
  /** تنفيذ المشاركة صراحةً — true = نجحت. يُستدعى من زر «مشاركة» وحده */
  onShare: () => Promise<boolean>;
  /** إغلاق بلا مشاركة */
  onClose: () => void;
  /** تنبيه إخفاء المبالغ + تقنيع الأرقام في المعاينة */
  hideAmounts?: boolean;
  /** سطر ملخّص اختياري (فترة/عملة/سعر الصرف) */
  summary?: string;
  /** تسمية زر الإجراء الأساسي (افتراضياً «مشاركة») — «حفظ» في مسارات الحفظ الهادئ */
  actionLabel?: string;
  /** أيقونة زر الإجراء الأساسي (افتراضياً 📤) */
  actionIcon?: string;
  /** تسمية زر الإغلاق (افتراضياً «إغلاق») */
  closeLabel?: string;
}

export function ReportPreviewModal({
  visible,
  title,
  html,
  previewText,
  onShare,
  onClose,
  hideAmounts = false,
  summary,
  actionLabel,
  actionIcon = 'share2',
  closeLabel,
}: ReportPreviewModalProps): React.JSX.Element {
  const theme = useTheme();
  const { rowStyle, textStyle } = useAppLayout();
  const { t } = useI18n();
  const insets = useSafeAreaInsets();
  const [sharing, setSharing] = React.useState(false);
  const [error, setError] = React.useState('');
  const displayedTitle = hideAmounts ? maskAmountsInText(title) : title;
  const displayedSummary = hideAmounts && summary ? maskAmountsInText(summary) : summary;

  const lines = React.useMemo(
    () =>
      typeof previewText === 'string'
        ? textToPreviewLines(previewText, { hideAmounts })
        : htmlToPreviewLines(html, { hideAmounts }),
    [html, previewText, hideAmounts]
  );

  /**
   * 🪟 v3.9.2 — لا تبقى النافذة (نافذة أصلية منفصلة) فوق شاشة القفل بعد عودة
   * التطبيق من الخلفية: الإغلاق هنا يمنع تجميد السطح (`NO_SURFACE`) ويكشف معاينة
   * مالية فوق بوابة القفل.
   */
  useCloseOnAppStateLoss(() => {
    if (sharing) return;
    onClose();
  }, visible);

  const share = () => {
    if (sharing) return;
    setSharing(true);
    setError('');
    void (async () => {
      try {
        const ok = await onShare();
        if (!ok) {
          setError(t('pdf.failed'));
          return;
        }
        onClose();
      } catch {
        // لا نُغلق على فشل: يبقى التقرير معروضاً كي يُعاد المحاولة
        setError(t('pdf.failed'));
      } finally {
        setSharing(false);
      }
    })();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View
        style={{
          flex: 1,
          backgroundColor: 'rgba(0,0,0,0.55)',
          justifyContent: 'flex-end',
          paddingTop: insets.top + spacing[4],
        }}
      >
        <View
          style={{
            width: '100%',
            maxWidth: 540,
            alignSelf: 'center',
            backgroundColor: theme.card,
            borderTopLeftRadius: radius.modal,
            borderTopRightRadius: radius.modal,
            borderWidth: 1, ...elevationFor(theme.name),
            borderColor: theme.border,
            padding: 20,
            paddingBottom: insets.bottom + spacing[4],
            maxHeight: '92%',
            gap: spacing[3],
          }}
        >
          <SheetHandle />
          <View style={[rowStyle, { alignItems: 'center', gap: spacing[2] }]}>
            <AppIcon name="file-text" color={theme.primary} size={22} />
            <Text
              style={[
                textStyle,
                { flex: 1, color: theme.text, fontSize: 22, fontWeight: '600' },
              ]}
              numberOfLines={2}
            >
              {displayedTitle}
            </Text>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={closeLabel ?? t('reportPreview.close')}
              style={({ pressed }) => ({
                width: touch.min, height: touch.min, flexShrink: 0,
                alignItems: 'center', justifyContent: 'center',
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <View style={jadeHeader}>
                <AppIcon name="close" color={theme.text} size={22} />
              </View>
            </Pressable>
          </View>

          {displayedSummary ? (
            <Text style={[textStyle, { color: theme.muted, fontSize: 12, lineHeight: 18 }]}>
              {displayedSummary}
            </Text>
          ) : null}

          {hideAmounts ? (
            <View
              style={{
                paddingVertical: spacing[2],
                paddingHorizontal: spacing[3],
                borderRadius: radius.card,
                borderWidth: borderWidth.default,
                borderColor: theme.border,
                backgroundColor: theme.primarySoft,
              }}
            >
              <Text style={[textStyle, { color: theme.text, fontSize: 11.5, fontWeight: '800' }]}>
                {t('reportPreview.hidden')}
              </Text>
            </View>
          ) : null}

          {/* جسم المعاينة: أسطر التقرير كما ستظهر في الملف */}
          <ScrollView keyboardShouldPersistTaps="handled"
            style={{
              flexShrink: 1,
              maxHeight: 360,
              borderRadius: radius.card,
              borderWidth: borderWidth.default,
              borderColor: theme.cardBorder ?? theme.border,
              backgroundColor: theme.cardAlt,
            }}
            contentContainerStyle={{ padding: spacing[3], gap: 4 }}
            showsVerticalScrollIndicator
            nestedScrollEnabled
          >
            {lines.length === 0 ? (
              <Text style={[textStyle, { color: theme.muted, fontSize: 12 }]}>
                {t('reportPreview.empty')}
              </Text>
            ) : (
              lines.map((line, index) => (
                <Text
                  // الأسطر ثابتة الترتيب في معاينة واحدة — الفهرس مفتاح مستقر هنا
                  key={`line-${index}`}
                  style={[
                    textStyle,
                    {
                      color: index === 0 ? theme.text : theme.muted,
                      fontSize: index === 0 ? 13.5 : 12,
                      fontWeight: index === 0 ? '900' : '600',
                      lineHeight: 19,
                      fontVariant: ['tabular-nums'],
                    },
                  ]}
                >
                  {line}
                </Text>
              ))
            )}
          </ScrollView>

          <Text style={[textStyle, { color: theme.muted, fontSize: 10.5, lineHeight: 16 }]}>
            {t('reportPreview.hint')}
            {lines.length > 0 ? ` · ${t('reportPreview.lines', { n: lines.length })}` : ''}
          </Text>

          {error ? (
            <Text style={[textStyle, { color: theme.expense, fontSize: 12, fontWeight: '800' }]}>
              {error}
            </Text>
          ) : null}

          {/* زرّا الإرادة الصريحة: مشاركة / إغلاق */}
          <View style={[rowStyle, { gap: spacing[2], flexWrap: 'wrap' }]}>
            <SoftButton label={closeLabel ?? t('reportPreview.close')} style={previewAction} small onPress={onClose} />
            <Btn label={sharing ? t('reportPreview.sharing') : actionLabel ?? t('reportPreview.share')}
              icon={actionIcon} small style={previewAction} onPress={share}
              busy={sharing} disabled={sharing || lines.length === 0} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

export default ReportPreviewModal;

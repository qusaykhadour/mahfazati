// Copyright © 2026 Qusay Khadour. All Rights Reserved.
/**
 * 🗓️ `UnifiedDateTimePicker` — التقويم التفاعلي الموحّد للتاريخ والوقت (v3.9.1).
 *
 * لماذا مكوّن واحد بدل حقول نصية:
 *  - كل حقول التاريخ كانت `TextInput` يكتب فيها المستخدم `2026-07-15` بيده، فيخطئ
 *    في الشهر/اليوم ويتلقّى رسالة تحقّق بعد الحفظ. الآن: شبكة شهر بنقرة واحدة.
 *  - الوضعان المطلوبان:
 *      • `mode="datetime"` (العمليات المالية): يوم + شهر + سنة من شبكة شهرية،
 *        وساعة/دقيقة بخطوات، وزر **«الآن / Now»** يُطبّق اللحظة الحالية بضغطة واحدة
 *        (وهو الافتراضي عند فتح الحقل بلا قيمة).
 *      • `mode="date"` (الديون): يوم + شهر + سنة فقط، مع شرائح سنوات سريعة
 *        (2026 · 2027 · 2028 ...) لاختيار موعد الاستحقاق بلا كتابة.
 *  - بلا أي تبعية أصلية جديدة (لا `@react-native-community/datetimepicker`): بناء
 *    كامل من `react-native` و`Modal` فقط، فلا كسر لـ 16 KB ولا للبناء.
 *
 * الهوية: Royal Emerald Banking — كل لون من `useTheme()` (لا رقم لون يدوي)، والوضع
 * الفاتح (Royal Ivory) يعمل بنفس الشيفرة. الأرقام لاتينية معزولة اتجاهياً، والعربية
 * تجعل ترتيب الصفوف RTL عبر `rowStyle` من `useAppLayout()` وحده.
 *
 * أهداف اللمس: كل خلية/زر ≥ `touch.min` (48dp) — مع حد أدنى للارتفاع على الشاشات
 * الضيقة كي لا يصغر أي هدف تحت الإصبع.
 */
import React from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Modal } from './AppModal';
import { Text } from './AppText';
import { AppIcon, type AppIconName } from './AppIcon';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppLayout, useTheme } from './ui';
import { useI18n } from '../lib/i18n';
import { monthLabel } from '../lib/selectors';
import {
  buildMonthMatrix,
  formatPickerValue,
  isValidDateParts,
  nowParts,
  parseISODateTime,
  quickYears,
  serializeParts,
  setDayClamped,
  shiftMonth,
  shiftYear,
  stepHour,
  stepMinute,
  toDateKey,
  weekHeader,
  type CalendarMode,
  type DateParts,
} from '../lib/date-time';
import { borderWidth, confirmDialog, getCalendarGeometry, radius, spacing, touch } from '../theme/design-tokens';

export interface UnifiedDateTimePickerProps {
  /** `datetime` للحركات المالية، `date` لمواعيد استحقاق الديون */
  mode: CalendarMode;
  /** القيمة الحالية: ISO كامل في وضع الوقت، و`YYYY-MM-DD` في وضع التاريخ */
  value?: string | null;
  /** تُستدعى عند التأكيد فقط (لا أثناء التمرير في الشبكة) */
  onChange: (next: string) => void;
  /** عنوان الحقل (يظهر فوقه) */
  label?: string;
  /** سطر مساعدة صغير تحت الحقل */
  hint?: string;
  /** تعطيل الحقل بالكامل */
  disabled?: boolean;
  /** «مسح» — يُستدعى فقط إذا مُرّر (للحقول الاختيارية مثل الاستحقاق) */
  onClear?: () => void;
}

/** نمط خلية اليوم: رقم واحد بخط جدولي واضح */
const CELL_FONT = 15;

export function UnifiedDateTimePicker({
  mode,
  value,
  onChange,
  label,
  hint,
  disabled = false,
  onClear,
}: UnifiedDateTimePickerProps): React.JSX.Element {
  const theme = useTheme();
  const { rowStyle, textStyle, isRTL } = useAppLayout();
  const { t, locale } = useI18n();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const calendar = getCalendarGeometry(width - insets.left - insets.right);

  const parsed = React.useMemo(() => parseISODateTime(value), [value]);
  const [open, setOpen] = React.useState(false);
  /** المسودة: لا تُطبَّق على الأب حتى يضغط «تأكيد» */
  const [draft, setDraft] = React.useState<DateParts>(() => parsed ?? nowParts());
  /** الشهر المعروض في الشبكة (قد يختلف عن شهر المسودة أثناء التنقل) */
  const [view, setView] = React.useState<{ year: number; month: number }>(() => ({
    year: (parsed ?? nowParts()).year,
    month: (parsed ?? nowParts()).month,
  }));

  const openPicker = React.useCallback(() => {
    if (disabled) return;
    const base = parseISODateTime(value) ?? nowParts();
    setDraft(base);
    setView({ year: base.year, month: base.month });
    setOpen(true);
  }, [disabled, value]);

  const close = React.useCallback(() => setOpen(false), []);

  /** «الآن» / «اليوم»: اللحظة الحالية بضغطة واحدة ثم إغلاق فوري */
  const applyNow = React.useCallback(() => {
    const current = nowParts();
    setDraft(current);
    setView({ year: current.year, month: current.month });
    onChange(serializeParts(current, mode));
    setOpen(false);
  }, [mode, onChange]);

  const confirm = React.useCallback(() => {
    if (!isValidDateParts(draft)) return;
    onChange(serializeParts(draft, mode));
    setOpen(false);
  }, [draft, mode, onChange]);

  const monthName = monthLabel(`${view.year}-${String(view.month).padStart(2, '0')}`, locale);
  const cells = React.useMemo(() => buildMonthMatrix(view.year, view.month), [view]);
  const header = weekHeader(locale);
  const draftKey = toDateKey(draft);
  const years = quickYears(view.year, 4);
  const fieldText = parsed
    ? formatPickerValue(parsed, monthLabel(toDateKey(parsed).slice(0, 7), locale), mode)
    : t('datePicker.notSet');

  const pickDay = (key: string | null) => {
    if (!key) return;
    const [year, month, day] = key.split('-').map(Number);
    setDraft((current) => setDayClamped({ ...current, year, month, day }, day));
  };

  const stepButton = (
    labelText: string,
    onPress: () => void,
    accessibilityLabel: string,
    icon?: AppIconName
  ) => (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => ({
        minWidth: touch.min,
        minHeight: touch.min,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: radius.button,
        borderWidth: borderWidth.default,
        borderColor: theme.cardBorder ?? theme.border,
        backgroundColor: theme.cardAlt,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {icon ? <AppIcon name={icon} color={theme.text} size={22} /> : labelText.length === 1 ? <AppIcon name={labelText === '+' ? 'plus' : 'minus'} color={theme.text} size={21} /> : <Text style={[textStyle, { color: theme.text, fontSize: 20, fontWeight: '900' }]}>
        {labelText}
      </Text>}
    </Pressable>
  );

  return (
    <View style={{ gap: spacing[1] }}>
      {label ? (
        <Text style={[textStyle, { color: theme.muted, fontSize: 12.5, fontWeight: '700' }]}>
          {label}
        </Text>
      ) : null}

      {/* الحقل المغلق: هدف لمس كبير، يعرض القيمة المنسّقة أو «غير محدد» */}
      <Pressable
        onPress={openPicker}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label ?? t('datePicker.open')}
        accessibilityState={{ disabled }}
        style={({ pressed }) => [
          rowStyle,
          {
            minHeight: touch.comfortable,
            alignItems: 'center',
            gap: spacing[2],
            paddingVertical: spacing[2] + 2,
            paddingHorizontal: spacing[3],
            borderRadius: radius.card,
            borderWidth: borderWidth.selected,
            borderColor: theme.cardBorder ?? theme.border,
            backgroundColor: theme.cardAlt,
            opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
          },
        ]}
      >
        <AppIcon name="calendar" color={theme.muted} />
        <Text
          style={[
            textStyle,
            {
              flex: 1,
              color: parsed ? theme.text : theme.muted,
              fontSize: 14.5,
              fontWeight: parsed ? '800' : '600',
              fontVariant: ['tabular-nums'],
            },
          ]}
          numberOfLines={1}
        >
          {fieldText}
        </Text>
        <Text style={[textStyle, { color: theme.primary, fontSize: 12, fontWeight: '800' }]}>
          {mode === 'datetime' ? t('datePicker.openDateTime') : t('datePicker.open')}
        </Text>
      </Pressable>

      {hint ? (
        <Text style={[textStyle, { color: theme.muted, fontSize: 10.5, lineHeight: 16 }]}>
          {hint}
        </Text>
      ) : null}

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={close}
        statusBarTranslucent
      >
        <View
          style={{
            flex: 1,
            backgroundColor: confirmDialog[theme.name === 'light' ? 'light' : 'dark'].scrim,
            justifyContent: 'center',
            alignItems: 'center',
            paddingLeft: calendar.outerPadding + insets.left,
            paddingRight: calendar.outerPadding + insets.right,
            paddingTop: insets.top + spacing[4],
            paddingBottom: insets.bottom + spacing[4],
          }}
        >
          {/* الخلفية تُغلق بلمسة خارجية فقط — لا تُطبّق أي قيمة */}
          <Pressable
            onPress={close}
            accessibilityRole="button"
            accessibilityLabel={t('datePicker.close')}
            style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
          />
          <View
            style={{
              width: '100%',
              maxWidth: 540,
              alignSelf: 'center',
              maxHeight: '92%',
              backgroundColor: theme.card,
              borderRadius: radius.modal,
              borderWidth: borderWidth.selected,
              borderColor: theme.primary,
              padding: calendar.innerPadding,
              gap: spacing[3],
            }}
          >
            {/* الترويسة: العنوان + إغلاق */}
            <View style={[rowStyle, { alignItems: 'center', gap: spacing[2] }]}>
              <Text
                style={[
                  textStyle,
                  { flex: 1, color: theme.text, fontSize: 16, fontWeight: '900' },
                ]}
              >
                {mode === 'datetime' ? t('datePicker.titleDateTime') : t('datePicker.titleDate')}
              </Text>
              <Pressable
                onPress={close}
                accessibilityRole="button"
                accessibilityLabel={t('datePicker.close')}
                style={({ pressed }) => ({
                  minWidth: touch.min,
                  minHeight: touch.min,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: radius.pill,
                  backgroundColor: theme.cardAlt,
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <AppIcon name="close" color={theme.text} size={22} />
              </Pressable>
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ gap: spacing[3] }}
            >
              {/* التنقل: سنة أقدم ← الشهر ← سنة أحدث، مع شرائح سنوات سريعة */}
              <View style={[rowStyle, { alignItems: 'center', gap: spacing[2] }]}>
                {stepButton('', () => setView(shiftMonth(view, -1)), t('datePicker.prevMonth'), isRTL ? 'chevron-right' : 'chevron-left')}
                <Text
                  style={[
                    textStyle,
                    {
                      flex: 1,
                      textAlign: 'center',
                      color: theme.text,
                      fontSize: 14.5,
                      fontWeight: '900',
                    },
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {monthName}
                </Text>
                {stepButton('', () => setView(shiftMonth(view, 1)), t('datePicker.nextMonth'), isRTL ? 'chevron-left' : 'chevron-right')}
              </View>

              {/* شرائح السنوات: 2026 · 2027 · 2028 ... بضغطة واحدة */}
              <ScrollView keyboardShouldPersistTaps="handled" horizontal showsHorizontalScrollIndicator={false}>
                <View style={[rowStyle, { gap: spacing[1] + 2 }]}>
                  {years.map((year) => {
                    const active = year === view.year;
                    return (
                      <Pressable
                        key={year}
                        onPress={() => {
                          // نقرة السنة تُظهر شهرها في الشبكة وتثبّت السنة في المسودة
                          setView({ year, month: view.month });
                          setDraft((current) => shiftYear({ ...current, year }, 0));
                        }}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={String(year)}
                        style={{
                          minHeight: touch.min,
                          minWidth: touch.min + 12,
                          paddingHorizontal: spacing[3],
                          alignItems: 'center',
                          justifyContent: 'center',
                          borderRadius: radius.pill,
                          borderWidth: borderWidth.selected,
                          borderColor: active ? theme.primary : theme.cardBorder ?? theme.border,
                          backgroundColor: active ? theme.primarySoft : theme.cardAlt,
                        }}
                      >
                        <Text
                          style={{
                            color: active ? theme.text : theme.muted,
                            fontSize: 13,
                            fontWeight: '900',
                            fontVariant: ['tabular-nums'],
                          }}
                        >
                          {year}
                        </Text>
                      </Pressable>
                    );
                  })}
                  {stepButton('−', () => setView(shiftMonth(view, -12)), t('datePicker.prevYear'))}
                  {stepButton('+', () => setView(shiftMonth(view, 12)), t('datePicker.nextYear'))}
                </View>
              </ScrollView>

              <ScrollView keyboardShouldPersistTaps="handled" horizontal showsHorizontalScrollIndicator={calendar.needsHorizontalScroll}>
              <View style={{ width: calendar.gridWidth, gap: spacing[3] }}>
              {/* أسماء الأيام — ثابتة (الأحد أولاً) في اللغتين */}
              <View style={[rowStyle, { flexWrap: 'wrap' }]}>
                {header.map((day) => (
                  <View
                    key={day}
                    style={{ width: `${100 / 7}%`, alignItems: 'center', paddingVertical: 4 }}
                  >
                    <Text style={{ color: theme.muted, fontSize: 10.5, fontWeight: '800' }}>
                      {day}
                    </Text>
                  </View>
                ))}
              </View>

              {/* شبكة الشهر: ٦ صفوف ثابتة */}
              <View style={[rowStyle, { flexWrap: 'wrap' }]}>
                {cells.map((cell, index) => {
                  const isSelected = cell.key === draftKey;
                  const disabledCell = cell.day === null;
                  return (
                    <View
                      key={cell.key ?? `empty-${index}`}
                      style={{ width: `${100 / 7}%` }}
                    >
                      <Pressable
                        onPress={() => pickDay(cell.key)}
                        disabled={disabledCell}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSelected, disabled: disabledCell }}
                        accessibilityLabel={cell.key ?? ''}
                        style={({ pressed }) => ({
                          minHeight: touch.min,
                          alignItems: 'center',
                          justifyContent: 'center',
                          borderRadius: radius.button,
                          borderWidth: isSelected ? borderWidth.selected : 1,
                          borderColor: isSelected
                            ? theme.primary
                            : theme.cardBorder ?? theme.border,
                          backgroundColor: isSelected
                            ? theme.primary
                            : disabledCell
                              ? 'transparent'
                              : theme.cardAlt,
                          opacity: disabledCell ? 0 : pressed ? 0.75 : 1,
                        })}
                      >
                        <Text
                          style={{
                            color: isSelected ? theme.onPrimary : theme.text,
                            fontSize: CELL_FONT,
                            fontWeight: isSelected ? '900' : '700',
                            fontVariant: ['tabular-nums'],
                          }}
                        >
                          {cell.day ?? ''}
                        </Text>
                      </Pressable>
                    </View>
                  );
                })}
              </View>

              </View>
              </ScrollView>

              {/* الوقت — وضع الحركات المالية فقط */}
              {mode === 'datetime' ? (
                <View style={{ gap: spacing[2] }}>
                  <Text style={[textStyle, { color: theme.muted, fontSize: 12, fontWeight: '800' }]}>
                    {t('datePicker.time')}
                  </Text>
                  <View style={[rowStyle, { alignItems: 'center', flexWrap: 'wrap', gap: spacing[2] }]}>
                    <Text style={[textStyle, { color: theme.muted, fontSize: 11.5, width: 46 }]}>
                      {t('datePicker.hour')}
                    </Text>
                    {stepButton('−', () => setDraft((c) => ({ ...c, hour: stepHour(c.hour, -1) })), t('datePicker.hourMinus'))}
                    <Text
                      style={[
                        textStyle,
                        {
                          color: theme.text,
                          fontSize: 18,
                          fontWeight: '900',
                          minWidth: touch.min,
                          textAlign: 'center',
                          fontVariant: ['tabular-nums'],
                        },
                      ]}
                    >
                      {String(draft.hour).padStart(2, '0')}
                    </Text>
                    {stepButton('+', () => setDraft((c) => ({ ...c, hour: stepHour(c.hour, 1) })), t('datePicker.hourPlus'))}

                    <View style={{ width: spacing[2] }} />

                    <Text style={[textStyle, { color: theme.muted, fontSize: 11.5, width: 52 }]}>
                      {t('datePicker.minute')}
                    </Text>
                    {stepButton('−5', () => setDraft((c) => ({ ...c, minute: stepMinute(c.minute, -1) })), t('datePicker.minuteMinus'))}
                    <Text
                      style={[
                        textStyle,
                        {
                          color: theme.text,
                          fontSize: 18,
                          fontWeight: '900',
                          minWidth: touch.min,
                          textAlign: 'center',
                          fontVariant: ['tabular-nums'],
                        },
                      ]}
                    >
                      {String(draft.minute).padStart(2, '0')}
                    </Text>
                    {stepButton('+5', () => setDraft((c) => ({ ...c, minute: stepMinute(c.minute, 1) })), t('datePicker.minutePlus'))}
                  </View>
                </View>
              ) : null}

              {/* سطر الاختيار الحالي — يرى المستخدم الناتج قبل التأكيد */}
              <Text
                style={[textStyle, { color: theme.muted, fontSize: 11.5 }]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {t('datePicker.selected', {
                  value: formatPickerValue(draft, monthLabel(toDateKey(draft).slice(0, 7), locale), mode),
                })}
              </Text>
            </ScrollView>

            {/* الأزرار: الآن/اليوم + تأكيد + إغلاق (+ مسح عند الحاجة) */}
            <View style={{ gap: spacing[2] }}>
              <Pressable
                onPress={applyNow}
                accessibilityRole="button"
                accessibilityLabel={mode === 'datetime' ? t('datePicker.now') : t('datePicker.today')}
                style={({ pressed }) => [
                  rowStyle,
                  {
                    minHeight: touch.comfortable,
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: spacing[2],
                    borderRadius: radius.button,
                    borderWidth: borderWidth.selected,
                    borderColor: theme.primary,
                    backgroundColor: theme.primarySoft,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
              >
                <AppIcon name="zap" color={theme.primary} size={20} />
                <Text style={[textStyle, { color: theme.text, fontSize: 14, fontWeight: '900' }]}>
                  {mode === 'datetime' ? t('datePicker.now') : t('datePicker.today')}
                </Text>
              </Pressable>

              <View style={[rowStyle, { gap: spacing[2] }]}>
                {onClear ? (
                  <Pressable
                    onPress={() => {
                      onClear();
                      setOpen(false);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={t('datePicker.clear')}
                    style={{
                      minHeight: touch.comfortable,
                      paddingHorizontal: spacing[3],
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderRadius: radius.button,
                      backgroundColor: theme.cardAlt,
                    }}
                  >
                    <Text style={[textStyle, { color: theme.expense, fontSize: 13, fontWeight: '800' }]}>
                      {t('datePicker.clear')}
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={close}
                  accessibilityRole="button"
                  accessibilityLabel={t('datePicker.close')}
                  style={{
                    flex: 1,
                    minHeight: touch.comfortable,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: radius.button,
                    borderWidth: borderWidth.default,
                    borderColor: theme.cardBorder ?? theme.border,
                    backgroundColor: theme.cardAlt,
                  }}
                >
                  <Text style={[textStyle, { color: theme.text, fontSize: 13.5, fontWeight: '800' }]}>
                    {t('datePicker.close')}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={confirm}
                  accessibilityRole="button"
                  accessibilityLabel={t('datePicker.confirm')}
                  style={{
                    flex: 1,
                    minHeight: touch.comfortable,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: radius.button,
                    backgroundColor: theme.primary,
                    borderWidth: borderWidth.selected,
                    borderColor: theme.primary,
                  }}
                >
                  <Text style={[textStyle, { color: theme.onPrimary, fontSize: 13.5, fontWeight: '900' }]}>
                    {t('datePicker.confirm')}
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

export default UnifiedDateTimePicker;

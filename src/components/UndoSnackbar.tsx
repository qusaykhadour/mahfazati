import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Keyboard,
  Platform,
  Pressable,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useI18n } from '../lib/i18n';
import { useStore } from '../lib/store';
import { isSessionUnlocked } from '../lib/lock-guard';
import { lightColors } from '../theme/design-tokens';
import { useAppLayout } from './ui';
import { UNDO_WINDOW_MS, useUndo } from '../context/UndoContext';

/**
 * شريط التراجع العائم (Undo Snackbar).
 *
 * يظهر أسفل الشاشة بعد أي حذف، فوق شريط التبويبات، ويعطي ٥ ثوانٍ لاسترجاع الحذف.
 *
 * ملاحظات التخطيط:
 *  - `position: absolute` داخل جذر `_layout.tsx`، لذلك لا يزحف مع تمرير أي شاشة.
 *  - الارتفاع: `insets.bottom + 12` مع مساحة شريط التبويبات (شريط التبويبات نفسه
 *    لا يحمل ارتفاعاً ثابتاً: paddingTop ٩ + الشرائح + التسمية ≈ ٥٤–٦٢).
 *  - لوحة المفاتيح: عند ارتفاعها نُضيف ارتفاعها بدل مساحة شريط التبويبات (الشريط
 *    مغطّى بها أصلاً)، فيبقى الشريط مرئياً دائماً فوق الحقول.
 *  - الاتجاه: كل شيء من `useAppLayout()` — صف فيزيائي (`rowStyle`) يبدأ من جهة
 *    اللغة، ونص بمحاذاة واتجاه كتابة صريحين، وشريط تقدّم يبدأ من طرف القراءة.
 *  - `zIndex/elevation` أقل من طبقات القفل (40/60/70) وأقل من شاشة البداية (100).
 *    فوق شريط التبويبات (12) وتحتها الطبقات فقط.
 *  - تقليل الحركة: عند تفعيل «تقليل الحركة» في النظام لا نحرّك شريط التقدّم
 *    إطلاقاً (نافذة الخمس ثوانٍ تعمل كما هي — النص وحده يكفي).
 *
 * اللون في `v3.7.1`: سطح **ذهبي صلب** ونصّ **`onGold`** (`theme.onGold ?? '#0B1914'`)
 * — ينهي اللون السداسي المثبّت سابقاً. في الداكن السطح `theme.gold` (#D4AF37) وفي
 * الفاتح `lightColors.goldSurface` (#D4AF37) لأن ذهب الفاتح العميق (#856419) يقيس
 * 3.30:1 فقط مع `onGold` بينما goldSurface يقيس 8.58:1. زر التراجع مخطّط
 * (إطار ونصّ `onGold`) فلا يختفي على السطح الذهبي في أي وضع.
 */

/** مساحة شريط التبويبات فوق منطقة الأمان (بلا inset) */
const TAB_BAR_CLEARANCE = 62;
/** هامش جانبي/سفلي */
const EDGE = 12;
/** النص فوق الذهبي: من الثيم إن توفّر، وإلا القيمة الإجبارية */
const FORCED_ON_GOLD = '#0B1914';

export function UndoSnackbar(): React.JSX.Element | null {
  const { current, undo } = useUndo();
  const { t } = useI18n();
  const { theme, db } = useStore();
  const layout = useAppLayout();
  const insets = useSafeAreaInsets();

  /**
   * `onGold` من الثيم إن توفّر (`Theme.onGold` اختياري)، وإلا `#0B1914` إجباراً.
   *
   * السطح الذهبي الصلب: في الداكن `theme.gold` هو الذهب الساطع (#D4AF37) بنسبة
   * 8.58:1 مع `onGold`. أما في الفاتح فـ`theme.gold` ذهب عميق (#856419) يقيس
   * 3.30:1 مع `onGold`، بينما `lightColors.goldSurface` (#D4AF37) يقيس 8.58:1 —
   * فالسطح في الفاتح يأخذ `goldSurface` من الـtokens (لا hex محلي)، على قاعدة
   * `design-tokens` نفسها: «أي مساحة ذهبية صلبة تستخدم goldSurface».
   */
  const onGold: string = theme.onGold ?? FORCED_ON_GOLD;
  const goldSurface: string = theme.name === 'light' ? lightColors.goldSurface : theme.gold;

  /** ارتفاع لوحة المفاتيح الحالي (0 = مغلقة) */
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  /** هل طلب النظام تقليل الحركة؟ */
  const [reduceMotion, setReduceMotion] = useState(false);
  /** ١ = كامل الوقت متبقٍ، ٠ = انتهت النافذة */
  const progress = useRef(new Animated.Value(1)).current;

  // متابعة لوحة المفاتيح: الشريط يجب أن يبقى مرئياً فوق الحقول أيضاً
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const onShow = Keyboard.addListener(showEvent, (event) => {
      setKeyboardHeight(event?.endCoordinates?.height ?? 0);
    });
    const onHide = Keyboard.addListener(hideEvent, () => setKeyboardHeight(0));
    return () => {
      onShow.remove();
      onHide.remove();
    };
  }, []);

  // تقليل الحركة: قراءة أولية + متابعة التغيير أثناء التشغيل
  useEffect(() => {
    let alive = true;
    const apply = (value: boolean) => {
      if (alive) setReduceMotion(value === true);
    };
    AccessibilityInfo.isReduceMotionEnabled()
      .then(apply)
      .catch(() => {
        // غير مدعوم على بعض المنصات: نُبقي الحركة الافتراضية
      });
    let subscription: { remove: () => void } | null = null;
    try {
      subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', apply);
    } catch {
      subscription = null;
    }
    return () => {
      alive = false;
      subscription?.remove();
    };
  }, []);

  // حركة شريط التقدّم: تُعاد من البداية مع كل حذف جديد (المعرّف يتغيّر)
  const entryId = current?.id ?? null;
  useEffect(() => {
    if (entryId === null) return;
    progress.stopAnimation();
    progress.setValue(1);
    if (reduceMotion) return; // بلا حركة: البطاقة تختفي وحدها عند انتهاء الخمس ثوانٍ
    const animation = Animated.timing(progress, {
      toValue: 0,
      duration: UNDO_WINDOW_MS,
      easing: Easing.linear,
      // عرض الشريط (width) لا يدعم المحرّك الأصلي — الحركة هنا خفيفة جداً
      useNativeDriver: false,
    });
    animation.start();
    return () => {
      animation.stop();
    };
  }, [entryId, reduceMotion, progress]);

  // لا شيء للتراجع عنه ⇒ لا شريط إطلاقاً (ولا يشغل مساحة فوق الشاشة)
  if (!current) return null;
  // القفل مفعّل والجلسة مقفلة: لا نعرض اسم عنصر محذوف فوق شاشة القفل
  if (db.settings.lockEnabled === true && !isSessionUnlocked()) return null;

  // فوق لوحة المفاتيح عند فتحها، وإلا فوق شريط التبويبات فوق منطقة الأمان
  const bottom =
    keyboardHeight > 0
      ? insets.bottom + EDGE + keyboardHeight
      : insets.bottom + EDGE + TAB_BAR_CLEARANCE;

  // عرض الشريط من ١٠٠٪ إلى ٠٪ — الطرف يتبع اتجاه القراءة عبر `direction`
  const barWidth = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  return (
    <View
      pointerEvents="box-none"
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={{
        position: 'absolute',
        left: EDGE,
        right: EDGE,
        bottom,
        zIndex: 20,
        elevation: 20,
      }}
    >
      <View
        style={{
          ...layout.rowStyle,
          alignItems: 'center',
          gap: 12,
          paddingHorizontal: 14,
          paddingVertical: 12,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: theme.gold,
          backgroundColor: goldSurface,
          overflow: 'hidden',
          shadowColor: '#000000',
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: 0.3,
          shadowRadius: 16,
        }}
      >
        <Text
          numberOfLines={2}
          style={{
            flex: 1,
            color: onGold,
            fontSize: 13.5,
            fontWeight: '800',
            ...layout.textStyle,
          }}
        >
          {t('undo.deleted', { name: current.label })}
        </Text>

        <Pressable
          onPress={undo}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('undo.button')}
          style={({ pressed }) => ({
            // زر مخطّط على السطح الذهبي: إطار ونص `onGold` — لا زر بلا إطار
            backgroundColor: pressed ? 'rgba(11, 25, 20, 0.14)' : 'transparent',
            borderWidth: 1.5,
            borderColor: onGold,
            borderRadius: 10,
            paddingHorizontal: 14,
            paddingVertical: 8,
            minHeight: 40,
            justifyContent: 'center',
            opacity: pressed ? 0.92 : 1,
          })}
        >
          <Text
            style={{
              color: onGold,
              fontSize: 13,
              fontWeight: '900',
              ...layout.textStyle,
              textAlign: 'center',
            }}
          >
            {t('undo.button')}
          </Text>
        </Pressable>

        {/* شريط تقدّم رفيع: يمتد بعرض البطاقة وينكمش من طرف بداية القراءة
            (يمين في العربية): الحاوية صفّ من `rowStyle` والابن الأول يقع على
            بداية المحور، فلا يعتمد الطرف على انعكاس Yoga. */}
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: 3,
            backgroundColor: 'rgba(11, 25, 20, 0.22)',
            ...layout.rowStyle,
          }}
        >
          <Animated.View
            style={{
              alignSelf: 'flex-start',
              height: 3,
              width: barWidth,
              backgroundColor: onGold,
            }}
          />
        </View>
      </View>
    </View>
  );
}

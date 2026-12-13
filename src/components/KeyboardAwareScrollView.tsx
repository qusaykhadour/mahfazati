// Copyright © 2026 Qusay Khadour. All Rights Reserved.
/**
 * 🧩 `KeyboardAwareScrollView` — واجهة قديمة (v3.8) صارت **غلافاً رفيعاً** حول
 * `AppKeyboardContainer` (v3.9.1).
 *
 * السبب: توحيد غلاف الإدخال في مكوّن واحد يمنع اختلاف السلوك بين الشاشات. الملف
 * يبقى موجوداً كي لا تنكسر أي شاشة/اختبار يستورد الاسم القديم، وكل السلوك الجديد
 * (KeyboardAvoidingView + المنطقة الآمنة + تمرير الحقل المركَّز) يأتي من الحاوية.
 */
import React from 'react';
import {
  AppKeyboardContainer,
  type AppKeyboardContainerHandle,
  type AppKeyboardContainerProps,
} from './AppKeyboardContainer';

export type KeyboardAwareScrollViewHandle = AppKeyboardContainerHandle;
export type KeyboardAwareScrollViewProps = AppKeyboardContainerProps;

export const KeyboardAwareScrollView = React.forwardRef<
  KeyboardAwareScrollViewHandle,
  KeyboardAwareScrollViewProps
>(function KeyboardAwareScrollView(
  props: KeyboardAwareScrollViewProps,
  ref: React.Ref<KeyboardAwareScrollViewHandle>
): React.JSX.Element {
  return <AppKeyboardContainer ref={ref} {...props} />;
});

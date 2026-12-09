import React from 'react';
import { Text, View } from 'react-native';
import { useAppLayout, useTheme, Btn } from './ui';
import { useI18n } from '../lib/i18n';
import { trace } from '../lib/lock-trace';

interface State {
  error: Error | null;
}

/**
 * حدود خطأ عامة: أي انهيار في التصيير يعرض رسالة واضحة وزر إعادة المحاولة
 * بدل الشاشة السوداء الصامتة. تُطبَع الرسالة الحقيقية على وحدة التحكم للتشخيص.
 *
 * الاتجاه: الشاشة تُصيَّر خارج أي غلاف قد يفرض اتجاهاً، فتأخذ `direction` من
 * `useAppLayout()` على حاويتها الجذرية، وكل نص يأخذ `textAlign` + `writingDirection`
 * من `layout.textStyle` (التوسيط مقصود هنا، فلا يُختلط بمحاذاة اللغة).
 */
export class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('RootErrorBoundary:', error, info.componentStack);
    // تشخيص: أي انهيار في الشجرة يُسجّل في سجل بوابة القفل — لتمييزه عن إعادة تشغيل النظام
    trace('ERROR_BOUNDARY');
  }

  render() {
    if (!this.state.error) return this.props.children;
    return <FallbackView error={this.state.error} onRetry={() => this.setState({ error: null })} />;
  }
}

function FallbackView({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const theme = useTheme();
  const { t } = useI18n();
  const layout = useAppLayout();
  const centered = { ...layout.textStyle, textAlign: 'center' as const };
  return (
    <View
      style={{
        flex: 1,
        direction: layout.dir,
        backgroundColor: theme.bg,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 14,
        padding: 24,
      }}
    >
      <Text style={[{ color: theme.text, fontSize: 20, fontWeight: '800' }, centered]}>
        {t('errors.boundaryTitle')}
      </Text>
      <Text style={[{ color: theme.muted, fontSize: 13.5, lineHeight: 22 }, centered]}>
        {t('errors.boundaryBody')}
      </Text>
      <Btn label={t('errors.retry')} onPress={onRetry} />
      <Text style={[{ color: theme.muted, fontSize: 10.5 }, centered]}>{error.message}</Text>
    </View>
  );
}

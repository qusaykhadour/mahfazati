import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';
import { Text } from './AppText';
import { LinearGradient } from 'expo-linear-gradient';
import { WalletMark } from './WalletMark';
import { inkHero, jadeSurfaces, motion } from '../theme/design-tokens';
import { useI18n } from '../lib/i18n';
import { useAppLayout } from './ui';
import { SplashExitOverlay, useMotionReady, useReducedMotionSetting } from './JadeMotion';
import { trace } from '../lib/lock-trace';

const USE_NATIVE = Platform.OS !== 'web';

export function SplashIntro() {
  const { t } = useI18n();
  const layout = useAppLayout();
  const reducedMotion = useReducedMotionSetting();
  const motionReady = useMotionReady();
  const [visible, setVisible] = useState(true);
  const [exiting, setExiting] = useState(false);
  const [logoScale] = useState(() => new Animated.Value(motion.splash.logoStartScale));
  const [logoOpacity] = useState(() => new Animated.Value(0));
  const [titleShift] = useState(() => new Animated.Value(motion.splash.titleStartOffset));
  const mountedRef = useRef(true);
  const exitedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleExited = useCallback(() => {
    if (!mountedRef.current || exitedRef.current) return;
    exitedRef.current = true;
    setVisible(false);
    // تشخيص: نهاية شاشة البداية — يُرى في سجل بوابة القفل
    trace('SPLASH_END');
  }, []);

  useEffect(() => {
    // Wait for the provider's first Reduce Motion read before revealing the logo:
    // Unresolved stays at the initial frame; reduced motion skips the intro.
    if (!motionReady || reducedMotion) return undefined;
    const entrance = Animated.sequence([
      Animated.parallel([
        Animated.timing(logoOpacity, {
          toValue: 1,
          duration: motion.duration.splashLogoFade,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: USE_NATIVE,
        }),
        Animated.spring(logoScale, {
          toValue: 1,
          ...motion.spring,
          useNativeDriver: USE_NATIVE,
        }),
      ]),
      Animated.timing(titleShift, {
        toValue: 0,
        duration: motion.duration.splashTitleSettle,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE,
      }),
    ]);
    entrance.start();
    return () => entrance.stop();
  }, [motionReady, reducedMotion, logoOpacity, logoScale, titleShift]);

  useEffect(() => {
    if (!motionReady) return undefined;
    if (reducedMotion) {
      handleExited();
      return undefined;
    }
    const timer = setTimeout(() => {
      setExiting(true);
    }, motion.duration.splashStay);
    return () => clearTimeout(timer);
  }, [motionReady, reducedMotion, handleExited]);

  // أمان: إن لم يصل نداء الإنهاء من طبقة الخروج (كأن تُلغى حركة)، نُنهي مرة واحدة.
  useEffect(() => {
    if (!exiting || reducedMotion) return;
    const safety = setTimeout(handleExited, motion.duration.splashExit + motion.duration.splashExitSafetySlack);
    return () => clearTimeout(safety);
  }, [exiting, reducedMotion, handleExited]);

  if (!visible || (motionReady && reducedMotion)) return null;

  return (
    <SplashExitOverlay
      exiting={exiting}
      onExited={handleExited}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 100,
        direction: layout.dir,
      }}
    >
      <LinearGradient
        colors={jadeSurfaces.dark.hero}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
      >
        <Animated.View
          style={{ transform: [{ scale: logoScale }], opacity: logoOpacity, alignItems: 'center' }}
        >
          <WalletMark size={88} />
        </Animated.View>

        <Animated.View
          style={{
            alignItems: 'center',
            gap: 19,
            marginTop: 19,
            opacity: logoOpacity,
            transform: [{ translateY: titleShift }],
          }}
        >
          <Text
            style={{
              color: inkHero.ink,
              fontSize: 30,
              fontWeight: '700',
              letterSpacing: 0.5,
              ...layout.textStyle,
              textAlign: 'center',
            }}
          >
            {t('splash.title')}
          </Text>
          <Text
            style={{
              color: inkHero.secondary,
              fontSize: 13,
              ...layout.textStyle,
              textAlign: 'center',
            }}
          >
            {t('splash.tagline')}
          </Text>
        </Animated.View>

        <View
          style={{
            position: 'absolute',
            bottom: 54,
            ...layout.rowStyle,
            alignItems: 'center',
            gap: 6,
          }}
        >
          <View style={{ width: 5, height: 5, borderRadius: 99, backgroundColor: 'rgba(255,255,255,0.55)' }} />
          <Text
            style={{
              color: 'rgba(255,255,255,0.6)',
              fontSize: 11,
              ...layout.textStyle,
            }}
          >
            {t('splash.currencies')}
          </Text>
        </View>
      </LinearGradient>
    </SplashExitOverlay>
  );
}

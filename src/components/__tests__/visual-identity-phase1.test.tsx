// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import React from 'react';
import { View } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { WalletMark } from '../WalletMark';
import { EmptyStateArt, type EmptyArtKind } from '../EmptyStateArt';
import { motion } from '../../theme/design-tokens';

const KINDS: EmptyArtKind[] = ['transactions', 'debts', 'savings', 'reports'];

describe('المرحلة البصرية الأولى — شعار البداية ورسومات الفراغ', () => {
  it('شعار البداية يُركَّب بلا أخطاء', () => {
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(<WalletMark />);
    });
    expect(tree.toJSON()).toBeTruthy();
  });

  it('الرسومات الأربع تُركَّب في الوضعين الداكن والفاتح', () => {
    for (const kind of KINDS) {
      for (const mode of ['dark', 'light'] as const) {
        let tree!: ReactTestRenderer;
        act(() => {
          tree = create(<EmptyStateArt kind={kind} mode={mode} />);
        });
        expect(tree.toJSON()).toBeTruthy();
      }
    }
  });

  it('الرسومات زخرفية: لا تلتقط اللمس', () => {
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(<EmptyStateArt kind="transactions" mode="dark" />);
    });
    expect(tree.root.findByType(View).props.pointerEvents).toBe('none');
  });

  it('رموز الرسم الجديدة موجبة والرموز القائمة لم تتغيّر', () => {
    expect(motion.art.splash.bodyDraw).toBeGreaterThan(0);
    expect(motion.art.empty.draw).toBeGreaterThan(0);
    expect(motion.press.scale).toBe(0.97);
    expect(motion.splash.exitScale).toBe(1.12);
  });

  it('رسم الشعار يكتمل قبل مؤقّت الخروج القائم (1250)', () => {
    const s = motion.art.splash;
    expect(s.dotDelay + 400).toBeLessThan(1250);
    expect(s.glowIn + s.glowSettle).toBeLessThan(1250);
    expect(Math.max(s.bodyDraw, s.cardDelay + s.cardDraw, s.claspDelay + s.claspDraw)).toBeLessThan(1250);
  });

  it('صندوق الرسمة 96 وعرض الخط 2٫5 كما اعتمد المالك', () => {
    expect(motion.art.empty.box).toBe(96);
    expect(motion.art.empty.stroke).toBe(2.5);
  });
});

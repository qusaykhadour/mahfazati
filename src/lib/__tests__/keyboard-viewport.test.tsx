import React from 'react';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fieldScrollTarget, keyboardOverlap, webKeyboardFrame, type Frame } from '../keyboard-geometry';
import { revealField } from '../keyboard-focus';
import { KeyboardProvider, KeyboardViewport } from '../../components/KeyboardViewport';
import { KeyboardInput, KeyboardField, KeyboardActions, KeyboardScrollView } from '../../components/KeyboardScrollView';
import { AppKeyboardContainer } from '../../components/AppKeyboardContainer';

const { renderToStaticMarkup } = jest.requireActual('react-dom/server') as {
  renderToStaticMarkup: (node: React.ReactElement) => string;
};

describe('keyboard window bounds', () => {
  test.each([[390, 844, 334], [800, 1280, 438], [1280, 800, 370]])(
    '%i × %i consumes only the remaining overlap with a %i keyboard',
    (_, height, ime) => {
      const frame = { top: height - ime, height: ime, offset: 0 };
      expect(keyboardOverlap({ top: 0, height }, frame)).toBe(ime);
      expect(keyboardOverlap({ top: 0, height: height - ime }, frame)).toBe(0);
      expect(keyboardOverlap({ top: 24, height: height - ime + 16 }, frame)).toBe(40);
      expect(keyboardOverlap({ top: 0, height }, null)).toBe(0);
    }
  );

  it('distinguishes browser panning, chrome-only changes and a closed keyboard', () => {
    expect(webKeyboardFrame(844, 500, 48)).toEqual({ top: 548, offset: 48, height: 344 });
    expect(webKeyboardFrame(844, 804, 0)).toBeNull();
    expect(webKeyboardFrame(844, 844, 0)).toBeNull();
  });

  it('keeps a wrapped label above the input after the user scrolls past it', () => {
    expect(fieldScrollTarget({ top: 100, height: 280 }, { top: 64, height: 108 },
      { top: 120, height: 52 }, 100, 14)).toBe(50);
  });

  it('keeps the input above a reserved footer while leaving visible fields alone', () => {
    const port = { top: 60, height: 300 };
    expect(fieldScrollTarget(port, { top: 290, height: 94 }, { top: 332, height: 52 }, 40)).toBe(76);
    expect(fieldScrollTarget(port, { top: 110, height: 106 }, { top: 164, height: 52 }, 40)).toBeNull();
  });

  it('reduces margins before sacrificing a label and ignores detached hosts', () => {
    const field = { top: 100, height: 100 };
    expect(fieldScrollTarget(field, field, { top: 150, height: 50 }, 15)).toBeNull();
    expect(fieldScrollTarget(field, field, { top: NaN, height: 50 }, 15)).toBeNull();
    expect(fieldScrollTarget({ top: 0, height: 0 }, field, field, 15)).toBeNull();
  });

  it('discards late native measurements when a new field takes focus', () => {
    let current = true;
    const scroll = jest.fn();
    const read = (next: (frame: Frame) => void) => next({ top: 0, height: 300 });
    revealField(read, read, next => {
      current = false;
      next({ top: 450, height: 100 });
    }, 50, 16, () => current, scroll);
    expect(scroll).not.toHaveBeenCalled();
  });

  it('reveals an input with no visible label inside its own scroll window', () => {
    const scroll = jest.fn();
    revealField(next => next({ top: 100, height: 230 }), next => next({ top: 345, height: 50 }),
      null, 0, 12, () => true, scroll);
    expect(scroll).toHaveBeenCalledWith(77);
  });
});

describe('keyboard components', () => {
  it('renders the label, accessible input and one action in the initial viewport', () => {
    const html = renderToStaticMarkup(
      <KeyboardProvider><KeyboardViewport><AppKeyboardContainer>
        <KeyboardField><span>Amount label</span><KeyboardInput accessibilityLabel="Amount" /></KeyboardField>
        <KeyboardActions><button>Save amount</button></KeyboardActions>
      </AppKeyboardContainer></KeyboardViewport></KeyboardProvider>
    );
    expect(html).toContain('aria-label="Amount"');
    expect(html.indexOf('Amount label')).toBeLessThan(html.indexOf('<input'));
    expect(html.match(/Save amount/g)).toHaveLength(1);
  });

  it('keeps separate action groups in nested scroll views', () => {
    const html = renderToStaticMarkup(
      <KeyboardScrollView><KeyboardActions group="parent"><button>Parent action</button></KeyboardActions>
        <KeyboardScrollView><KeyboardActions group="dialog"><button>Dialog action</button></KeyboardActions></KeyboardScrollView>
      </KeyboardScrollView>
    );
    expect(html.match(/Parent action/g)).toHaveLength(1);
    expect(html.match(/Dialog action/g)).toHaveLength(1);
  });

  it('requires first-tap handling on every interactive native scroll container', () => {
    const src = join(__dirname, '../..');
    const unmatched: string[] = [];
    for (const file of readdirSync(src, { recursive: true, encoding: 'utf8' })) {
      if (!file.endsWith('.tsx') || file.includes('__tests__')) continue;
      const text = readFileSync(join(src, file), 'utf8');
      for (const tag of text.matchAll(/<(?:ScrollView|FlatList|SectionList)\b[\s\S]*?(?=\s*\n?\s*\>|\/>)/g)) {
        if (!tag[0].includes('keyboardShouldPersistTaps="handled"')) unmatched.push(file);
      }
    }
    expect(unmatched).toEqual([]);
  });
});

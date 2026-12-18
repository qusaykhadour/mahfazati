// Copyright © 2026 Qusay Khadour. All Rights Reserved.
const { validateHeader } = require('../../../scripts/check-headers.cjs') as {
  validateHeader: (file: string, text: string, isNew: boolean, previousText?: string | null) => string[];
};

describe('check:headers validateHeader', () => {
  it('rejects a new source without the owner header', () => {
    expect(validateHeader('new.ts', 'export const value = 1;\n', true)).toEqual([
      'new.ts: new source needs the owner copyright header',
    ]);
  });

  it('preserves an existing copyright notice', () => {
    const previous = '// Copyright © 2026 Qusay Khadour. All Rights Reserved.\nexport const oldValue = 1;\n';
    const current = 'export const newValue = 2;\n';
    expect(validateHeader('existing.ts', current, false, previous)).toEqual([
      'existing.ts: existing copyright notice was removed',
    ]);
  });

  it('rejects a conflicting top-level SPDX license', () => {
    const text = [
      '// Copyright © 2026 Qusay Khadour. All Rights Reserved.',
      '// SPDX-License-Identifier: MIT',
      'export const value = 1;',
    ].join('\n');
    expect(validateHeader('licensed.ts', text, true)).toEqual([
      'licensed.ts: unexpected top-level SPDX license',
    ]);
  });
});

jest.mock('../../components/ui', () => ({
  useTheme: () => ({ cardAlt: '#ddd' }),
}));

import React from 'react';
import { renderToString } from 'react-dom/server';
import { PieChart } from '../../components/PieChart';

describe('PieChart', () => {
  it('renders a complete circle for a single category', () => {
    const markup = renderToString(
      <PieChart slices={[{ value: 100, color: '#123456' }]} />,
    );

    expect(markup.match(/<circle/g)).toHaveLength(2);
    expect(markup).not.toContain('<path');
  });
});

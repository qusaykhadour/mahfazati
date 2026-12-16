import { getCalendarGeometry, getContentMaxWidth, getRailWidth, isMasterDetailWidth, layout } from '../design-tokens';

describe('Ink & Jade net content space', () => {
  test.each([280, 320, 336, 339, 390, 400, 402, 403, 540, 800])('calendar at %idp preserves seven 48dp targets', (width) => {
    const geometry = getCalendarGeometry(width);
    expect(geometry.gridWidth / 7).toBeGreaterThanOrEqual(48);
    if (!geometry.needsHorizontalScroll) {
      expect(geometry.gridWidth + 2 * geometry.outerPadding + 2 * geometry.innerPadding + 3).toBeLessThanOrEqual(width);
    }
  });

  test.each([390, 599, 600, 800, 840, 871])('%idp does not squeeze two panes', (width) => {
    expect(isMasterDetailWidth(width)).toBe(false);
  });

  test.each([872, 1000, 1199, 1200, 1280])('%idp fits both panes after rail and margins', (width) => {
    expect(isMasterDetailWidth(width)).toBe(true);
    expect(width - getRailWidth(width) - 48 - 24).toBeGreaterThanOrEqual(320 + 400);
  });

  it('matches the portrait and landscape reference arithmetic', () => {
    expect(80 + 24 + getContentMaxWidth(800) + 24).toBe(800);
    expect(getRailWidth(1280) + 24 + layout.masterDetail.masterWidth + layout.masterDetail.gap + layout.masterDetail.detailWidth + 24).toBe(1280);
  });
});

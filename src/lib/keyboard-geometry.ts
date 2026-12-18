export type Frame = { top: number; height: number };
export type KeyboardFrame = { top: number; height: number; offset: number };

export function keyboardOverlap(window: Frame, keyboard: KeyboardFrame | null): number {
  if (!keyboard || !Number.isFinite(window.top + window.height + keyboard.top + keyboard.height)) return 0;
  // Android may already have resized all or part of this window. A native modal
  // has its own bounds, even if its parent screen has already been resized.
  return Math.max(0, Math.min(window.height, keyboard.height, window.top + window.height - keyboard.top));
}

export function webKeyboardFrame(layoutHeight: number, height: number, offset: number): KeyboardFrame | null {
  if (!(height > 0) || layoutHeight - height < 80) return null;
  const top = Math.min(layoutHeight, Math.max(0, offset) + height);
  return { top, height: layoutHeight - height, offset: Math.max(0, offset) };
}

export function fieldScrollTarget(
  viewport: Frame, field: Frame, input: Frame, current: number, extraTopOffset = 14, gap = 12
): number | null {
  if (![viewport, field, input].every(r => Number.isFinite(r.top) && Number.isFinite(r.height) && r.height > 0)
    || !Number.isFinite(current)) return null;
  const top = Math.min(field.top, input.top);
  const bottom = Math.max(input.top + input.height, field.top + field.height);
  const available = viewport.height - (bottom - top);
  const above = Math.min(extraTopOffset, Math.max(0, available / 2));
  const below = Math.min(gap, Math.max(0, available - above));
  const low = (available < 0 ? input.top + input.height : bottom) - viewport.top - viewport.height + below;
  const high = (available < 0 ? input.top : top) - viewport.top - above;
  const delta = low > 0 ? low : high < 0 ? high : 0;
  const target = Math.max(0, current + delta);
  return Math.abs(target - current) > 0.5 ? target : null;
}

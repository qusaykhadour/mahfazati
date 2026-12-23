import { motion } from '../theme/design-tokens';

/**
 * v4.6.0 / M2 — نقطة الحركة الموحّدة لكل النوافذ المسجّلة هنا.
 * الدخول: مقياس نابض من 0.96 (`motion.spring`) + تلاشٍ `motion.duration.fast`.
 * الخروج: `motion.duration.fast` (أسرع من الدخول دائماً).
 * Reduce Motion: يُتجاهل كل ما سبق وتُثبَّت الحالة النهائية فوراً.
 */
export const modalMotion = {
  enterScale: 0.96,
  enterOffset: 24,
  spring: motion.spring,
  fadeOut: { duration: motion.duration.fast },
  fadeIn: { duration: motion.duration.fast },
  exit: { duration: motion.duration.fast },
} as const;

/** Native windows own their confirmation and privacy overlays while open. */
const layers: Array<{ id: string }> = [];
const subscribers = new Set<() => void>();

export function getTopModalLayer(): string {
  return layers[layers.length - 1]?.id ?? 'root';
}

export function subscribeModalLayers(listener: () => void): () => void {
  subscribers.add(listener);
  return () => { subscribers.delete(listener); };
}

function notify(): void {
  for (const listener of subscribers) listener();
}

export function registerModalLayer(id: string): () => void {
  const entry = { id };
  layers.push(entry);
  notify();
  return () => {
    const index = layers.indexOf(entry);
    if (index < 0) return;
    layers.splice(index, 1);
    notify();
  };
}

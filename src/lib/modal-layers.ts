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

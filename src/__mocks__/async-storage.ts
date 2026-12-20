const store = new Map<string, string>();

export default {
  async getItem(key: string): Promise<string | null> {
    return store.get(key) ?? null;
  },
  async setItem(key: string, value: string): Promise<void> {
    store.set(key, value);
  },
  async multiSet(entries: readonly (readonly [string, string])[]): Promise<void> {
    for (const [key, value] of entries) await this.setItem(key, value);
  },
  async removeItem(key: string): Promise<void> {
    store.delete(key);
  },
};

export function __reset(): void {
  store.clear();
}

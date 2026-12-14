export interface StorageAdapter {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export class LocalStorageAdapter implements StorageAdapter {
  async get(key: string): Promise<string | null> {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  async set(key: string, value: string): Promise<void> {
    localStorage.setItem(key, value);
  }
  async remove(key: string): Promise<void> {
    localStorage.removeItem(key);
  }
}

export class MemoryStorageAdapter implements StorageAdapter {
  private store = new Map<string, string>();
  async get(key: string): Promise<string | null> { return this.store.get(key) ?? null; }
  async set(key: string, value: string): Promise<void> { this.store.set(key, value); }
  async remove(key: string): Promise<void> { this.store.delete(key); }
}

export function createDefaultStorage(): StorageAdapter {
  try {
    const k = '__routebound_test__';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return new LocalStorageAdapter();
  } catch {
    return new MemoryStorageAdapter();
  }
}

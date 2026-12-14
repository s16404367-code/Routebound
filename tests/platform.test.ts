import { describe, it, expect } from 'vitest';
import { CrazyGamesAdapter, NoopPlatformAdapter } from '../src/platform/crazygames/CrazyGamesAdapter';

describe('platform adapter', () => {
  it('no-ops safely when CrazyGames SDK is unavailable', async () => {
    const adapter = new CrazyGamesAdapter();
    await expect(adapter.init()).resolves.toBeUndefined();
    expect(adapter.isAvailable()).toBe(false);
    expect(() => adapter.gameplayStart()).not.toThrow();
    expect(() => adapter.gameplayStop()).not.toThrow();
  });

  it('noop adapter is safe', async () => {
    const a = new NoopPlatformAdapter();
    await a.init();
    a.gameplayStart();
    a.gameplayStop();
    expect(a.isAvailable()).toBe(false);
  });
});

/**
 * CrazyGames SDK v3 adapter (isolated).
 *
 * - Safe no-op when the SDK is not present (local dev, GitHub Pages, tests).
 * - No ads/monetization calls.
 * - Does not throw if SDK is missing or rejects.
 *
 * Based on official CrazyGames SDK v3 surface:
 *   window.CrazyGames.SDK.init()
 *   window.CrazyGames.SDK.game.gameplayStart()
 *   window.CrazyGames.SDK.game.gameplayStop()
 */
export interface PlatformAdapter {
  init(): Promise<void>;
  gameplayStart(): void;
  gameplayStop(): void;
  isAvailable(): boolean;
}

type CrazyGamesSDK = {
  init?: () => Promise<void>;
  game?: {
    gameplayStart?: () => void;
    gameplayStop?: () => void;
  };
  data?: {
    getItem?: (key: string) => Promise<string | null> | string | null;
    setItem?: (key: string, value: string) => Promise<void> | void;
    removeItem?: (key: string) => Promise<void> | void;
  };
};

declare global {
  interface Window {
    CrazyGames?: {
      SDK?: CrazyGamesSDK;
    };
  }
}

export class CrazyGamesAdapter implements PlatformAdapter {
  private available = false;
  private initialized = false;
  private gameplayActive = false;

  isAvailable(): boolean {
    return this.available;
  }

  private getSdk(): CrazyGamesSDK | null {
    if (typeof window === 'undefined') return null;
    return window.CrazyGames?.SDK ?? null;
  }

  async init(): Promise<void> {
    const sdk = this.getSdk();
    if (!sdk?.init) {
      this.available = false;
      this.initialized = false;
      return;
    }
    try {
      await sdk.init();
      this.available = true;
      this.initialized = true;
      console.info('[CrazyGames] SDK initialized.');
    } catch (err) {
      // Running outside CrazyGames or SDK blocked - safe no-op.
      console.info('[CrazyGames] SDK init skipped/unavailable.', err);
      this.available = false;
      this.initialized = false;
    }
  }

  gameplayStart(): void {
    const sdk = this.getSdk();
    if (!this.initialized || !sdk?.game?.gameplayStart || this.gameplayActive) return;
    try {
      sdk.game.gameplayStart();
      this.gameplayActive = true;
    } catch (err) {
      console.warn('[CrazyGames] gameplayStart failed', err);
    }
  }

  gameplayStop(): void {
    const sdk = this.getSdk();
    if (!this.initialized || !sdk?.game?.gameplayStop || !this.gameplayActive) return;
    try {
      sdk.game.gameplayStop();
      this.gameplayActive = false;
    } catch (err) {
      console.warn('[CrazyGames] gameplayStop failed', err);
    }
  }
}

export class NoopPlatformAdapter implements PlatformAdapter {
  async init(): Promise<void> {}
  gameplayStart(): void {}
  gameplayStop(): void {}
  isAvailable(): boolean { return false; }
}

export function createPlatformAdapter(): PlatformAdapter {
  return new CrazyGamesAdapter();
}

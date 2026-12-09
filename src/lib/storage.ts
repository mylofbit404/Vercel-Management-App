import type { SavedAccount } from './types';
import { decryptJson, deriveKey, encryptJson, fromBase64Url, newSalt, toBase64Url } from './crypto';

const VAULT_KEY = 'vma.vault.v1';
const SALT_KEY = 'vma.vaultSalt.v1';
const THEME_KEY = 'vma.theme.v1';

interface VaultPayload {
  accounts: SavedAccount[];
}

function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    return;
  }
}

function safeRemove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    return;
  }
}

export type Theme = 'light' | 'dark' | 'system';

export function loadTheme(): Theme {
  const value = safeGet(THEME_KEY);
  if (value === 'light' || value === 'dark' || value === 'system') return value;
  return 'system';
}

export function saveTheme(theme: Theme): void {
  safeSet(THEME_KEY, theme);
}

function getOrCreateSalt(): Uint8Array {
  const existing = safeGet(SALT_KEY);
  if (existing) {
    try {
      return fromBase64Url(existing);
    } catch {
      return createSalt();
    }
  }
  return createSalt();
}

function createSalt(): Uint8Array {
  const salt = newSalt();
  safeSet(SALT_KEY, toBase64Url(salt));
  return salt;
}

export class Vault {
  private key: CryptoKey | null = null;

  async unlock(password: string): Promise<void> {
    const salt = getOrCreateSalt();
    this.key = await deriveKey(password, salt);
  }

  lock(): void {
    this.key = null;
  }

  isUnlocked(): boolean {
    return this.key !== null;
  }

  async loadAccounts(): Promise<SavedAccount[]> {
    const key = this.requireKey();
    const payload = safeGet(VAULT_KEY);
    if (!payload) return [];
    try {
      const decoded = await decryptJson<VaultPayload>(key, payload);
      return Array.isArray(decoded.accounts) ? decoded.accounts : [];
    } catch {
      return [];
    }
  }

  async saveAccounts(accounts: SavedAccount[]): Promise<void> {
    const key = this.requireKey();
    const encoded = await encryptJson(key, { accounts });
    safeSet(VAULT_KEY, encoded);
  }

  async clear(): Promise<void> {
    safeRemove(VAULT_KEY);
  }

  private requireKey(): CryptoKey {
    if (!this.key) throw new Error('Vault is locked');
    return this.key;
  }
}

export function wipeLocalData(): void {
  safeRemove(VAULT_KEY);
  safeRemove(SALT_KEY);
  safeRemove(THEME_KEY);
}

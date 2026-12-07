import * as aesjs from 'aes-js';
import { getRandomBytes } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Dónde se guarda la sesión de Supabase (el token que te mantiene conectado).
 * Es el esquema que recomienda Supabase para React Native: la sesión se cifra con AES-256
 * y la llave queda en el almacenamiento seguro del sistema (Keystore en Android, Keychain en iPhone).
 * En el almacenamiento normal solo queda texto cifrado; sin la llave no sirve.
 * Cada vez que se guarda se usa una llave nueva.
 */
export type KeyStore = {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
};
export type PlainStore = { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void };

export class EncryptedStorage {
  constructor(
    private keys: KeyStore,
    private plain: PlainStore,
    private random: (n: number) => Uint8Array = getRandomBytes,
  ) {}

  private static keyName(key: string) {
    return key.replace(/[^A-Za-z0-9._-]/g, '_');
  }

  async getItem(key: string): Promise<string | null> {
    const stored = this.plain.getItem(key);
    if (!stored) return null;
    const hex = await this.keys.getItemAsync(EncryptedStorage.keyName(key));
    if (!hex) {
      // Sesión guardada sin cifrar por una versión anterior: se usa una vez y se vuelve a guardar cifrada.
      if (stored.startsWith('{')) {
        await this.setItem(key, stored);
        return stored;
      }
      return null;
    }
    try {
      const cipher = new aesjs.ModeOfOperation.ctr(aesjs.utils.hex.toBytes(hex), new aesjs.Counter(1));
      return aesjs.utils.utf8.fromBytes(cipher.decrypt(aesjs.utils.hex.toBytes(stored)));
    } catch {
      return null;
    }
  }

  async setItem(key: string, value: string): Promise<void> {
    const k = this.random(32);
    const cipher = new aesjs.ModeOfOperation.ctr(k, new aesjs.Counter(1));
    const encrypted = aesjs.utils.hex.fromBytes(cipher.encrypt(aesjs.utils.utf8.toBytes(value)));
    await this.keys.setItemAsync(EncryptedStorage.keyName(key), aesjs.utils.hex.fromBytes(k));
    this.plain.setItem(key, encrypted);
  }

  async removeItem(key: string): Promise<void> {
    this.plain.removeItem(key);
    await this.keys.deleteItemAsync(EncryptedStorage.keyName(key)).catch(() => {});
  }
}

/** En el celular: cifrado. En el navegador no hay almacenamiento seguro del sistema: el del navegador. */
export function sessionStorage() {
  if (Platform.OS === 'web') return globalThis.localStorage;
  return new EncryptedStorage(SecureStore, globalThis.localStorage);
}

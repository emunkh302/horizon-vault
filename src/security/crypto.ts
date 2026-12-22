import {
  AESEncryptionKey,
  AESSealedData,
  aesDecryptAsync,
  aesEncryptAsync,
  getRandomBytesAsync,
  randomUUID,
} from 'expo-crypto';
import { pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';

import {
  base64ToBytes,
  bytesToBase64,
  bytesToHex,
  bytesToUtf8,
  hexToBytes,
  utf8ToBytes,
} from '../core/encoding';

/** OWASP-style work factor for PBKDF2-HMAC-SHA256, tuned for a mobile JS engine. */
export const PBKDF2_ITERATIONS = 310_000;
export const AES_KEY_BYTES = 32;
export const AES_GCM_IV_BYTES = 12;
export const AES_GCM_TAG_BYTES = 16;

export interface EncryptedEnvelope {
  v: 1;
  alg: 'AES-256-GCM';
  /** Base64 of IV (12 bytes) || ciphertext || authentication tag (16 bytes). */
  data: string;
}

export class DecryptionError extends Error {
  constructor(message = 'The data could not be decrypted.') {
    super(message);
    this.name = 'DecryptionError';
  }
}

export function newId(): string {
  return randomUUID();
}

export async function createSalt(bytes = 16): Promise<Uint8Array> {
  return getRandomBytesAsync(bytes);
}

export async function generateMasterKeyHex(): Promise<string> {
  return bytesToHex(await getRandomBytesAsync(AES_KEY_BYTES));
}

/** Derive a 256-bit key from a PIN or backup passphrase with PBKDF2-HMAC-SHA256. */
export async function deriveKeyBytes(
  secret: string,
  salt: Uint8Array,
  iterations = PBKDF2_ITERATIONS,
): Promise<Uint8Array> {
  return pbkdf2Async(sha256, secret, salt, {
    c: iterations,
    dkLen: AES_KEY_BYTES,
    asyncTick: 16,
  });
}

async function importAesKey(keyHex: string): Promise<AESEncryptionKey> {
  if (!/^[0-9a-fA-F]{64}$/.test(keyHex)) {
    throw new Error('AES-256 keys must be 64 hex characters.');
  }
  return AESEncryptionKey.import(keyHex.toLowerCase(), 'hex');
}

/** Encrypt bytes with AES-256-GCM. AAD is authenticated but not encrypted. */
export async function encryptBytesWithKey(
  plaintext: Uint8Array,
  keyHex: string,
  aad: string,
): Promise<string> {
  const key = await importAesKey(keyHex);
  const sealed = await aesEncryptAsync(plaintext, key, {
    nonce: { length: AES_GCM_IV_BYTES },
    additionalData: utf8ToBytes(aad),
  });
  return (await sealed.combined('base64')) as string;
}

export async function decryptBytesWithKey(
  combinedBase64: string,
  keyHex: string,
  aad: string,
): Promise<Uint8Array> {
  try {
    base64ToBytes(combinedBase64);
    const key = await importAesKey(keyHex);
    const sealed = AESSealedData.fromCombined(combinedBase64, {
      ivLength: AES_GCM_IV_BYTES,
      tagLength: AES_GCM_TAG_BYTES,
    });
    const plaintext = await aesDecryptAsync(sealed, key, {
      output: 'bytes',
      additionalData: utf8ToBytes(aad),
    });
    return plaintext;
  } catch {
    // Do not expose whether the key, tag, or padding failed.
    throw new DecryptionError();
  }
}

export async function encryptJson<T>(
  value: T,
  keyHex: string,
  aad: string,
): Promise<EncryptedEnvelope> {
  const plaintext = utf8ToBytes(JSON.stringify(value));
  const data = await encryptBytesWithKey(plaintext, keyHex, aad);
  return { v: 1, alg: 'AES-256-GCM', data };
}

export async function decryptJson<T>(
  envelope: EncryptedEnvelope,
  keyHex: string,
  aad: string,
): Promise<T> {
  if (!envelope || envelope.v !== 1 || envelope.alg !== 'AES-256-GCM' || typeof envelope.data !== 'string') {
    throw new DecryptionError('Unsupported encrypted payload.');
  }
  const plaintext = await decryptBytesWithKey(envelope.data, keyHex, aad);
  try {
    return JSON.parse(bytesToUtf8(plaintext)) as T;
  } catch {
    throw new DecryptionError('Decrypted data is not valid JSON.');
  }
}

/** Parse the stored envelope string. Throws DecryptionError on bad input. */
export function parseEnvelope(serialized: string): EncryptedEnvelope {
  try {
    const value = JSON.parse(serialized) as Partial<EncryptedEnvelope>;
    if (
      value.v !== 1 ||
      value.alg !== 'AES-256-GCM' ||
      typeof value.data !== 'string' ||
      value.data.length === 0
    ) {
      throw new Error('bad envelope');
    }
    return { v: 1, alg: 'AES-256-GCM', data: value.data };
  } catch {
    throw new DecryptionError('Stored payload has an invalid format.');
  }
}

export function hexKeyToBytes(keyHex: string): Uint8Array {
  return hexToBytes(keyHex);
}

export { bytesToBase64, base64ToBytes };

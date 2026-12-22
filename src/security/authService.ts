import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { PIN_MAX_LENGTH, PIN_MIN_LENGTH, validatePin } from '../core/pin';
import {
  base64ToBytes,
  bytesToBase64,
  bytesToUtf8,
  constantTimeEqual,
  hexToBytes,
  utf8ToBytes,
} from '../core/encoding';
import { IS_WEB } from '../platform';
import {
  PBKDF2_ITERATIONS,
  createSalt,
  decryptBytesWithKey,
  deriveKeyBytes,
  encryptBytesWithKey,
  generateMasterKeyHex,
} from './crypto';

const KEY_MASTER = 'horizon.master-key.v1';
const KEY_PIN_WRAP = 'horizon.pin-wrap.v1';
const KEY_BIOMETRIC = 'horizon.biometric-enabled.v1';

const PIN_WRAP_AAD = 'horizon:pin-wrap:v1';
const MAX_PIN_ATTEMPTS = 5;
const BASE_LOCKOUT_MS = 15_000;
const MAX_LOCKOUT_MS = 5 * 60_000;

const SECURE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainService: 'com.horizon.vault.keystore',
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

export type AuthErrorCode =
  | 'INVALID_PIN'
  | 'PIN_LOCKED'
  | 'WEAK_PIN'
  | 'VAULT_EXISTS'
  | 'VAULT_MISSING'
  | 'KEY_MISSING'
  | 'BIOMETRIC_UNAVAILABLE'
  | 'BIOMETRIC_FAILED'
  | 'STORAGE_ERROR';

export class AuthError extends Error {
  code: AuthErrorCode;
  retryAfterMs?: number;
  attemptsRemaining?: number;

  constructor(
    code: AuthErrorCode,
    message: string,
    extra: { retryAfterMs?: number; attemptsRemaining?: number } = {},
  ) {
    super(message);
    this.name = 'AuthError';
    this.code = code;
    this.retryAfterMs = extra.retryAfterMs;
    this.attemptsRemaining = extra.attemptsRemaining;
  }
}

interface PinWrapRecord {
  v: 1;
  kdf: 'PBKDF2-HMAC-SHA256';
  iterations: number;
  salt: string;
  cipher: 'AES-256-GCM';
  wrapped: string;
}

export interface BiometricCapabilities {
  available: boolean;
  enrolled: boolean;
  types: LocalAuthentication.AuthenticationType[];
  /** Human-friendly label for buttons and settings. */
  label: string;
}

/**
 * Browser preview keeps key material in memory only. Refreshing the page
 * wipes it, just like the in-memory preview database.
 */
const webStore = new Map<string, string>();

async function storeGet(key: string): Promise<string | null> {
  if (IS_WEB) return webStore.get(key) ?? null;
  return SecureStore.getItemAsync(key, SECURE_OPTIONS);
}

async function storeSet(key: string, value: string): Promise<void> {
  if (IS_WEB) {
    webStore.set(key, value);
    return;
  }
  await SecureStore.setItemAsync(key, value, SECURE_OPTIONS);
}

async function storeDelete(key: string): Promise<void> {
  if (IS_WEB) {
    webStore.delete(key);
    return;
  }
  await SecureStore.deleteItemAsync(key, SECURE_OPTIONS);
}

// Wrong-PIN throttling lives in memory. A process restart clears it, but every
// attempt still costs a full PBKDF2 derivation.
let failedPinAttempts = 0;
let pinLockedUntil = 0;

export function resetPinThrottleForTests(): void {
  failedPinAttempts = 0;
  pinLockedUntil = 0;
}

function remainingLockout(now: number): number {
  return Math.max(0, pinLockedUntil - now);
}

function recordFailedPin(now: number): AuthError {
  failedPinAttempts += 1;
  const attemptsRemaining = Math.max(0, MAX_PIN_ATTEMPTS - failedPinAttempts);
  if (failedPinAttempts >= MAX_PIN_ATTEMPTS) {
    const exponent = Math.min(5, failedPinAttempts - MAX_PIN_ATTEMPTS);
    const wait = Math.min(MAX_LOCKOUT_MS, BASE_LOCKOUT_MS * 2 ** exponent);
    pinLockedUntil = now + wait;
    return new AuthError('PIN_LOCKED', 'Too many attempts. Try again shortly.', {
      retryAfterMs: wait,
      attemptsRemaining: 0,
    });
  }
  return new AuthError('INVALID_PIN', 'Incorrect PIN. Try again.', { attemptsRemaining });
}

async function createPinWrap(masterKeyHex: string, pin: string): Promise<PinWrapRecord> {
  const salt = await createSalt(16);
  const kekBytes = await deriveKeyBytes(pin, salt, PBKDF2_ITERATIONS);
  const kekHex = Array.from(kekBytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
  const wrapped = await encryptBytesWithKey(utf8ToBytes(masterKeyHex), kekHex, PIN_WRAP_AAD);
  return {
    v: 1,
    kdf: 'PBKDF2-HMAC-SHA256',
    iterations: PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    cipher: 'AES-256-GCM',
    wrapped,
  };
}

async function unwrapPinRecord(record: PinWrapRecord, pin: string): Promise<string> {
  try {
    const salt = base64ToBytes(record.salt);
    const kekBytes = await deriveKeyBytes(pin, salt, record.iterations);
    const kekHex = Array.from(kekBytes)
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
    const plaintext = await decryptBytesWithKey(record.wrapped, kekHex, PIN_WRAP_AAD);
    const masterKeyHex = bytesToUtf8(plaintext);
    if (!/^[0-9a-f]{64}$/.test(masterKeyHex)) throw new Error('bad key');
    return masterKeyHex;
  } catch {
    throw new AuthError('INVALID_PIN', 'Incorrect PIN. Try again.');
  }
}

async function loadPinRecord(): Promise<PinWrapRecord> {
  const raw = await storeGet(KEY_PIN_WRAP);
  if (!raw) throw new AuthError('VAULT_MISSING', 'No vault exists on this device.');
  try {
    const record = JSON.parse(raw) as PinWrapRecord;
    if (
      record.v !== 1 ||
      record.kdf !== 'PBKDF2-HMAC-SHA256' ||
      record.cipher !== 'AES-256-GCM' ||
      typeof record.wrapped !== 'string' ||
      typeof record.salt !== 'string' ||
      typeof record.iterations !== 'number'
    ) {
      throw new Error('bad record');
    }
    return record;
  } catch {
    throw new AuthError('STORAGE_ERROR', 'The key record is damaged and cannot be opened.');
  }
}

export async function hasVault(): Promise<boolean> {
  const [master, wrap] = await Promise.all([storeGet(KEY_MASTER), storeGet(KEY_PIN_WRAP)]);
  return Boolean(master && wrap);
}

export async function getBiometricEnabled(): Promise<boolean> {
  return (await storeGet(KEY_BIOMETRIC)) === '1';
}

export async function setBiometricEnabled(enabled: boolean): Promise<void> {
  await storeSet(KEY_BIOMETRIC, enabled ? '1' : '0');
}

export async function getBiometricCapabilities(): Promise<BiometricCapabilities> {
  if (IS_WEB) {
    return { available: false, enrolled: false, types: [], label: 'Biometrics' };
  }
  try {
    const [hardware, enrolled, types] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
      LocalAuthentication.supportedAuthenticationTypesAsync(),
    ]);
    const available = hardware && enrolled;
    let label = 'Biometrics';
    if (types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) {
      label = Platform.OS === 'ios' ? 'Face ID' : 'Face unlock';
    } else if (types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)) {
      label = Platform.OS === 'ios' ? 'Touch ID' : 'Fingerprint';
    } else if (types.includes(LocalAuthentication.AuthenticationType.IRIS)) {
      label = 'Iris unlock';
    }
    return { available, enrolled, types, label };
  } catch {
    return { available: false, enrolled: false, types: [], label: 'Biometrics' };
  }
}

export async function authenticateWithBiometrics(): Promise<boolean> {
  const capabilities = await getBiometricCapabilities();
  if (!capabilities.available) return false;
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Unlock Horizon',
      promptSubtitle: 'Your vault stays encrypted on this device',
      cancelLabel: 'Use PIN',
      disableDeviceFallback: true,
      fallbackLabel: '',
      requireConfirmation: false,
    });
    return result.success;
  } catch {
    return false;
  }
}

async function createVault(pin: string): Promise<string> {
  const validation = validatePin(pin);
  if (!validation.valid) {
    throw new AuthError('WEAK_PIN', validation.message ?? 'Choose a stronger PIN.');
  }
  if (await hasVault()) {
    throw new AuthError('VAULT_EXISTS', 'A vault already exists on this device.');
  }

  const masterKeyHex = await generateMasterKeyHex();
  const record = await createPinWrap(masterKeyHex, pin);
  try {
    // Write the wrapped copy first. If the second write fails, no half-vault
    // with only a wrapped key is left behind.
    await storeSet(KEY_PIN_WRAP, JSON.stringify(record));
    await storeSet(KEY_MASTER, masterKeyHex);
    await storeSet(KEY_BIOMETRIC, '0');
  } catch {
    await storeDelete(KEY_PIN_WRAP).catch(() => undefined);
    await storeDelete(KEY_MASTER).catch(() => undefined);
    throw new AuthError('STORAGE_ERROR', 'Could not save the encryption key in secure storage.');
  }
  return masterKeyHex;
}

async function unlockWithPinThrottled(pin: string): Promise<string> {
  const now = Date.now();
  const lockedFor = remainingLockout(now);
  if (lockedFor > 0) {
    throw new AuthError('PIN_LOCKED', 'Too many attempts. Try again shortly.', {
      retryAfterMs: lockedFor,
      attemptsRemaining: 0,
    });
  }
  if (!/^\d+$/.test(pin)) {
    throw recordFailedPin(now);
  }

  let record: PinWrapRecord;
  try {
    record = await loadPinRecord();
  } catch (error) {
    if (error instanceof AuthError) {
      if (error.code === 'VAULT_MISSING') {
        throw new AuthError('VAULT_MISSING', 'No vault exists on this device. Reset the app data to start again.');
      }
      throw error;
    }
    throw new AuthError('STORAGE_ERROR', 'The key record could not be read.');
  }

  let masterKeyHex: string;
  try {
    masterKeyHex = await unwrapPinRecord(record, pin);
  } catch {
    throw recordFailedPin(Date.now());
  }

  const stored = await storeGet(KEY_MASTER);
  if (stored) {
    const a = hexToBytes(stored);
    const b = hexToBytes(masterKeyHex);
    if (!constantTimeEqual(a, b)) {
      throw recordFailedPin(Date.now());
    }
  } else {
    // The secure-store copy is missing, but the PIN-wrapped copy is valid.
    await storeSet(KEY_MASTER, masterKeyHex);
  }

  failedPinAttempts = 0;
  pinLockedUntil = 0;
  return masterKeyHex;
}

/** Verify the current PIN without affecting lockout counters. */
async function verifyPinForChange(pin: string): Promise<string> {
  const record = await loadPinRecord();
  try {
    return await unwrapPinRecord(record, pin);
  } catch {
    throw new AuthError('INVALID_PIN', 'Current PIN is incorrect.');
  }
}

async function changePin(currentPin: string, newPin: string): Promise<void> {
  const validation = validatePin(newPin);
  if (!validation.valid) {
    throw new AuthError('WEAK_PIN', validation.message ?? 'Choose a stronger PIN.');
  }
  if (newPin.length < PIN_MIN_LENGTH || newPin.length > PIN_MAX_LENGTH) {
    throw new AuthError('WEAK_PIN', `Use ${PIN_MIN_LENGTH} to ${PIN_MAX_LENGTH} digits.`);
  }
  const masterKeyHex = await verifyPinForChange(currentPin);
  const record = await createPinWrap(masterKeyHex, newPin);
  try {
    await storeSet(KEY_PIN_WRAP, JSON.stringify(record));
  } catch {
    throw new AuthError('STORAGE_ERROR', 'Could not save the new PIN.');
  }
}

async function unlockWithBiometrics(): Promise<string> {
  if (!(await getBiometricEnabled())) {
    throw new AuthError('BIOMETRIC_UNAVAILABLE', 'Biometric unlock is off. Use your PIN.');
  }
  const capabilities = await getBiometricCapabilities();
  if (!capabilities.available) {
    throw new AuthError('BIOMETRIC_UNAVAILABLE', 'Biometrics are not available. Use your PIN.');
  }
  const ok = await authenticateWithBiometrics();
  if (!ok) throw new AuthError('BIOMETRIC_FAILED', 'Biometrics were not confirmed.');
  const masterKeyHex = await storeGet(KEY_MASTER);
  if (!masterKeyHex) {
    throw new AuthError('KEY_MISSING', 'The vault key is missing. Unlock with your PIN to restore it.');
  }
  failedPinAttempts = 0;
  pinLockedUntil = 0;
  return masterKeyHex;
}

export const authService = {
  hasVault,
  createVault,
  unlockWithPin: unlockWithPinThrottled,
  unlockWithBiometrics,
  changePin,
  getBiometricCapabilities,
  getBiometricEnabled,
  setBiometricEnabled,
  authenticateWithBiometrics,
};

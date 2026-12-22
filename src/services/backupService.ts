import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import {
  BACKUP_FORMAT,
  BackupFormatError,
  MAX_BACKUP_FILE_CHARS,
  MIN_BACKUP_PASSPHRASE_LENGTH,
  buildBackupFile,
  parseBackupFile,
  validateSnapshot,
} from '../core/backup';
import {
  base64ToBytes,
  bytesToBase64,
  bytesToHex,
  bytesToUtf8,
  utf8ToBytes,
} from '../core/encoding';
import type { VaultSnapshot } from '../types/models';
import type { LoadedVault } from '../data/repository';
import { IS_WEB } from '../platform';
import {
  PBKDF2_ITERATIONS,
  createSalt,
  decryptBytesWithKey,
  deriveKeyBytes,
  encryptBytesWithKey,
} from '../security/crypto';

const BACKUP_AAD = 'horizon:backup:v1';
const MAX_PICKED_FILE_BYTES = 5_000_000;

export interface ExportResult {
  fileName: string;
  shared: boolean;
}

export interface PickedBackup {
  text: string;
  fileName: string;
}

function timestampForFile(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(
    date.getHours(),
  )}${pad(date.getMinutes())}`;
}

async function shareOrDownload(json: string, fileName: string): Promise<ExportResult> {
  if (IS_WEB) {
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.rel = 'noopener';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return { fileName, shared: true };
  }

  const file = new File(Paths.cache, fileName);
  file.create({ overwrite: true });
  await file.write(json);

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/json',
      dialogTitle: 'Save encrypted Horizon backup',
      UTI: 'public.json',
    });
    // The encrypted file is a temporary cache copy. Remove it after the share
    // sheet closes; the user's chosen destination keeps its own copy.
    try {
      file.delete();
    } catch {
      // Cache cleanup is best-effort.
    }
    return { fileName, shared: true };
  }

  throw new Error(`Sharing is not available. The encrypted backup is at ${file.uri}`);
}

/** Encrypt a full vault snapshot with a passphrase-derived AES-256-GCM key. */
export async function exportEncryptedBackup(
  data: LoadedVault,
  passphrase: string,
): Promise<ExportResult> {
  if (passphrase.length < MIN_BACKUP_PASSPHRASE_LENGTH) {
    throw new BackupFormatError(
      `Use at least ${MIN_BACKUP_PASSPHRASE_LENGTH} characters for the backup passphrase.`,
    );
  }

  const snapshot: VaultSnapshot = {
    version: 1,
    exportedAt: new Date().toISOString(),
    tasks: data.tasks,
    checklistItems: data.checklistItems,
    vaultItems: data.vaultItems,
    settings: data.settings,
  };

  const salt = await createSalt(16);
  const keyBytes = await deriveKeyBytes(passphrase, salt, PBKDF2_ITERATIONS);
  const keyHex = bytesToHex(keyBytes);
  const encrypted = await encryptBytesWithKey(
    utf8ToBytes(JSON.stringify(snapshot)),
    keyHex,
    BACKUP_AAD,
  );
  const backupFile = buildBackupFile({
    iterations: PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    data: encrypted,
  });

  const json = JSON.stringify(backupFile, null, 2);
  if (json.length > MAX_BACKUP_FILE_CHARS) {
    throw new BackupFormatError('This vault is too large to export as one backup file.');
  }
  const fileName = `horizon-backup-${timestampForFile()}.horizonbackup`;
  return shareOrDownload(json, fileName);
}

/** Open the system file picker and return the selected backup text, or null. */
export async function pickBackupFileText(): Promise<PickedBackup | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', 'application/octet-stream', '*/*'],
    copyToCacheDirectory: true,
    multiple: false,
    base64: false,
  });
  if (result.canceled || !result.assets || result.assets.length === 0) return null;
  const asset = result.assets[0]!;
  if (asset.size !== undefined && asset.size > MAX_PICKED_FILE_BYTES) {
    throw new BackupFormatError('This backup file is too large.');
  }

  let text: string | null = null;
  if (IS_WEB) {
    if (asset.file) {
      text = await asset.file.text();
    } else if (asset.base64) {
      text = bytesToUtf8(base64ToBytes(asset.base64));
    } else if (asset.uri.startsWith('data:')) {
      const comma = asset.uri.indexOf(',');
      text = bytesToUtf8(base64ToBytes(asset.uri.slice(comma + 1)));
    } else {
      text = await (await fetch(asset.uri)).text();
    }
  } else {
    const file = new File(asset.uri);
    try {
      text = await file.text();
    } finally {
      try {
        file.delete();
      } catch {
        // The picker's cache copy is best-effort cleanup.
      }
    }
  }

  if (text === null) throw new BackupFormatError('The selected file could not be read.');
  if (text.length > MAX_BACKUP_FILE_CHARS) {
    throw new BackupFormatError('This backup file is too large.');
  }
  return { text, fileName: asset.name ?? 'backup.horizonbackup' };
}

/** Decrypt and validate a backup. Throws BackupFormatError with a safe message. */
export async function decryptBackup(text: string, passphrase: string): Promise<VaultSnapshot> {
  const file = parseBackupFile(text);
  const salt = base64ToBytes(file.kdf.salt);
  const keyBytes = await deriveKeyBytes(passphrase, salt, file.kdf.iterations);

  let plaintext: Uint8Array;
  try {
    plaintext = await decryptBytesWithKey(file.cipher.data, bytesToHex(keyBytes), BACKUP_AAD);
  } catch {
    throw new BackupFormatError('Incorrect passphrase, or the backup file is damaged.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(bytesToUtf8(plaintext));
  } catch {
    throw new BackupFormatError('The backup data is not valid.');
  }
  return validateSnapshot(parsed);
}

/** What a backup file should look like at the top level, for tests and docs. */
export function describeBackupFormat(): string {
  return BACKUP_FORMAT;
}

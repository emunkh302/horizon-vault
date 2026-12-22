import { describe, expect, test } from 'bun:test';

import {
  base64ToBytes,
  bytesToBase64,
  bytesToHex,
  bytesToUtf8,
  constantTimeEqual,
  hexToBytes,
  utf8ToBytes,
} from '../encoding';

describe('UTF-8 and base64 helpers', () => {
  test('round-trips plain, accented, CJK, and emoji text', () => {
    for (const text of ['', 'hello', 'Café déjà vu', '密码库 🔐', 'line 1\nline 2\t✓', '𝄞 clef']) {
      expect(bytesToUtf8(utf8ToBytes(text))).toBe(text);
    }
  });

  test('matches known UTF-8 and base64 values', () => {
    expect(Array.from(utf8ToBytes('A'))).toEqual([0x41]);
    expect(Array.from(utf8ToBytes('é'))).toEqual([0xc3, 0xa9]);
    expect(Array.from(utf8ToBytes('🔐'))).toEqual([0xf0, 0x9f, 0x94, 0x90]);
    expect(bytesToBase64(utf8ToBytes('hello'))).toBe('aGVsbG8=');
    expect(bytesToBase64(utf8ToBytes('foobar'))).toBe('Zm9vYmFy');
    expect(bytesToBase64(new Uint8Array([]))).toBe('');
  });

  test('decodes base64 bytes and rejects malformed input', () => {
    expect(Array.from(base64ToBytes('aGVsbG8='))).toEqual(Array.from(utf8ToBytes('hello')));
    expect(Array.from(base64ToBytes('AAECAwQ='))).toEqual([0, 1, 2, 3, 4]);
    expect(base64ToBytes(bytesToBase64(Uint8Array.from([0, 255, 128, 1, 2, 3])))).toEqual(
      Uint8Array.from([0, 255, 128, 1, 2, 3]),
    );
    expect(() => base64ToBytes('not base64!')).toThrow();
    expect(() => base64ToBytes('abc')).toThrow();
    expect(() => base64ToBytes('ab=c')).toThrow();
  });

  test('hex helpers round-trip and validate', () => {
    const bytes = Uint8Array.from([0, 1, 15, 16, 127, 128, 254, 255]);
    expect(bytesToHex(bytes)).toBe('00010f107f80feff');
    expect(hexToBytes('00010f107f80feff')).toEqual(bytes);
    expect(() => hexToBytes('abc')).toThrow();
    expect(() => hexToBytes('zz')).toThrow();
  });

  test('constant-time comparison compares content and length', () => {
    expect(constantTimeEqual(Uint8Array.from([1, 2, 3]), Uint8Array.from([1, 2, 3]))).toBe(true);
    expect(constantTimeEqual(Uint8Array.from([1, 2, 3]), Uint8Array.from([1, 2, 4]))).toBe(false);
    expect(constantTimeEqual(Uint8Array.from([1, 2]), Uint8Array.from([1, 2, 0]))).toBe(false);
  });
});

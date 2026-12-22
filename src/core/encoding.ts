const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const BASE64_LOOKUP: Record<string, number> = {};
for (let index = 0; index < BASE64_ALPHABET.length; index += 1) {
  BASE64_LOOKUP[BASE64_ALPHABET[index]!] = index;
}

/** UTF-8 encode without relying on TextEncoder being present in the JS engine. */
export function utf8ToBytes(input: string): Uint8Array {
  const bytes: number[] = [];
  for (let index = 0; index < input.length; index += 1) {
    let code = input.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = index + 1 < input.length ? input.charCodeAt(index + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        index += 1;
      } else {
        code = 0xfffd;
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      code = 0xfffd;
    }

    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return Uint8Array.from(bytes);
}

/** UTF-8 decode with replacement for malformed sequences. */
export function bytesToUtf8(input: Uint8Array): string {
  const codePoints: number[] = [];
  let index = 0;
  while (index < input.length) {
    const first = input[index]!;
    if (first < 0x80) {
      codePoints.push(first);
      index += 1;
      continue;
    }

    let needed = 0;
    let code = 0;
    let minimum = 0;
    if ((first & 0xe0) === 0xc0) {
      needed = 1;
      code = first & 0x1f;
      minimum = 0x80;
    } else if ((first & 0xf0) === 0xe0) {
      needed = 2;
      code = first & 0x0f;
      minimum = 0x800;
    } else if ((first & 0xf8) === 0xf0) {
      needed = 3;
      code = first & 0x07;
      minimum = 0x10000;
    } else {
      codePoints.push(0xfffd);
      index += 1;
      continue;
    }

    if (index + needed >= input.length + 0 && index + needed > input.length - 1) {
      if (index + needed > input.length - 1) {
        codePoints.push(0xfffd);
        break;
      }
    }

    let valid = true;
    for (let offset = 1; offset <= needed; offset += 1) {
      const byte = input[index + offset];
      if (byte === undefined || (byte & 0xc0) !== 0x80) {
        valid = false;
        break;
      }
      code = (code << 6) | (byte & 0x3f);
    }

    if (!valid || code < minimum || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) {
      codePoints.push(0xfffd);
      index += 1;
      continue;
    }

    codePoints.push(code);
    index += needed + 1;
  }

  let output = '';
  for (const codePoint of codePoints) {
    output += String.fromCodePoint(codePoint);
  }
  return output;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let output = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const b0 = bytes[index]!;
    const b1 = index + 1 < bytes.length ? bytes[index + 1]! : 0;
    const b2 = index + 2 < bytes.length ? bytes[index + 2]! : 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    output += BASE64_ALPHABET[(triple >> 18) & 63];
    output += BASE64_ALPHABET[(triple >> 12) & 63];
    output += index + 1 < bytes.length ? BASE64_ALPHABET[(triple >> 6) & 63] : '=';
    output += index + 2 < bytes.length ? BASE64_ALPHABET[triple & 63] : '=';
  }
  return output;
}

export function base64ToBytes(input: string): Uint8Array {
  const value = input.replace(/\s+/g, '');
  if (value.length === 0) return new Uint8Array(0);
  if (value.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(value)) {
    throw new Error('Invalid base64 data.');
  }

  const output: number[] = [];

  for (let index = 0; index < value.length; index += 4) {
    const c0 = value[index]!;
    const c1 = value[index + 1]!;
    const c2 = value[index + 2]!;
    const c3 = value[index + 3]!;
    const n0 = BASE64_LOOKUP[c0];
    const n1 = BASE64_LOOKUP[c1];
    if (n0 === undefined || n1 === undefined) throw new Error('Invalid base64 data.');
    const n2 = c2 === '=' ? 0 : BASE64_LOOKUP[c2];
    const n3 = c3 === '=' ? 0 : BASE64_LOOKUP[c3];
    if (n2 === undefined || n3 === undefined) throw new Error('Invalid base64 data.');
    if ((c2 === '=' || c3 === '=') && index + 4 !== value.length) {
      throw new Error('Invalid base64 padding.');
    }

    // Padding applies to this four-character group only.
    // "x===" is impossible; one '=' drops one byte, two '=' drop two bytes.
    const missingBytes = c2 === '=' ? 2 : c3 === '=' ? 1 : 0;
    const triple = (n0 << 18) | (n1 << 12) | (n2 << 6) | n3;
    output.push((triple >> 16) & 0xff);
    if (missingBytes < 2) output.push((triple >> 8) & 0xff);
    if (missingBytes === 0) output.push(triple & 0xff);
  }

  return Uint8Array.from(output);
}

export function bytesToHex(bytes: Uint8Array): string {
  let output = '';
  for (const byte of bytes) {
    output += byte.toString(16).padStart(2, '0');
  }
  return output;
}

export function hexToBytes(hex: string): Uint8Array {
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) {
    throw new Error('Invalid hex data.');
  }
  const output = new Uint8Array(hex.length / 2);
  for (let index = 0; index < output.length; index += 1) {
    output[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  }
  return output;
}

/** Compare two byte arrays without an early exit on the first mismatch. */
export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) {
    diff |= a[index]! ^ b[index]!;
  }
  return diff === 0;
}

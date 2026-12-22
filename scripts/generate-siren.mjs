// Generates the short siren notification sound used for overdue alarms.
// Run with: node scripts/generate-siren.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sampleRate = 44100;
const durationSeconds = 2.4;
const cycles = 4;
const cycleSeconds = durationSeconds / cycles;
const sampleCount = Math.round(sampleRate * durationSeconds);
const pcm = Buffer.alloc(sampleCount * 2);

let phase = 0;
for (let i = 0; i < sampleCount; i += 1) {
  const t = i / sampleRate;
  const position = (t % cycleSeconds) / cycleSeconds;
  // Sweep up then down between two tones to make a clear siren wail.
  const triangle = position < 0.5 ? position * 2 : (1 - position) * 2;
  const frequency = 620 + triangle * 560;
  phase += (2 * Math.PI * frequency) / sampleRate;

  const edgeSeconds = Math.min(position * cycleSeconds, (1 - position) * cycleSeconds, 0.02);
  const envelope = Math.max(0, edgeSeconds / 0.02);
  const sample = (Math.sin(phase) * 0.55 + Math.sin(phase * 2) * 0.12) * envelope;
  const value = Math.max(-32768, Math.min(32767, Math.round(sample * 32767)));
  pcm.writeInt16LE(value, i * 2);
}

const header = Buffer.alloc(44);
header.write('RIFF', 0);
header.writeUInt32LE(36 + pcm.length, 4);
header.write('WAVE', 8);
header.write('fmt ', 12);
header.writeUInt32LE(16, 16);
header.writeUInt16LE(1, 20); // PCM
header.writeUInt16LE(1, 22); // mono
header.writeUInt32LE(sampleRate, 24);
header.writeUInt32LE(sampleRate * 2, 28);
header.writeUInt16LE(2, 32);
header.writeUInt16LE(16, 34);
header.write('data', 36);
header.writeUInt32LE(pcm.length, 40);

const outDir = resolve(root, 'assets/sounds');
mkdirSync(outDir, { recursive: true });
const outPath = resolve(outDir, 'siren.wav');
writeFileSync(outPath, Buffer.concat([header, pcm]));
console.log(`Wrote ${outPath} (${(pcm.length + 44).toLocaleString()} bytes)`);

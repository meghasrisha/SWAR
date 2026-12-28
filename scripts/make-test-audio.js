import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const OUTPUT_DIR = path.join(ROOT_DIR, 'test-audio');

const envPath = path.join(ROOT_DIR, '.env');
if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

const TTS_MODEL = process.env.GEMINI_TTS_MODEL?.trim() || 'gemini-3.8-flash-tts';
const VOICE_NAME = 'Kore';

const CLIPS = [
  {
    filename: 'danger.wav',
    text: 'మూడో రోజు విజిట్. తల్లికి జ్వరం ఉంది. పాప పాలు తక్కువ తాగుతోంది.',
  },
  {
    filename: 'healthy.wav',
    text: 'ఏడో రోజు విజిట్. తల్లి, పాప ఇద్దరూ బాగున్నారు.',
  },
  {
    filename: 'missing.wav',
    text: 'మూడో రోజు విజిట్. తల్లి బాగుంది.',
  },
];

function wrapPcmAsWav(pcmBuffer, { sampleRate = 24000, channels = 1, bitsPerSample = 16 } = {}) {
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const dataSize = pcmBuffer.length;
  const header = Buffer.alloc(44);

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcmBuffer]);
}

function parseSampleRate(mimeType, fallback = 24000) {
  const match = String(mimeType || '').match(/rate=(\d+)/i);
  return match ? Number(match[1]) : fallback;
}

function ensureWavBuffer(rawBuffer, mimeType) {
  if (rawBuffer.length >= 12 && rawBuffer.subarray(0, 4).toString('ascii') === 'RIFF') {
    return rawBuffer;
  }
  const sampleRate = parseSampleRate(mimeType, 24000);
  return wrapPcmAsWav(rawBuffer, { sampleRate, channels: 1, bitsPerSample: 16 });
}

function writeSilenceWav(outputPath, durationSeconds = 5, sampleRate = 24000) {
  const pcmSilence = Buffer.alloc(durationSeconds * sampleRate * 2); // 16-bit mono zeros
  const wavBuffer = wrapPcmAsWav(pcmSilence, {
    sampleRate,
    channels: 1,
    bitsPerSample: 16,
  });
  fs.writeFileSync(outputPath, wavBuffer);
  return wavBuffer.length;
}

async function generateClip(ai, { filename, text }) {
  const response = await ai.models.generateContent({
    model: TTS_MODEL,
    contents: text,
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: VOICE_NAME,
          },
        },
      },
    },
  });

  const parts = response?.candidates?.[0]?.content?.parts || [];
  const audioPart = parts.find((part) => part?.inlineData?.data);
  if (!audioPart) {
    throw new Error(`No audio data returned for ${filename}.`);
  }

  const rawBuffer = Buffer.from(audioPart.inlineData.data, 'base64');
  const mimeType = audioPart.inlineData.mimeType || '';
  const wavBuffer = ensureWavBuffer(rawBuffer, mimeType);
  const outPath = path.join(OUTPUT_DIR, filename);
  fs.writeFileSync(outPath, wavBuffer);

  console.log(`Saved ${filename} (${wavBuffer.length} bytes, source mime: ${mimeType || 'unknown'})`);
}

async function main() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    console.error('Error: GEMINI_API_KEY is missing in .env or environment.');
    process.exit(1);
  }

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const ai = new GoogleGenAI({ apiKey });

  console.log(`Using Gemini TTS model: ${TTS_MODEL}`);

  for (const clip of CLIPS) {
    await generateClip(ai, clip);
  }

  const silentPath = path.join(OUTPUT_DIR, 'silent.wav');
  const silentBytes = writeSilenceWav(silentPath, 5, 24000);
  console.log(`Saved silent.wav (${silentBytes} bytes, 5s silence, no Gemini call)`);
}

main().catch((err) => {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  let msg = err?.message || String(err);
  if (apiKey && msg.includes(apiKey)) {
    msg = msg.split(apiKey).join('[REDACTED]');
  }
  console.error('Failed to generate test audio:', msg);
  process.exit(1);
});

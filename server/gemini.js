import { GoogleGenAI } from '@google/genai';

export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
export const DEFAULT_TTS_MODEL = 'gemini-3.8-flash-tts';

export class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'AppError';
    this.status = status;
  }
}

let testClient = null;
// Used only by the automated tests in /test. The running app never calls this.
export function setClientForTests(client) {
  testClient = client;
}

export function requireApiKey() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey && !testClient) {
    throw new AppError(503, 'API key missing. Set GEMINI_API_KEY in the server environment.');
  }
  return apiKey;
}

export function redact(message) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const text = String(message || 'Unexpected error.');
  return apiKey ? text.split(apiKey).join('[REDACTED]') : text;
}

function getClient() {
  const apiKey = requireApiKey();
  return testClient || new GoogleGenAI({ apiKey });
}

async function callGemini(request) {
  const ai = getClient();
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await ai.models.generateContent(request);
    } catch (err) {
      const status = Number(err?.status);
      if (attempt === 0 && (status === 500 || status === 503)) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
        continue;
      }
      if (status === 429) {
        throw new AppError(429, 'Gemini usage limit reached. Wait a minute, then retry.');
      }
      // Never pass a Gemini 401/403/404 through as if it were the visitor's fault.
      throw new AppError(502, `Gemini API error: ${redact(err?.message)}`);
    }
  }
}

export async function generateJson({ parts, schema }) {
  const response = await callGemini({
    model: process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL,
    contents: [{ role: 'user', parts }],
    config: { responseMimeType: 'application/json', responseSchema: schema, temperature: 0 },
  });
  const text = response?.text;
  if (typeof text !== 'string' || !text.trim()) {
    throw new AppError(502, 'Gemini returned an empty response. Please retry.');
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError(502, 'Gemini returned invalid JSON that could not be parsed. Please retry.');
  }
}

function pcmToWav(pcm, sampleRate) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

const speechCache = new Map();

// Only fixed checklist questions are spoken, so caching holds no visit data.
export function speakQuestion(id, text) {
  if (!speechCache.has(id)) {
    const job = (async () => {
      const response = await callGemini({
        model: process.env.GEMINI_TTS_MODEL?.trim() || DEFAULT_TTS_MODEL,
        contents: text,
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } },
        },
      });
      const part = (response?.candidates?.[0]?.content?.parts || []).find((p) => p?.inlineData?.data);
      if (!part) throw new AppError(502, 'Gemini returned no audio for this question.');
      const raw = Buffer.from(part.inlineData.data, 'base64');
      if (raw.subarray(0, 4).toString('ascii') === 'RIFF') return raw;
      const rate = Number(/rate=(\d+)/i.exec(part.inlineData.mimeType || '')?.[1]) || 24000;
      return pcmToWav(raw, rate);
    })();
    job.catch(() => speechCache.delete(id));
    speechCache.set(id, job);
  }
  return speechCache.get(id);
}

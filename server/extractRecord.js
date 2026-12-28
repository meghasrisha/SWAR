import { GoogleGenAI, Type } from '@google/genai';

export const NOT_MENTIONED = 'not mentioned';
export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

export class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'AppError';
    this.status = status;
  }
}

const SUPPORTED_AUDIO_MIME_TYPES = new Set([
  'audio/aac',
  'audio/x-aac',
  'audio/flac',
  'audio/mp3',
  'audio/m4a',
  'audio/mpeg',
  'audio/mpga',
  'audio/mp4',
  'audio/ogg',
  'audio/pcm',
  'audio/wav',
  'audio/webm',
  'audio/3gpp',
  'audio/amr',
]);

const EXTENSION_MIME_MAP = {
  '.webm': 'audio/webm',
  '.mp3': 'audio/mpeg',
  '.mpeg': 'audio/mpeg',
  '.mpga': 'audio/mpga',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.mp4': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.3gp': 'audio/3gpp',
  '.amr': 'audio/amr',
};

const MIME_ALIAS_MAP = {
  'video/webm': 'audio/webm',
  'video/mp4': 'audio/mp4',
  'audio/x-wav': 'audio/wav',
  'audio/wave': 'audio/wav',
  'audio/x-m4a': 'audio/mp4',
  'audio/m4a': 'audio/mp4',
  'audio/mp3': 'audio/mpeg',
  'audio/x-mpeg': 'audio/mpeg',
  'audio/x-flac': 'audio/flac',
};

export function normalizeAudioMimeType(rawMime, filename = '') {
  const baseMime = String(rawMime || '')
    .split(';')[0]
    .trim()
    .toLowerCase();

  if (baseMime && MIME_ALIAS_MAP[baseMime]) {
    return MIME_ALIAS_MAP[baseMime];
  }

  if (baseMime && SUPPORTED_AUDIO_MIME_TYPES.has(baseMime)) {
    return baseMime;
  }

  const lowerName = String(filename || '').toLowerCase();
  const dotIndex = lowerName.lastIndexOf('.');
  if (dotIndex !== -1) {
    const ext = lowerName.slice(dotIndex);
    if (EXTENSION_MIME_MAP[ext]) {
      return EXTENSION_MIME_MAP[ext];
    }
  }

  if (baseMime.startsWith('audio/')) {
    return baseMime;
  }

  throw new AppError(
    400,
    `Unsupported audio format (${rawMime || 'unknown'}). Please record in the browser or upload a standard audio file (webm, mp3, wav, m4a, ogg, mp4, flac, aac).`
  );
}

const EVIDENCE_KEYS = [
  'visit_day',
  'mother.condition',
  'mother.symptoms',
  'mother.temperature',
  'newborn.condition',
  'newborn.symptoms',
  'newborn.feeding',
  'newborn.temperature',
];

export const CONDITION_VALUES = [
  'symptoms reported',
  'reported well',
  'not mentioned',
];

const VISIT_RECORD_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    speech_detected: {
      type: Type.BOOLEAN,
      description:
        'True ONLY if clear, intelligible human speech is actually audible in the audio. Must be false if the audio is silent, blank, or only background noise/static.',
    },
    transcript_te: {
      type: Type.STRING,
      description:
        'Exact transcription of the spoken voice note in Telugu script (keeping any English terms as spoken).',
    },
    translation_en: {
      type: Type.STRING,
      description: 'Accurate English translation of the spoken voice note.',
    },
    visit_day: {
      type: Type.STRING,
      description:
        'Postnatal visit day explicitly mentioned (e.g., "Day 3"), or exact string "not mentioned".',
    },
    mother: {
      type: Type.OBJECT,
      properties: {
        condition: {
          type: Type.STRING,
          enum: CONDITION_VALUES,
          description:
            'Overall mother condition based ONLY on what was said: "symptoms reported" if any symptom or problem was mentioned, "reported well" if explicitly said to be fine/well with no symptoms, or "not mentioned" if mother was not mentioned.',
        },
        symptoms: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description:
            'List of mother symptoms explicitly mentioned in English. Empty array if no symptoms were mentioned.',
        },
        temperature: {
          type: Type.STRING,
          description:
            'Mother temperature reading explicitly stated (e.g., "101 F"), or exact string "not mentioned" if no temperature value was spoken.',
        },
      },
      required: ['condition', 'symptoms', 'temperature'],
    },
    newborn: {
      type: Type.OBJECT,
      properties: {
        condition: {
          type: Type.STRING,
          enum: CONDITION_VALUES,
          description:
            'Overall newborn condition based ONLY on what was said: "symptoms reported" if any symptom or feeding/health concern (such as feeding less) was mentioned, "reported well" if explicitly said to be fine/well with no concerns, or "not mentioned" if newborn was not mentioned.',
        },
        symptoms: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description:
            'List of newborn symptoms explicitly mentioned in English. Empty array if no symptoms were mentioned.',
        },
        feeding: {
          type: Type.STRING,
          description:
            'Newborn feeding status explicitly mentioned in English (e.g., "feeding less"), or exact string "not mentioned".',
        },
        temperature: {
          type: Type.STRING,
          description:
            'Newborn temperature reading explicitly stated, or exact string "not mentioned" if no temperature value was spoken.',
        },
      },
      required: ['condition', 'symptoms', 'feeding', 'temperature'],
    },
    evidence: {
      type: Type.OBJECT,
      description:
        'Exact short phrases copied from transcript_te supporting each extracted field. Use empty string if not mentioned.',
      properties: {
        visit_day: { type: Type.STRING },
        'mother.condition': { type: Type.STRING },
        'mother.symptoms': { type: Type.STRING },
        'mother.temperature': { type: Type.STRING },
        'newborn.condition': { type: Type.STRING },
        'newborn.symptoms': { type: Type.STRING },
        'newborn.feeding': { type: Type.STRING },
        'newborn.temperature': { type: Type.STRING },
      },
      required: EVIDENCE_KEYS,
    },
  },
  required: [
    'speech_detected',
    'transcript_te',
    'translation_en',
    'visit_day',
    'mother',
    'newborn',
    'evidence',
  ],
};

const EXTRACTION_PROMPT = `You are transcribing and extracting a postnatal home-visit voice note spoken by an ASHA community health worker in Telugu (possibly mixed with English terms).

CRITICAL FIRST CHECK — SILENCE / NO SPEECH:
- Listen carefully to the audio first. If the audio is completely silent, contains only background noise/static, or has NO intelligible human speech, set speech_detected to false, set transcript_te and translation_en to "", set all scalar fields to "not mentioned", set symptoms arrays to [], and set all evidence values to "".
- NEVER invent, guess, or hallucinate a sample visit when the audio is silent or unintelligible.

Follow these rules strictly when speech IS present (speech_detected = true):
1. transcript_te: Transcribe the spoken audio verbatim in Telugu script. Keep English words if spoken in English. If the audio is silent or unintelligible, return an empty string "".
2. translation_en: Provide an accurate, literal English translation of transcript_te.
3. Extract ONLY facts explicitly spoken in the audio. NEVER guess, infer, or invent any medical details.
4. For scalar fields (visit_day, mother.temperature, newborn.feeding, newborn.temperature):
   - If the detail was NOT explicitly spoken, set the value to the exact string "not mentioned".
   - IMPORTANT: Saying "fever" is a symptom, NOT a temperature reading. If fever is mentioned without a thermometer reading, include "fever" in symptoms and set temperature to "not mentioned".
5. For mother.condition and newborn.condition, choose EXACTLY one of:
   - "symptoms reported": if any symptom, illness, or concerning sign (including poor/reduced feeding such as "feeding less" or "drinking less milk") was spoken for that person.
   - "reported well": if the speaker explicitly stated that person is fine, well, healthy, or doing well (and reported no symptoms or feeding problems for them).
   - "not mentioned": if that person's condition was NOT mentioned at all in the audio.
6. For mother.symptoms and newborn.symptoms:
   - List each explicitly mentioned symptom as a concise English string.
   - If no symptoms were mentioned for that person, or if the speaker only said they are fine/well, return an empty array [].
7. For evidence:
   - For each field that was mentioned, copy the exact words from transcript_te that support that field.
   - For fields that are "not mentioned" or have no symptoms, set the evidence value to "".
8. Do not provide diagnosis, advice, or extra commentary.`;

const EMPTY_SENTINELS = new Set([
  '',
  'not mentioned',
  'none',
  'n/a',
  'na',
  'unknown',
  'null',
  'undefined',
  'not stated',
  'not specified',
  'not reported',
]);

function normalizeScalar(value, fieldName) {
  if (typeof value !== 'string') {
    throw new AppError(502, `Model response failed validation: "${fieldName}" must be a string.`);
  }
  const trimmed = value.trim();
  if (EMPTY_SENTINELS.has(trimmed.toLowerCase())) {
    return NOT_MENTIONED;
  }
  return trimmed;
}

function normalizeCondition(value, fieldName) {
  if (typeof value !== 'string') {
    throw new AppError(502, `Model response failed validation: "${fieldName}" must be a string.`);
  }
  const normalized = value.trim().toLowerCase();
  if (!CONDITION_VALUES.includes(normalized)) {
    throw new AppError(
      502,
      `Model response failed validation: "${fieldName}" must be one of ${CONDITION_VALUES.join(', ')}.`
    );
  }
  return normalized;
}

function normalizeSymptoms(value, fieldName) {
  if (!Array.isArray(value)) {
    throw new AppError(502, `Model response failed validation: "${fieldName}" must be an array.`);
  }
  const cleaned = [];
  for (const item of value) {
    if (typeof item !== 'string') {
      throw new AppError(
        502,
        `Model response failed validation: every entry in "${fieldName}" must be a string.`
      );
    }
    const trimmed = item.trim();
    if (trimmed && !EMPTY_SENTINELS.has(trimmed.toLowerCase())) {
      cleaned.push(trimmed);
    }
  }
  return cleaned;
}

export function validateVisitRecord(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new AppError(502, 'Model response failed validation: expected a JSON object.');
  }

  if (raw.speech_detected === false) {
    throw new AppError(
      422,
      'No speech was detected in the audio. Please speak clearly and try again.'
    );
  }

  if (typeof raw.transcript_te !== 'string' || typeof raw.translation_en !== 'string') {
    throw new AppError(
      502,
      'Model response failed validation: transcript_te and translation_en must be strings.'
    );
  }

  const transcriptTe = raw.transcript_te.trim();
  const translationEn = raw.translation_en.trim();

  if (!transcriptTe && !translationEn) {
    throw new AppError(
      422,
      'No speech was detected in the audio. Please speak clearly and try again.'
    );
  }

  if (!raw.mother || typeof raw.mother !== 'object' || Array.isArray(raw.mother)) {
    throw new AppError(502, 'Model response failed validation: "mother" object is missing.');
  }

  if (!raw.newborn || typeof raw.newborn !== 'object' || Array.isArray(raw.newborn)) {
    throw new AppError(502, 'Model response failed validation: "newborn" object is missing.');
  }

  if (!raw.evidence || typeof raw.evidence !== 'object' || Array.isArray(raw.evidence)) {
    throw new AppError(502, 'Model response failed validation: "evidence" object is missing.');
  }

  const evidence = {};
  for (const key of EVIDENCE_KEYS) {
    const val = raw.evidence[key];
    if (typeof val === 'string' && val.trim()) {
      evidence[key] = val.trim();
    }
  }

  return {
    transcript_te: transcriptTe,
    translation_en: translationEn,
    visit_day: normalizeScalar(raw.visit_day, 'visit_day'),
    mother: {
      condition: normalizeCondition(raw.mother.condition, 'mother.condition'),
      symptoms: normalizeSymptoms(raw.mother.symptoms, 'mother.symptoms'),
      temperature: normalizeScalar(raw.mother.temperature, 'mother.temperature'),
    },
    newborn: {
      condition: normalizeCondition(raw.newborn.condition, 'newborn.condition'),
      symptoms: normalizeSymptoms(raw.newborn.symptoms, 'newborn.symptoms'),
      feeding: normalizeScalar(raw.newborn.feeding, 'newborn.feeding'),
      temperature: normalizeScalar(raw.newborn.temperature, 'newborn.temperature'),
    },
    evidence,
  };
}

function sanitizeErrorMessage(message) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  let safe = String(message || 'Unexpected error while extracting record.');
  if (apiKey && safe.includes(apiKey)) {
    safe = safe.split(apiKey).join('[REDACTED]');
  }
  return safe;
}

function isSilentPcmWav(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 44) return false;
  if (buffer.subarray(0, 4).toString('ascii') !== 'RIFF') return false;
  if (buffer.subarray(8, 12).toString('ascii') !== 'WAVE') return false;
  const audioFormat = buffer.readUInt16LE(20);
  const bitsPerSample = buffer.readUInt16LE(34);
  if (audioFormat !== 1 || bitsPerSample !== 16) return false;

  // Locate the 'data' subchunk
  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.subarray(offset, offset + 4).toString('ascii');
    const chunkSize = buffer.readUInt32LE(offset + 4);
    offset += 8;
    if (chunkId === 'data') {
      const end = Math.min(buffer.length, offset + chunkSize);
      let maxAbs = 0;
      for (let i = offset; i + 1 < end; i += 2) {
        const sample = Math.abs(buffer.readInt16LE(i));
        if (sample > maxAbs) maxAbs = sample;
        if (maxAbs > 150) return false; // clearly non-silent 16-bit PCM
      }
      return true;
    }
    offset += chunkSize + (chunkSize % 2);
  }
  return false;
}

export async function extractVisitRecordFromAudio({ buffer, mimeType, filename }) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new AppError(
      503,
      'API key missing. Set GEMINI_API_KEY in the server environment.'
    );
  }

  const resolvedMimeType = normalizeAudioMimeType(mimeType, filename);
  if (resolvedMimeType === 'audio/wav' && isSilentPcmWav(buffer)) {
    throw new AppError(
      422,
      'No speech was detected in the audio. Please speak clearly and try again.'
    );
  }
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;

  const ai = new GoogleGenAI({ apiKey });

  let response;
  try {
    response = await ai.models.generateContent({
      model,
      contents: [
        {
          inlineData: {
            mimeType: resolvedMimeType,
            data: buffer.toString('base64'),
          },
        },
        {
          text: EXTRACTION_PROMPT,
        },
      ],
      config: {
        responseMimeType: 'application/json',
        responseSchema: VISIT_RECORD_SCHEMA,
        temperature: 0,
      },
    });
  } catch (err) {
    const status = Number(err?.status) >= 400 && Number(err?.status) < 600 ? Number(err.status) : 502;
    throw new AppError(status, `Gemini API error: ${sanitizeErrorMessage(err?.message)}`);
  }

  const rawText = response?.text;
  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new AppError(502, 'Gemini returned an empty response. Please retry.');
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new AppError(502, 'Gemini returned invalid JSON that could not be parsed. Please retry.');
  }

  return validateVisitRecord(parsed);
}

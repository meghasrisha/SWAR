import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import { extractVisitRecordFromAudio } from './extractRecord.js';
import { AppError, redact, speakQuestion } from './gemini.js';
import { draftMessage, hearAnswer, matchDangerSigns } from './assist.js';
import { cleanRecord, evaluateFlags, loadGuideline, nextQuestion } from './rules.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

// Load .env if present (never log or expose its values)
const envFile = path.join(ROOT_DIR, '.env');
if (fs.existsSync(envFile) && typeof process.loadEnvFile === 'function') {
  try {
    process.loadEnvFile(envFile);
  } catch {
    // Allow server to start cleanly even if .env cannot be parsed
  }
}

const guideline = loadGuideline(path.join(ROOT_DIR, 'guideline.json'));

export const app = express();
app.use(express.json({ limit: '100kb' }));
const MAX_AUDIO_BYTES = 20 * 1024 * 1024; // 20 MB inline limit per Gemini docs

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_AUDIO_BYTES,
    files: 1,
  },
});

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    apiKeyConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
  });
});

app.get('/api/status', (_req, res) => {
  res.json({
    apiKeyConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
  });
});

function receiveAudio(req, res, next) {
  upload.single('audio')(req, res, (err) => {
    if (err?.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'Audio file is too large (20 MB maximum).' });
    }
    if (err) return res.status(400).json({ error: `Audio upload error: ${err.message}` });
    if (!req.file?.buffer?.length) {
      return res.status(400).json({ error: 'No audio file received. Record or upload a voice note first.' });
    }
    return next();
  });
}

const audioFrom = (req) => ({
  buffer: req.file.buffer,
  mimeType: req.body?.mimeType?.trim?.() || req.file.mimetype,
  filename: req.file.originalname,
});

const route = (handler) => async (req, res) => {
  try {
    await handler(req, res);
  } catch (err) {
    const status = err instanceof AppError ? err.status : 500;
    res.status(status).json({ error: redact(err?.message || 'Unexpected server error.') });
  }
};

function readRecord(req) {
  const record = cleanRecord(req.body?.record);
  if (!record) throw new AppError(400, 'Visit record is missing or incomplete.');
  return record;
}

const findQuestion = (id) => {
  const question = guideline.checklist.find((c) => c.id === id);
  if (!question) throw new AppError(404, 'Question not found.');
  return question;
};

app.get('/api/guideline', (_req, res) => {
  res.json({
    source: guideline.source,
    line_count: guideline.danger_signs.length,
    visit_schedule: guideline.visit_schedule || null,
  });
});

app.post('/api/extract', receiveAudio, route(async (req, res) => {
  res.json({ record: await extractVisitRecordFromAudio(audioFrom(req)) });
}));

// Gemini matches lines by id, then the server applies the form's rules.
app.post('/api/flags', route(async (req, res) => {
  const record = readRecord(req);
  const matches = await matchDangerSigns(record, guideline);
  res.json({ matches, flags: evaluateFlags({ record, matches, newSigns: req.body.newSigns || {}, guideline }) });
}));

// Same rules without a new Gemini call, for "Is this new?" answers.
app.post('/api/evaluate', route(async (req, res) => {
  const record = readRecord(req);
  const matches = Array.isArray(req.body.matches) ? req.body.matches : [];
  res.json({ flags: evaluateFlags({ record, matches, newSigns: req.body.newSigns || {}, guideline }) });
}));

app.post('/api/next-question', route(async (req, res) => {
  const asked = Array.isArray(req.body.asked) ? req.body.asked : [];
  res.json({ question: nextQuestion(readRecord(req), guideline, asked) });
}));

app.get('/api/question-audio/:id', route(async (req, res) => {
  const question = findQuestion(req.params.id);
  const wav = await speakQuestion(question.id, question.question_te);
  res.set({ 'Content-Type': 'audio/wav', 'Cache-Control': 'public, max-age=3600' }).send(wav);
}));

app.post('/api/answer', receiveAudio, route(async (req, res) => {
  const question = findQuestion(req.body?.questionId);
  res.json({ answer: await hearAnswer({ audio: audioFrom(req), question }) });
}));

app.post('/api/referral', route(async (req, res) => {
  if (req.body?.confirmed !== true) {
    throw new AppError(409, 'The ASHA must confirm the record before a message is drafted.');
  }
  const record = readRecord(req);
  const matches = Array.isArray(req.body.matches) ? req.body.matches : [];
  const flags = evaluateFlags({ record, matches, newSigns: req.body.newSigns || {}, guideline });
  res.json({ draft: await draftMessage({ record, flags }) });
}));

if (fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      return next();
    }
    return res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

app.use('/api', (err, _req, res, _next) => {
  res.status(400).json({ error: 'The request could not be read.' });
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API route not found.' });
});

const PORT = Number(process.env.PORT) || 8080;
const HOST = '0.0.0.0';

if (process.env.SWAR_NO_LISTEN !== '1') {
  app.listen(PORT, HOST, () => {
    const configured = Boolean(process.env.GEMINI_API_KEY?.trim());
    console.log(`SWAR server listening on http://${HOST}:${PORT}`);
    console.log(`API key configured: ${configured ? 'yes' : 'no (API key missing)'}`);
  });
}

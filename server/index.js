import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import { AppError, extractVisitRecordFromAudio } from './extractRecord.js';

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

const app = express();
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

app.post('/api/extract', (req, res, next) => {
  upload.single('audio')(req, res, (uploadErr) => {
    if (uploadErr) {
      if (uploadErr instanceof multer.MulterError) {
        if (uploadErr.code === 'LIMIT_FILE_SIZE') {
          return res
            .status(413)
            .json({ error: 'Audio file is too large (20 MB maximum).' });
        }
        return res.status(400).json({ error: `Audio upload error: ${uploadErr.message}` });
      }
      return res.status(400).json({ error: `Audio upload error: ${uploadErr.message}` });
    }
    return next();
  });
}, async (req, res) => {
  try {
    if (!req.file || !req.file.buffer || req.file.buffer.length === 0) {
      return res.status(400).json({ error: 'No audio file received. Record or upload a voice note first.' });
    }

    const clientMimeType =
      typeof req.body?.mimeType === 'string' && req.body.mimeType.trim()
        ? req.body.mimeType.trim()
        : req.file.mimetype;

    const record = await extractVisitRecordFromAudio({
      buffer: req.file.buffer,
      mimeType: clientMimeType,
      filename: req.file.originalname,
    });

    return res.json({ record });
  } catch (err) {
    if (err instanceof AppError) {
      return res.status(err.status).json({ error: err.message });
    }
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    let msg = err?.message || 'Unexpected server error.';
    if (apiKey && msg.includes(apiKey)) {
      msg = msg.split(apiKey).join('[REDACTED]');
    }
    return res.status(500).json({ error: msg });
  }
});

if (fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
  app.use(express.static(DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      return next();
    }
    return res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API route not found.' });
});

const PORT = Number(process.env.PORT) || 8080;
const HOST = '0.0.0.0';

app.listen(PORT, HOST, () => {
  const configured = Boolean(process.env.GEMINI_API_KEY?.trim());
  console.log(`SWAR server listening on http://${HOST}:${PORT}`);
  console.log(`API key configured: ${configured ? 'yes' : 'no (API key missing)'}`);
});

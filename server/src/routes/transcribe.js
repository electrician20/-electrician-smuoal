// הכתבה קולית: הממשק מקליט, שולח לכאן, ומקבל טקסט בעברית
const express = require('express');
const multer = require('multer');
const { requireRole } = require('../middleware/auth');
const { badRequest } = require('../lib/http');
const { PROVIDERS, transcribe, transcriptionSettings, isTranscriptionConfigured } = require('../lib/transcription');

const router = express.Router();
router.use(requireRole('admin', 'office', 'worker', 'contractor'));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } });

router.get('/status', (_req, res) => {
  const t = transcriptionSettings();
  res.json({ enabled: isTranscriptionConfigured(), max_seconds: PROVIDERS[t.provider].maxSeconds });
});

router.post('/', upload.single('audio'), async (req, res) => {
  if (!req.file?.buffer?.length) throw badRequest('לא התקבלה הקלטה');
  const mimetype = String(req.file.mimetype || '');
  if (!/^(audio|video)\//.test(mimetype)) throw badRequest('הקובץ שהתקבל אינו הקלטה');
  const text = await transcribe(req.file.buffer, mimetype);
  res.json({ text });
});

module.exports = router;

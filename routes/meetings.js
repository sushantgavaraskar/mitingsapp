import express from 'express';
import { pool } from '../lib/db.js';
import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';
import { queues } from '../queues.js';

const router = express.Router();

router.post('/meetings', async (req, res) => {
  const { title, started_at, ended_at } = req.body || {};
  const result = await pool.query(
    'INSERT INTO meetings(title, started_at, ended_at) VALUES ($1, $2, $3) RETURNING *',
    [title || null, started_at || null, ended_at || null]
  );
  res.status(201).json(result.rows[0]);
});

// Lazy-load multer from index to avoid circular imports
async function getUploadMiddleware() {
  const { default: multer } = await import('multer');
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);
  const uploadDir = process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads');
  fs.mkdirSync(uploadDir, { recursive: true });
  const storage = multer.diskStorage({
    destination: (_, __, cb) => cb(null, uploadDir),
    filename: (_, file, cb) => cb(null, `${Date.now()}-${file.originalname}`)
  });
  return multer({ storage }).single('audio');
}

router.post('/meetings/:id/audio', async (req, res) => {
  const upload = await getUploadMiddleware();
  upload(req, res, async (err) => {
    if (err) return res.status(400).json({ error: String(err) });
    const meetingId = Number(req.params.id);
    if (!req.file) return res.status(400).json({ error: 'No audio file' });

    await pool.query('UPDATE meetings SET audio_path=$1 WHERE id=$2', [req.file.path, meetingId]);
    await queues.transcribe.add('transcribe', { meetingId, audioPath: req.file.path });
    res.json({ ok: true, meetingId });
  });
});

router.post('/meetings/:id/transcript', async (req, res) => {
  const meetingId = Number(req.params.id);
  const { transcript } = req.body || {};
  if (!transcript) return res.status(400).json({ error: 'Missing transcript' });

  await pool.query('UPDATE meetings SET transcript=$1 WHERE id=$2', [transcript, meetingId]);
  await queues.llm.add('extract', { meetingId });
  res.json({ ok: true, meetingId });
});

router.get('/meetings/:id', async (req, res) => {
  const id = Number(req.params.id);
  const meeting = await pool.query('SELECT * FROM meetings WHERE id=$1', [id]);
  if (!meeting.rows[0]) return res.status(404).json({ error: 'Not found' });
  const actions = await pool.query('SELECT * FROM action_items WHERE meeting_id=$1 ORDER BY id', [id]);
  const decisions = await pool.query('SELECT * FROM decisions WHERE meeting_id=$1 ORDER BY id', [id]);
  res.json({ meeting: meeting.rows[0], action_items: actions.rows, decisions: decisions.rows });
});

router.get('/meetings', async (_req, res) => {
  const result = await pool.query('SELECT * FROM meetings ORDER BY created_at DESC LIMIT 100');
  res.json(result.rows);
});

export default router;



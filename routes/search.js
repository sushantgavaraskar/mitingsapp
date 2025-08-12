import express from 'express';
import { pool } from '../lib/db.js';
import { createEmbedding } from '../lib/embedding.js';

const router = express.Router();

router.post('/search', async (req, res) => {
  const { query } = req.body || {};
  if (!query) return res.status(400).json({ error: 'Missing query' });

  const vector = await createEmbedding(query);
  const vectorString = `[${vector.join(',')}]`;
  const result = await pool.query(
    `SELECT e.text, e.meeting_id, m.title, m.summary
     FROM embeddings e
     JOIN meetings m ON m.id = e.meeting_id
     ORDER BY e.embedding <-> $1::vector
     LIMIT 5`,
    [vectorString]
  );
  res.json(result.rows);
});

export default router;



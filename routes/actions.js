import express from 'express';
import { pool } from '../lib/db.js';

const router = express.Router();

router.patch('/actions/:id', async (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body || {};
  if (!status) return res.status(400).json({ error: 'Missing status' });

  const result = await pool.query('UPDATE action_items SET status=$1 WHERE id=$2 RETURNING *', [status, id]);
  if (!result.rows[0]) return res.status(404).json({ error: 'Not found' });
  res.json(result.rows[0]);
});

export default router;



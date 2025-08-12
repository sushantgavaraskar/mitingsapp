import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import express from 'express';
import { fileURLToPath } from 'url';
import { registerQueues } from './queues.js';
import { pool, ensureDatabaseReady } from './lib/db.js';
import meetingsRouter from './routes/meetings.js';
import actionsRouter from './routes/actions.js';
import searchRouter from './routes/search.js';
import { scheduleReminders } from './reminder.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '5mb' }));

const uploadDir = process.env.UPLOAD_DIR || path.join(__dirname, 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });

// Configure upload middleware without exporting from this module to avoid circular imports
let upload;
async function getUpload() {
  if (!upload) {
    const { default: multer } = await import('multer');
    const storage = multer.diskStorage({
      destination: (_, __, cb) => cb(null, uploadDir),
      filename: (_, file, cb) => cb(null, `${Date.now()}-${file.originalname}`)
    });
    upload = multer({ storage });
  }
  return upload;
}

app.get('/health', async (_req, res) => {
  const result = { status: 'ok', db: 'unknown', redis: 'unknown' };
  try {
    await pool.query('SELECT 1');
    result.db = 'up';
  } catch (err) {
    result.db = 'down';
    result.status = 'degraded';
    result.db_error = String(err);
  }
  // Redis check: queues are initialized with an ioredis connection
  try {
    // Lazy import to avoid circular
    const { default: IORedis } = await import('ioredis');
    const redisUrl = process.env.REDIS_URL;
    const forceTls = String(process.env.REDIS_TLS || '').toLowerCase() === 'true';
    const isTls = (typeof redisUrl === 'string' && redisUrl.startsWith('rediss://')) || forceTls;
    const tlsOptions = (() => {
      if (!isTls || !redisUrl) return undefined;
      try {
        const u = new URL(redisUrl);
        return {
          servername: u.hostname,
          rejectUnauthorized: false,
          minVersion: 'TLSv1.2'
        };
      } catch (_) {
        return { rejectUnauthorized: false, minVersion: 'TLSv1.2' };
      }
    })();
    const client = redisUrl
      ? new IORedis(redisUrl, { maxRetriesPerRequest: null, tls: tlsOptions })
      : new IORedis({
          host: process.env.REDIS_HOST || '127.0.0.1',
          port: Number(process.env.REDIS_PORT || 6379),
          password: process.env.REDIS_PASSWORD || undefined,
          maxRetriesPerRequest: null
        });
    await client.ping();
    await client.quit();
    result.redis = 'up';
  } catch (e) {
    result.redis = 'down';
    result.status = result.status === 'ok' ? 'degraded' : result.status;
    result.redis_error = String(e);
  }
  const code = result.status === 'ok' ? 200 : 503;
  res.status(code).json(result);
});

app.use(meetingsRouter);
app.use(actionsRouter);
app.use(searchRouter);

const port = Number(process.env.PORT || 3000);

// Register background workers in-process for simplicity
await registerQueues();

// Attempt DB readiness before starting server to ensure migrations are applied
await ensureDatabaseReady({ retries: 60, waitMs: 1000 });

// Start reminder cron
scheduleReminders();

app.listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
});



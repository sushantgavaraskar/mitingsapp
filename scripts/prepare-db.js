import 'dotenv/config';
import { ensureDatabaseReady } from '../lib/db.js';

const ready = await ensureDatabaseReady({ retries: 60, waitMs: 1000 });
if (!ready) {
  console.error('Database is not ready after waiting. Schema was not ensured.');
  process.exitCode = 1;
} else {
  console.log('Database prepared (extension and tables ensured).');
}



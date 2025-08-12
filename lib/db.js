import pkg from 'pg';
const { Pool } = pkg;

const databaseUrl = process.env.DATABASE_URL;
let poolConfig;
if (databaseUrl) {
  const enableSsl = String(process.env.PGSSL || '').toLowerCase();
  poolConfig = {
    connectionString: databaseUrl,
    ssl: enableSsl === 'true' || enableSsl === 'require' ? { rejectUnauthorized: false } : undefined
  };
} else {
  poolConfig = {
    host: process.env.PGHOST || 'localhost',
    port: Number(process.env.PGPORT || 5432),
    user: process.env.PGUSER || 'postgres',
    password: process.env.PGPASSWORD || 'postgres',
    database: process.env.PGDATABASE || 'meetings'
  };
}

export const pool = new Pool(poolConfig);

export async function migrate() {
  const schema = `
  CREATE EXTENSION IF NOT EXISTS vector;

  CREATE TABLE IF NOT EXISTS meetings (
    id SERIAL PRIMARY KEY,
    title TEXT,
    audio_path TEXT,
    transcript TEXT,
    summary TEXT,
    started_at TIMESTAMP,
    ended_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS action_items (
    id SERIAL PRIMARY KEY,
    meeting_id INT REFERENCES meetings(id) ON DELETE CASCADE,
    description TEXT,
    owner TEXT,
    due_date DATE,
    priority SMALLINT,
    confidence REAL,
    status TEXT DEFAULT 'open',
    created_at TIMESTAMP DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS decisions (
    id SERIAL PRIMARY KEY,
    meeting_id INT REFERENCES meetings(id) ON DELETE CASCADE,
    text TEXT,
    created_at TIMESTAMP DEFAULT NOW()
  );

  CREATE TABLE IF NOT EXISTS embeddings (
    id SERIAL PRIMARY KEY,
    meeting_id INT REFERENCES meetings(id) ON DELETE CASCADE,
    embedding vector(384),
    text TEXT
  );`;

  await pool.query(schema);

  // Helpful indexes
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_meetings_created_at ON meetings(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_action_items_meeting ON action_items(meeting_id);
    CREATE INDEX IF NOT EXISTS idx_decisions_meeting ON decisions(meeting_id);
    -- pgvector approximate index (HNSW) for faster semantic search
    DO $$ BEGIN
      CREATE INDEX IF NOT EXISTS idx_embeddings_vector ON embeddings USING hnsw (embedding vector_cosine_ops);
    EXCEPTION WHEN undefined_object THEN
      -- vector extension not available yet; ignore to keep startup resilient
      NULL;
    END $$;
  `);
}

export async function ensureDatabaseReady(options = {}) {
  const {
    retries = 0,
    waitMs = 1000
  } = options;

  let attempt = 0;
  // simple retry loop, but never throw to avoid crashing dev server
  // returns true if ready, false otherwise
  while (true) {
    try {
      await pool.query('SELECT 1');
      await migrate();
      return true;
    } catch (err) {
      attempt += 1;
      console.warn(`DB not ready (attempt ${attempt})`, String(err?.message || err));
      if (attempt > retries) return false;
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
}



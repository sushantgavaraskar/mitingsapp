Meeting Minutes & Action Item Tracker

### Overview
Privacy‑first backend service that captures meeting notes from audio or text, auto‑summarizes discussions, extracts decisions and action items, and enables semantic search across transcripts. Works fully offline with local transcription and a local LLM, or you can provide your own tools.

### Key Features
- Create and manage meetings with optional metadata (title, start/end time)
- Ingest audio recordings or paste existing transcripts
- Optional local transcription using Whisper and ffmpeg
- Optional local LLM extraction (summary, decisions, action items)
- Semantic search over transcripts using vector embeddings
- Daily reminders for upcoming action items (logged to the console by default)
- Health checks for core dependencies

### Tech Stack
- Runtime: Node.js (ES modules)
- Web framework: Express
- Database: PostgreSQL with pgvector extension for vector similarity search
- Caching/queues: Redis + BullMQ for background jobs
- Embeddings: @xenova/transformers (all‑MiniLM‑L6‑v2, 384‑dimensional, mean‑pooled, normalized)
- Transcription (optional): Whisper CLI + ffmpeg
- LLM extraction (optional): Local model via Ollama (e.g., llama3) invoked through the CLI
- Scheduling: node‑cron for daily reminders
- File uploads: multer (stored on disk)
- Containerization: Dockerfile; optional local infra via Docker Compose (Postgres + Redis)

### How It Works
1) Meeting capture
   - Create a meeting and optionally attach audio or a full transcript.
2) Transcription (optional)
   - When audio is provided, a background worker invokes a local Whisper command to generate a text transcript and stores it with the meeting.
3) Structured extraction (optional)
   - Another worker calls a local LLM through a CLI with a strict JSON prompt to extract:
     - Summary of the meeting
     - Action items (description, owner, due date, priority, confidence)
     - Decisions (list of key decisions)
   - The meeting’s structured fields and related tables are updated atomically.
4) Embedding & indexing
   - The transcript is chunked and embedded locally using all‑MiniLM‑L6‑v2; embeddings are saved in Postgres as vectors. An approximate index is created when the vector extension supports it.
5) Semantic search
   - Search queries are embedded the same way; results are ranked by vector similarity to return the most relevant transcript chunks with meeting context.
6) Reminders
   - A daily job checks for open action items due the next day and logs reminder messages. You can extend this to email, chat, or other channels.

### Capabilities and Behavior
- Resilient startup: the server waits for the database and applies migrations. If the vector extension is unavailable at first, index creation is deferred without crashing.
- TLS‑friendly Redis: supports secure connections where required.
- Idempotent extraction runs: previously extracted records for a meeting are cleared before inserting fresh results to avoid duplicates.
- Upload storage: files are written to a configurable upload directory on disk.

### Data Model (Conceptual)
- Meetings: metadata, audio path, transcript, summary, timestamps
- Action items: linked to a meeting; includes owner, due date, priority, confidence, and status
- Decisions: linked to a meeting; each record captures a single decision
- Embeddings: linked to a meeting; stores vector and the associated text chunk

### Local Development
Prerequisites
- Node.js 18+
- Optional for transcription: Python 3, Whisper, and ffmpeg
- Optional for extraction: Ollama with a suitable local model

Setup (without Docker)
1. Install dependencies
   ```bash
   npm install
   ```
2. Configure environment according to the example file in the repo (database and cache connections, optional tool commands, ports, etc.).
3. Initialize the database schema and start the dev server
   ```bash
   npm run prepare-db
   npm run dev
   ```

Optional: Local Infra (Docker Compose)
- You can spin up Postgres (with pgvector) and Redis locally, then run the same commands as above.

### Health & Operations
- A health‑check route verifies connectivity to the database and cache and reports an overall status.
- Background workers run in‑process and listen for transcription and extraction jobs.
- Daily reminders are scheduled for 9 AM server time.

### Customization
- Replace or augment transcription: point the worker to any CLI or service of your choice.
- Swap the LLM or adjust the prompt template used for extraction.
- Tune text chunk size for embeddings if you have unusually long transcripts.
- Wire reminders to your preferred notification channel.
- Adjust upload storage location and retention as needed.

### Deployment
- A production‑ready Dockerfile is provided. You can deploy to your platform of choice that supports containerized Node.js apps.
- Ensure your database supports the vector extension and that your cache service is reachable from the app.

### Troubleshooting (General)
- Database readiness: wait for the DB to accept connections, then run the provided initialization script.
- Vector extension: ensure your Postgres instance supports it; if index creation fails initially, the app will continue to run.
- Transcription: confirm Whisper and ffmpeg are installed and callable from the server environment.
- Local LLM: confirm the model is available and the CLI is callable from the server environment.
- Windows paths: when invoking external tools, prefer quoting paths. The app quotes arguments when calling command‑line tools.

### Notes on Privacy
- Transcription, embeddings, and extraction can all run locally. No meeting data needs to leave your machine unless you configure external services.


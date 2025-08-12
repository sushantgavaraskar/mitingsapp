import { exec } from 'child_process';
import { pool } from '../lib/db.js';
import { createEmbedding } from '../lib/embedding.js';
import { chunkText } from '../lib/text.js';

function buildPrompt(transcript) {
  return `You are an assistant that extracts structured meeting data.
Return STRICT JSON with keys: summary (string), action_items (array of {description, owner, due_date (YYYY-MM-DD or null), priority (1-5), confidence (0-1)}), decisions (array of strings).
Transcript:\n${transcript}`;
}

export async function handleLlmJob(job) {
  const { meetingId } = job.data;
  const ollama = process.env.OLLAMA_CMD || 'ollama';

  const { rows } = await pool.query('SELECT transcript FROM meetings WHERE id=$1', [meetingId]);
  const transcript = rows[0]?.transcript || '';
  if (!transcript) return { meetingId, error: 'No transcript' };

  const prompt = buildPrompt(transcript);
  const cmd = `${ollama} run llama3 "${prompt.replace(/"/g, '\\"')}"`;

  const llmJson = await new Promise((resolve, reject) => {
    exec(cmd, (err, stdout) => {
      if (err) return reject(err);
      try {
        // Try to parse JSON contained in output
        const match = stdout.match(/\{[\s\S]*\}/);
        const jsonText = match ? match[0] : stdout;
        resolve(JSON.parse(jsonText));
      } catch (e) {
        reject(new Error('Failed to parse LLM JSON output'));
      }
    });
  });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Clear previous extracted data to avoid duplicates on re-runs
    await client.query('DELETE FROM embeddings WHERE meeting_id = $1', [meetingId]);
    await client.query('DELETE FROM decisions WHERE meeting_id = $1', [meetingId]);
    await client.query('DELETE FROM action_items WHERE meeting_id = $1', [meetingId]);

    await client.query('UPDATE meetings SET summary=$1 WHERE id=$2', [llmJson.summary || null, meetingId]);

    if (Array.isArray(llmJson.decisions)) {
      for (const text of llmJson.decisions) {
        await client.query('INSERT INTO decisions(meeting_id, text) VALUES ($1, $2)', [meetingId, text]);
      }
    }

    if (Array.isArray(llmJson.action_items)) {
      for (const item of llmJson.action_items) {
        await client.query(
          `INSERT INTO action_items(meeting_id, description, owner, due_date, priority, confidence)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            meetingId,
            item.description || null,
            item.owner || null,
            item.due_date || null,
            item.priority ?? null,
            item.confidence ?? null
          ]
        );
      }
    }

    // Create embeddings for transcript chunks
    const chunks = chunkText(transcript, 800);
    for (const text of chunks) {
      const vector = await createEmbedding(text);
      const vectorString = `[${vector.join(',')}]`;
      await client.query(
        'INSERT INTO embeddings(meeting_id, embedding, text) VALUES ($1, $2::vector, $3)',
        [meetingId, vectorString, text]
      );
    }

    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }

  return { meetingId };
}



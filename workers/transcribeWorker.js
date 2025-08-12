import { exec } from 'child_process';
import fs from 'fs/promises';
import path from 'path';
import { pool } from '../lib/db.js';
import { queues } from '../queues.js';

export async function handleTranscriptionJob(job) {
  const { meetingId, audioPath } = job.data;
  const whisperCmd = process.env.WHISPER_CMD || 'whisper';

  const outputDir = path.dirname(audioPath);
  const cmd = `${whisperCmd} "${audioPath}" --model base --output_format txt --output_dir "${outputDir}"`;

  return new Promise((resolve, reject) => {
    exec(cmd, async (err) => {
      try {
        if (err) throw err;
        const base = path.parse(audioPath).name;
        const txtPath = path.join(outputDir, `${base}.txt`);
        const transcript = await fs.readFile(txtPath, 'utf8');

        await pool.query(
          'UPDATE meetings SET transcript=$1 WHERE id=$2',
          [transcript, meetingId]
        );

        await queues.llm.add('extract', { meetingId });
        resolve({ meetingId, transcriptLength: transcript.length });
      } catch (e) {
        reject(e);
      }
    });
  });
}



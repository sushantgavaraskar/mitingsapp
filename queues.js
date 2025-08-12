import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import { handleTranscriptionJob } from './workers/transcribeWorker.js';
import { handleLlmJob } from './workers/llmWorker.js';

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
const connection = redisUrl
  ? new IORedis(redisUrl, { maxRetriesPerRequest: null, tls: tlsOptions })
  : new IORedis({
      host: process.env.REDIS_HOST || '127.0.0.1',
      port: Number(process.env.REDIS_PORT || 6379),
      password: process.env.REDIS_PASSWORD || undefined,
      maxRetriesPerRequest: null
    });

export const queues = {
  transcribe: new Queue('transcribe', { connection }),
  llm: new Queue('llm', { connection })
};

export async function registerQueues() {
  new Worker('transcribe', handleTranscriptionJob, { connection });
  new Worker('llm', handleLlmJob, { connection });
}



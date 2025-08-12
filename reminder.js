import cron from 'node-cron';
import { pool } from './lib/db.js';

export function scheduleReminders() {
  // 9 AM daily
  cron.schedule('0 9 * * *', async () => {
    try {
      const { rows } = await pool.query(
        `SELECT * FROM action_items 
         WHERE due_date = CURRENT_DATE + INTERVAL '1 day' 
           AND status = 'open'`
      );
      for (const item of rows) {
        console.log(`Reminder: ${item.description} is due tomorrow!`);
      }
    } catch (e) {
      console.warn('Reminder job skipped (DB not ready):', String(e?.message || e));
    }
  });
}



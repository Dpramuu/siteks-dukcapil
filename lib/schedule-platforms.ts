import { pool } from './db';
import type { SchedulePlatform } from '@/app/components/schedules/types';
import type { RowDataPacket } from 'mysql2/promise';

export async function readSchedulePlatforms(userId: string) {
  const read = (withQueue: boolean) => pool.execute<(RowDataPacket & SchedulePlatform)[]>(
    `SELECT sp.id, sp.schedule_id, sp.platform, sp.is_uploaded, sp.uploaded_at,
            sp.created_at, sp.updated_at, ${withQueue ? 'j.state' : 'NULL'} AS delivery_state
     FROM schedule_platforms sp JOIN schedules s ON s.id = sp.schedule_id
     ${withQueue ? 'LEFT JOIN instagram_publications j ON j.platform_id = sp.id' : ''}
     WHERE s.user_id = ? ORDER BY sp.created_at ASC`,
    [userId],
  );
  const [rows] = await read(true).catch(error => {
    // Installations with manual checklists may not have the worker tables yet.
    if (error.code !== 'ER_NO_SUCH_TABLE') throw error;
    return read(false);
  });
  return rows.map(row => ({ ...row, is_uploaded: Boolean(row.is_uploaded) }));
}

import { getSessionUserId } from '@/lib/auth';
import { pool } from '@/lib/db';

export async function GET() {
  const userId = await getSessionUserId();
  if (!userId) return Response.json({ error: 'Silakan masuk kembali.' }, { status: 401 });
  try {
    const [rows] = await pool.execute(
      `SELECT sp.id, s.status, sp.is_uploaded, sp.uploaded_at, j.state AS delivery_state
       FROM schedules s JOIN schedule_platforms sp ON sp.schedule_id = s.id
       LEFT JOIN instagram_publications j ON j.platform_id=sp.id
       WHERE s.user_id = ?`,
      [userId],
    );
    return Response.json(rows, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch {
    return Response.json({ error: 'Status unggahan belum dapat diambil.' }, { status: 503 });
  }
}

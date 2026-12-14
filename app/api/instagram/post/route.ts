import type { RowDataPacket } from 'mysql2';
import { getSessionUserId } from '@/lib/auth';
import { pool } from '@/lib/db';
import { graph } from '@/lib/instagram';

export async function GET(request: Request) {
  const userId = await getSessionUserId();
  if (!userId) return new Response('Silakan masuk kembali.', { status: 401 });
  const id = new URL(request.url).searchParams.get('schedule');
  if (!id) return new Response('Pilih jadwal terlebih dahulu.', { status: 400 });

  try {
    const [rows] = await pool.execute<RowDataPacket[]>(
      `SELECT j.media_id FROM schedules s
       JOIN schedule_platforms sp ON sp.schedule_id = s.id
       JOIN instagram_publications j ON j.platform_id = sp.id
       WHERE s.id = ? AND s.user_id = ? AND sp.platform = 'Instagram'
         AND j.state = 'done' AND sp.is_uploaded = 1`,
      [id, userId],
    );
    const mediaId = rows[0]?.media_id;
    if (!mediaId || !/^\d+$/.test(mediaId))
      return new Response('Tautan unggahan belum tersedia.', { status: 404 });

    const { permalink } = await graph(mediaId + '?fields=permalink');
    const url = new URL(permalink);
    if (url.protocol === 'https:' && ['www.instagram.com', 'instagram.com'].includes(url.host))
      return Response.redirect(url, 302);
  } catch {
    return new Response('Gagal mengambil tautan Instagram. Coba lagi nanti.', { status: 502 });
  }
  return new Response('Tautan Instagram tidak valid.', { status: 502 });
}

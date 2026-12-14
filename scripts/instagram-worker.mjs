import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { pool } from '../lib/db.ts';

import { publishTikTok } from './publish-tiktok.mjs';
import { publishBuffer } from './publish-buffer.mjs';
import { listBufferTikTokChannels } from '../lib/buffer-tiktok.ts';
import { facebook, getFacebookPageId } from '../lib/facebook.ts';
import { graph, getInstagramAccountId } from '../lib/instagram.ts';

async function claimJob(db,id) {
    const [claim] = await db.execute(`UPDATE instagram_publications j
      JOIN schedule_platforms sp ON sp.id=j.platform_id JOIN schedules s ON s.id=sp.schedule_id
      SET j.state='publishing' WHERE j.platform_id=? AND j.state IN ('queued','draft_queued')
      AND sp.is_uploaded=0 AND s.status='scheduled' AND s.scheduled_for<=NOW()`, [id]);
    return Boolean(claim.affectedRows);
}

async function publishFacebook(db, job, url, video) {
  const id = job.platform_id;
  if (job.state === 'publishing') {
    if (!job.container_id) return;
    const result = await facebook(job.container_id + '?fields=status');
    if (result.status?.publishing_phase?.status === 'complete') return job.container_id;
    if (result.status?.video_status === 'error')
      await db.execute("UPDATE instagram_publications SET state='review' WHERE platform_id=?", [id]);
    return;
  }
  if (!video) {
    if (!await claimJob(db,id)) return;
    const result = await facebook(job.account_id + '/photos', { url, message: job.caption || '', published: 'true' });
    if (!result.id) throw new Error('Konfirmasi foto Facebook belum tersedia.');
    return result.post_id || result.id;
  }
  const path = job.account_id + '/video_reels';
  const session = await facebook(path, { upload_phase: 'start' });
  const uploadUrl = new URL(session.upload_url);
  if (uploadUrl.origin !== 'https://rupload.facebook.com' || !/^\d+$/.test(session.video_id))
    throw new Error('Sesi unggah Facebook tidak valid.');
  const upload = await fetch(uploadUrl, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60000),
    headers: { Authorization: 'OAuth ' + process.env.FACEBOOK_PAGE_ACCESS_TOKEN, file_url: url } });
  if (!upload.ok || !(await upload.json()).success) throw new Error('Transfer video ke Facebook gagal.');
  await db.execute('UPDATE instagram_publications SET container_id=? WHERE platform_id=?', [session.video_id,id]);
  if (!await claimJob(db,id)) return;
  const result = await facebook(path, { upload_phase: 'finish', video_id: session.video_id, video_state: 'PUBLISHED', description: job.caption || '' });
  if (!result.success) throw new Error('Konfirmasi Reel Facebook belum tersedia.');
}

async function processJob(db, job) {
  const id = job.platform_id;
  const video = /\.mp4$/i.test(job.image_url);
  const url = new URL(job.image_url);
  const prefix = '/' + process.env.CLOUDINARY_CLOUD_NAME + (video ? '/video/upload/' : '/image/upload/');
  if (url.origin !== 'https://res.cloudinary.com' || !url.pathname.startsWith(prefix) ||
      !/^v\d+\/simanten\/schedules\/[\da-f-]+\.(jpg|jpeg|png|webp|mp4)$/i.test(url.pathname.slice(prefix.length))) {
    await db.execute("UPDATE instagram_publications SET state='review' WHERE platform_id=?", [id]);
    throw new Error('URL media tidak sesuai dengan upload SIMANTEN.');
  }
  let mediaId = null;
  if (job.platform === 'TikTok') {
    if (!video) return;
    if (job.account_id.startsWith('buffer:')) {
      mediaId = await publishBuffer(db, job, url.href, claimJob);
      if (!mediaId) return;
    } else if (!await publishTikTok(db,job,url.href,claimJob)) return;
  } else if (job.platform === 'Facebook') {
    mediaId = await publishFacebook(db, job, url.href, video);
    if (!mediaId) return;
  } else {
    let container = job.container_id;
    if (!container) {
      const fields = video ? { video_url: url.href, media_type: 'REELS', share_to_feed: 'true' } :
        { image_url: url.origin + prefix + 'c_pad,ar_1:1,w_1080,b_white,f_jpg/' + url.pathname.slice(prefix.length) };
      const draft = await graph(job.account_id + '/media', { ...fields, caption: job.caption || '' });
      if (!/^\d+$/.test(String(draft.id))) throw new Error('ID container belum tersedia.');
      container = draft.id;
      await db.execute('UPDATE instagram_publications SET container_id=? WHERE platform_id=?', [container,id]);
    }
    const status = await graph(container + '?fields=status_code');
    if (status.status_code !== 'PUBLISHED') {
      if (['ERROR','EXPIRED'].includes(status.status_code)) {
        await db.execute("UPDATE instagram_publications SET state='review' WHERE platform_id=?", [id]);
        throw new Error('Container gagal atau kedaluwarsa. Periksa jadwal sebelum menjadwalkan ulang.');
      }
      if (status.status_code !== 'FINISHED' || job.state === 'publishing') return;
      if (!await claimJob(db,id)) return;
      const published = await graph(job.account_id + '/media_publish', { creation_id: container });
      if (!published.id) throw new Error('Konfirmasi publikasi belum tersedia.');
      mediaId = published.id;
    }

  }

  await db.beginTransaction();
  try {
    await db.execute("UPDATE instagram_publications SET state='done', media_id=? WHERE platform_id=?", [mediaId,id]);
    await db.execute('UPDATE schedule_platforms SET is_uploaded=1,uploaded_at=COALESCE(uploaded_at,NOW()) WHERE id=?',[id]);
    await db.execute(`UPDATE schedules SET status='published' WHERE id=? AND NOT EXISTS
      (SELECT 1 FROM schedule_platforms WHERE schedule_id=? AND is_uploaded=0)`,[job.schedule_id,job.schedule_id]);
    await db.commit();
  } catch (error) {
    await db.rollback();
    throw error;
  }
}

async function tick(account, platform) {
  const db = await pool.getConnection();
  try {
    const [[lock]] = await db.query("SELECT GET_LOCK('simanten_instagram_worker',0) AS acquired");
    if (!lock.acquired) return;
    const [jobs] = await db.execute(`SELECT j.*,sp.platform,sp.schedule_id,s.user_id,s.image_url,s.caption
      FROM instagram_publications j JOIN schedule_platforms sp ON sp.id=j.platform_id
      JOIN schedules s ON s.id=sp.schedule_id
      WHERE (?='TikTok' OR j.account_id=?) AND j.state IN ('queued','publishing','draft_queued','draft_sent')
      AND sp.platform=? AND sp.is_uploaded=0 AND s.status='scheduled'
      AND s.scheduled_for<=NOW() ORDER BY s.scheduled_for`,[platform,account,platform]);
    for (const job of jobs) {
      try { await processJob(db,job); }
      catch (error) {
        if (platform === 'TikTok' && error.status === 403 && error.path === 'video/init/' &&
            error.tikTokCode === 'unaudited_client_can_only_post_to_private_accounts') {
          await db.execute("UPDATE instagram_publications SET state='review' WHERE platform_id=? AND state='queued' AND container_id IS NULL", [job.platform_id]);
        }
        console.error(platform,job.platform_id,error.message);
      }
    }
  } finally {
    try { await db.query("SELECT RELEASE_LOCK('simanten_instagram_worker')"); }
    finally { db.release(); }
  }
}

try {
  if (process.argv.includes('--buffer-channels')) {
    const channels = await listBufferTikTokChannels();
    if (!channels.length) console.log('Hubungkan akun TikTok di Buffer terlebih dahulu.');
    for (const channel of channels) console.log(channel.name, 'BUFFER_TIKTOK_CHANNEL_ID=' + channel.id);
  } else if (process.argv.includes('--setup')) {
    await pool.query(await readFile(new URL('./instagram.sql',import.meta.url),'utf8'));
    await pool.query(await readFile(new URL('./tiktok.sql',import.meta.url),'utf8'));
    const [[publicationState]] = await pool.query("SHOW COLUMNS FROM instagram_publications LIKE 'state'");
    if (!publicationState.Type.includes("'draft_sent'"))
      await pool.query("ALTER TABLE instagram_publications MODIFY state ENUM('queued','publishing','done','review','draft_queued','draft_sent') NOT NULL DEFAULT 'queued'");
    for (const table of ['schedule_platforms', 'templates']) {
      const [[column]] = await pool.execute(
        "SELECT COLUMN_TYPE AS type FROM information_schema.columns WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME='platform'", [table]);
      if (column?.type.includes("'Facebook'")) continue;
      if (column?.type !== "enum('Instagram','TikTok','Twitter')") throw new Error('Skema platform tidak dikenali: ' + table);
      const defaultValue = table === 'templates' ? " DEFAULT 'Instagram'" : '';
      await pool.query(`ALTER TABLE ${table} MODIFY platform ENUM('Instagram','TikTok','Twitter','Facebook') NOT NULL${defaultValue}`);
    }
    console.log('Antrean publikasi dan platform Facebook siap.');
  } else {
    const destinations = [];
    if (process.env.INSTAGRAM_ACCESS_TOKEN?.trim()) destinations.push(['Instagram', getInstagramAccountId]);
    if (process.env.FACEBOOK_PAGE_ACCESS_TOKEN?.trim()) destinations.push(['Facebook', getFacebookPageId]);
    if (process.env.BUFFER_API_KEY?.trim() || (process.env.TIKTOK_CLIENT_KEY && process.env.TIKTOK_CLIENT_SECRET))
      destinations.push(['TikTok', async () => null]);
    if (!destinations.length) throw new Error('Isi token untuk minimal satu platform.');
    const accounts = new Map();
    do {
      for (const [platform, lookup] of destinations) {
        try {
          if (!accounts.has(platform)) accounts.set(platform, await lookup());
          await tick(accounts.get(platform), platform);
        } catch (error) { console.error(platform, error.code || error.message); }
      }
      if (process.argv.includes('--once')) break;
      await delay(60000);
    } while (true);
  }
} catch (error) {
  console.error(error.code || error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}

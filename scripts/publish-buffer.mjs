import {
  getBufferPost,
  getBufferTikTokChannel,
  prepareBufferVideo,
  sendBufferVideo,
} from '../lib/buffer-tiktok.ts';

export async function publishBuffer(db, job, url, claimJob) {
  const id = job.platform_id;
  const channelId = job.account_id.slice('buffer:'.length);
  const saved = job.container_id;
  let post;
  try {
    if (job.state === 'publishing') {
      // A crash between submitting and saving the post ID needs manual reconciliation.
      if (!saved || saved.startsWith('asset:')) throw new Error('Konfirmasi terputus. Periksa Buffer sebelum menjadwalkan ulang.');
      post = await getBufferPost(saved);
    } else {
      if (job.state !== 'queued' || (saved && !saved.startsWith('asset:')))
        throw new Error('Status antrean Buffer tidak sesuai.');
      const channel = await getBufferTikTokChannel();
      if (channel.id !== channelId) throw new Error('Kanal Buffer berubah sejak jadwal dibuat.');
      const asset = await prepareBufferVideo(channel.organizationId, url, saved?.slice('asset:'.length));
      if (!asset?.id || asset.id.length > 58) throw new Error('ID video Buffer tidak valid.');
      if (asset.status === 'processing') {
        if (!saved) {
          await db.execute("UPDATE instagram_publications SET container_id=? WHERE platform_id=? AND state='queued'",
            ['asset:' + asset.id, id]);
        }
        return;
      }
      if (asset.status !== 'ready') throw new Error('Buffer gagal membaca MP4 dari Cloudinary.');
      if (!await claimJob(db, id)) return;
      post = await sendBufferVideo(channelId, asset.id, job.caption || '');
      await db.execute('UPDATE instagram_publications SET container_id=? WHERE platform_id=?', [post.id, id]);
    }
    if (post.schedulingType !== 'automatic' || !['scheduled', 'sending', 'sent'].includes(post.status))
      throw new Error('Periksa status publikasi TikTok di Buffer.');
    if (post.status === 'sent') return post.id;
  } catch (error) {
    // A failed status lookup can be retried safely using the stored post ID.
    if (job.state !== 'publishing' || !saved || saved.startsWith('asset:') || post) {
      await db.execute("UPDATE instagram_publications SET state='review' WHERE platform_id=? AND state IN ('queued','publishing')", [id]);
    }
    throw error;
  }
}

import { openCredentials, sealCredentials } from '../lib/tiktok-credentials.ts';
import { tikTokApi } from '../lib/tiktok-api.ts';
import { SignJWT } from 'jose';

export async function publishTikTok(db,job,url,claimJob){
  const [[connection]]=await db.execute('SELECT credentials FROM tiktok_connections WHERE account_key=? AND user_id=?',[job.account_id,job.user_id]);
  if(!connection)throw Error('Hubungkan kembali akun TikTok.');
  const auth=await openCredentials(job.account_id,connection.credentials);
  let token=auth.token;
  if(auth.until<Date.now()+120000){
    const response=await fetch('https://open.tiktokapis.com/v2/oauth/token/',{method:'POST',signal:AbortSignal.timeout(30000),
      body:new URLSearchParams({client_key:process.env.TIKTOK_CLIENT_KEY,client_secret:process.env.TIKTOK_CLIENT_SECRET,grant_type:'refresh_token',refresh_token:auth.refresh})});
    const data=await response.json();
    if(!response.ok || !data.access_token)throw Error('Token TikTok perlu dihubungkan kembali.');
    const ticket=await sealCredentials(job.account_id,data);
    const [updated]=await db.execute('UPDATE tiktok_connections SET credentials=? WHERE account_key=? AND credentials=?',[ticket,job.account_id,connection.credentials]);
    if(!updated.affectedRows)return false;
    token=data.access_token;
  }
  if(job.container_id){
    const result=await tikTokApi(token,'status/fetch/',{publish_id:job.container_id});
    if(result.status==='SEND_TO_USER_INBOX' && job.state !== 'draft_sent')
      await db.execute("UPDATE instagram_publications SET state='draft_sent' WHERE platform_id=?",[job.platform_id]);
    if(result.status==='FAILED')await db.execute("UPDATE instagram_publications SET state='review' WHERE platform_id=?",[job.platform_id]);
    return result.status==='PUBLISH_COMPLETE';
  }
  if (job.state !== 'draft_queued') {
    await db.execute("UPDATE instagram_publications SET state='review' WHERE platform_id=?", [job.platform_id]);
    return false;
  }
  if (!await claimJob(db,job.platform_id)) return false;
  try {
    const videoUrl = new URL('/api/tiktok/media',process.env.TIKTOK_REDIRECT_URI);
    const ticket = await new SignJWT({url}).setProtectedHeader({alg:'HS256'})
      .setAudience('tiktok-draft-media').setExpirationTime('12h')
      .sign(new TextEncoder().encode(process.env.AUTH_SECRET));
    videoUrl.searchParams.set('ticket',ticket);
    const init = await tikTokApi(token,'inbox/video/init/',{
      source_info: {source:'PULL_FROM_URL',video_url:videoUrl.href},
    });
    if (!init.publish_id) throw Error('TikTok belum mengonfirmasi pengiriman draf.');
    await db.execute('UPDATE instagram_publications SET container_id=? WHERE platform_id=?',[init.publish_id,job.platform_id]);
  } catch (error) {
    await db.execute("UPDATE instagram_publications SET state='review' WHERE platform_id=?", [job.platform_id]);
    throw error;
  }
  return false;
}

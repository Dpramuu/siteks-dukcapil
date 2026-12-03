import {getSessionUserId} from '@/lib/auth';
import {pool} from '@/lib/db';
import {sealCredentials, accountKey} from '@/lib/tiktok-credentials';
import {readTikTok,required,storeTikTok} from '@/lib/tiktok';

export async function GET(req:Request) {
  const user=await getSessionUserId();
  if(!user)return Response.json({error:'Login ke SIMANTEN pada alamat HTTPS demo terlebih dahulu.'},{status:401});
  let failure = 'Konfigurasi login TikTok belum lengkap. Periksa pengaturan TikTok dan AUTH_SECRET di server.';
  try {
    const client=required('TIKTOK_CLIENT_KEY'),secret=required('TIKTOK_CLIENT_SECRET'),redirect=required('TIKTOK_REDIRECT_URI');
    const url=new URL(req.url);
    if(!url.search){
      const state=crypto.randomUUID();
      await storeTikTok(user,{state},600);
      return Response.redirect('https://www.tiktok.com/v2/auth/authorize/?'+new URLSearchParams({client_key:client,response_type:'code',scope:'video.upload',redirect_uri:redirect,state}));
    }
    const session=await readTikTok(user);
    const code=url.searchParams.get('code');
    if(!code || !session.state || session.state!==url.searchParams.get('state'))return Response.json({error:'Otorisasi dibatalkan atau sesi berakhir.'},{status:400});
    failure = 'Server belum mendapat respons token dari TikTok. Buka menu Akun TikTok dan hubungkan ulang.';
    const res = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_key: client, client_secret: secret, grant_type: 'authorization_code',
        code, redirect_uri: redirect,
      }).toString(),
      cache: 'no-store',
      signal: AbortSignal.timeout(30000),
    });
    const data=await res.json();
    if (!res.ok || data.error) {
      const messages = new Map([
        ['invalid_client', 'Cocokkan Client key dan Client secret di server dengan pasangan dari Sandbox yang sama.'],
        ['invalid_grant', 'Mulai login baru dari menu Akun TikTok. Kode login hanya berlaku sekali.'],
        ['invalid_request', 'TikTok menolak parameter permintaan token. Periksa redirect URI pada Login Kit Web.'],
        ['invalid_scope', 'Periksa apakah Content Upload dan izin video.upload sudah aktif pada Sandbox.'],
        ['unauthorized_client', 'Periksa apakah aplikasi Sandbox diizinkan memakai Login Kit Web untuk akun uji ini.'],
        ['access_denied', 'Periksa akun uji di Sandbox settings dan setujui izin saat menghubungkan akun.'],
        ['server_error', 'TikTok mengalami gangguan. Coba hubungkan akun lagi nanti.'],
        ['temporarily_unavailable', 'Layanan token TikTok sedang sibuk. Coba lagi nanti.'],
      ]);
      const reason = typeof data.error === 'string' ? data.error : data.error?.code;
      const error = messages.get(reason) ?? 'TikTok menolak permintaan token.';
      const reference = data.log_id ?? data.error?.log_id;
      return Response.json({
        error, httpTikTok: res.status,
        kodeTikTok: messages.has(reason) ? reason : 'tidak_dikenali',
        ...(typeof reference === 'string' && /^[a-zA-Z0-9_-]{6,80}$/.test(reference) ? { referensiTikTok: reference } : {}),
      }, {status:502});
    }
    if (!String(data.scope).split(/[\s,]+/).includes('video.upload'))
      return Response.json({error:'TikTok belum memberikan izin video.upload. Periksa Content Upload dan Scopes pada aplikasi Sandbox, lalu hubungkan ulang.'},{status:403});
    failure = 'Respons token TikTok belum lengkap. Mulai ulang koneksi dari menu Akun TikTok.';
    if(!data.open_id || !data.refresh_token || !data.access_token) throw Error();
    const account=accountKey(user,data.open_id);
    const credentials=await sealCredentials(account,data);
    failure = 'Koneksi TikTok gagal disimpan di MySQL. Periksa database SIMANTEN lalu hubungkan ulang.';
    await pool.execute('INSERT INTO tiktok_connections (account_key,user_id,credentials) VALUES (?,?,?) ON DUPLICATE KEY UPDATE credentials=VALUES(credentials)',[account,user,credentials]);
    failure = 'Koneksi tersimpan, tetapi sesi browser gagal dibuat. Hubungkan ulang melalui alamat HTTPS SIMANTEN.';
    await storeTikTok(user,{account,scope:"video.upload"},7*86400);
    return Response.redirect(new URL('/tiktok',redirect));
  }catch{return Response.json({error:failure},{status:503});}
}

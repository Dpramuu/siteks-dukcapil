import { getSessionUserId } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { readTikTok } from '@/lib/tiktok';
import { getBufferTikTokChannel, BufferError } from '@/lib/buffer-tiktok';
import Link from 'next/link';

export default async function TikTokPage(){
  const user=await getSessionUserId();
  if(!user)redirect('/login');
  const session = await readTikTok(user);
  let bufferStatus = 'Minta pengelola menghubungkan akun TikTok tim di Buffer.';
  if (process.env.BUFFER_API_KEY) {
    try {
      const channel = await getBufferTikTokChannel();
      bufferStatus = `Kanal tim: ${channel.name}. Pilih “Terbitkan otomatis lewat Buffer” saat menjadwalkan video MP4.`;
    } catch (error) {
      bufferStatus = error instanceof BufferError ? error.message : 'Gagal memeriksa kanal Buffer.';
    }
  }
  return <section className="mx-auto max-w-xl space-y-4 p-6">
    <h1 className="text-xl font-semibold">Akun TikTok</h1>
    <h2 className="font-medium">Publikasi otomatis lewat Buffer</h2>
    <p>{bufferStatus}</p>
    <h2 className="font-medium">Draf TikTok</h2>
    <a className="inline-block underline" href="/api/tiktok/connect">Hubungkan akun untuk pengiriman draf</a>
    {session.scope === "video.upload" && <p>Akun terhubung untuk pengiriman draf. Buka notifikasi TikTok setelah video terkirim untuk menyelesaikan postingan.</p>}
    <Link className="inline-block underline" href="/schedules">Kembali ke jadwal</Link>
  </section>;
}

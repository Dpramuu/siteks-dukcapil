import { getSessionUserId } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { readTikTok } from '@/lib/tiktok';
import Link from 'next/link';

export default async function TikTokPage(){
  const user=await getSessionUserId();
  if(!user)redirect('/login');
  const session = await readTikTok(user);
  return <section className="mx-auto max-w-xl space-y-4 p-6">
    <h1 className="text-xl font-semibold">Akun TikTok</h1>
    <a className="underline" href="/api/tiktok/connect">Hubungkan akun TikTok</a>
    {session.scope === "video.upload" && <p>Akun terhubung untuk pengiriman draf. Buka notifikasi TikTok setelah video terkirim untuk menyelesaikan postingan.</p>}
    <Link className="inline-block underline" href="/schedules">Kembali ke jadwal</Link>
  </section>;
}

export async function graph(path: string, fields?: Record<string, string>) {
  const token = process.env.INSTAGRAM_ACCESS_TOKEN?.trim();
  const version = process.env.INSTAGRAM_API_VERSION || 'v23.0';
  if (!token || !/^v\d+\.\d+$/.test(version)) throw new Error('Periksa konfigurasi Instagram.');
  const response = await fetch(`https://graph.instagram.com/${version}/${path}`, {
    method: fields ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token}` },
    body: fields ? new URLSearchParams(fields) : undefined,
    signal: AbortSignal.timeout(30000), redirect: 'error', cache: 'no-store',
  });
  const data = await response.json();
  if (!response.ok && Number(data.error?.code) === 190) {
    const expired = Number(data.error?.error_subcode) === 463 ||
      /\bexpired\b/i.test(String(data.error?.message));
    throw new Error(expired
      ? 'Token Instagram kedaluwarsa (Meta 190). Buat token baru melalui Instagram Login, ganti INSTAGRAM_ACCESS_TOKEN di .env.local, lalu mulai ulang worker.'
      : 'Token ditolak (Meta 190). Periksa apakah INSTAGRAM_ACCESS_TOKEN masih aktif dan berasal dari Instagram Login.');
  }
  if (!response.ok) throw new Error(`Meta HTTP ${response.status}, kode ${Number(data.error?.code) || 0}`);
  return data;
}

export async function getInstagramAccountId(): Promise<string> {
  const profile = await graph('me?fields=user_id');
  if (typeof profile.user_id !== 'string' || !/^\d+$/.test(profile.user_id))
    throw new Error('ID akun Instagram tidak tersedia.');
  return profile.user_id;
}

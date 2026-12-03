export async function facebook(path: string, fields?: Record<string, string>) {
  const token = process.env.FACEBOOK_PAGE_ACCESS_TOKEN?.trim();
  if (!token) throw new Error('Token Facebook Page belum dikonfigurasi.');
  const response = await fetch(`https://graph.facebook.com/v23.0/${path}`, {
    method: fields ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token}` }, body: fields ? new URLSearchParams(fields) : undefined,
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(30000),
  });
  const data = await response.json();
  if (!response.ok || data.error) throw new Error(`Facebook HTTP ${response.status}, kode ${Number(data.error?.code) || 0}`);
  return data;
}

export async function getFacebookPageId(): Promise<string> {
  const page = await facebook('me?fields=id,category');
  if (!page.category || !/^\d+$/.test(page.id)) throw new Error('Gunakan access token Halaman Facebook.');
  return page.id;
}

export class BufferError extends Error {}

type Channel = {
  id: string;
  name: string;
  service: string;
  organizationId: string;
  isLocked: boolean;
  isDisconnected: boolean;
  isQueuePaused: boolean;
};

type Asset = { id: string; status: string };
type Post = { id: string; status: string; schedulingType: string };

async function request(endpoint: string, body: object) {
  const key = process.env.BUFFER_API_KEY?.trim();
  if (!key) throw new BufferError('API key Buffer belum diatur di server.');
  const upload = endpoint === 'https://uploads.buffer.com/uploads/url';
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + key,
        'Content-Type': 'application/json',
        ...(upload ? { Prefer: 'wait=30' } : {}),
      },
      body: JSON.stringify(body),
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(upload ? 45000 : 15000),
    });
    if (response.status === 429) throw new BufferError('Kuota permintaan Buffer tercapai.');
    if (!response.ok) throw new BufferError(`Permintaan Buffer gagal (HTTP ${response.status}). Periksa akses dan konfigurasi Buffer.`);
    return await response.json();
  } catch (error) {
    if (error instanceof BufferError) throw error;
    throw new BufferError('Tidak ada konfirmasi dari Buffer. Periksa koneksi dan status di Buffer.');
  }
}

async function query<T>(query: string, input?: object): Promise<T> {
  const result = await request('https://api.buffer.com', { query, variables: { input } });
  if (result?.errors?.length || !result?.data)
    throw new BufferError('Buffer menolak permintaan. Periksa akses kanal dan izin API.');
  return result.data;
}

export async function listBufferTikTokChannels() {
  const { account } = await query<{ account: { organizations: { id: string }[] } }>(
    'query { account { organizations { id } } }',
  );
  const result: Pick<Channel, 'id' | 'name'>[] = [];
  for (const org of account.organizations) {
    const { channels } = await query<{ channels: Pick<Channel, 'id' | 'name' | 'service'>[] }>(
      'query Channels($input: ChannelsInput!) { channels(input: $input) { id name service } }',
      { organizationId: org.id },
    );
    result.push(...channels.filter(channel => channel.service === 'tiktok'));
  }
  return result;
}

export async function getBufferTikTokChannel() {
  const id = process.env.BUFFER_TIKTOK_CHANNEL_ID?.trim();
  if (!id || !/^[a-zA-Z0-9_-]{1,25}$/.test(id))
    throw new BufferError('Atur BUFFER_TIKTOK_CHANNEL_ID di server untuk publikasi otomatis.');
  const { channel } = await query<{ channel: Channel }>(
    `query Channel($input: ChannelInput!) {
      channel(input: $input) { id name service organizationId isLocked isDisconnected isQueuePaused }
    }`, { id },
  );
  if (channel?.id !== id || channel.service !== 'tiktok' || !channel.organizationId)
    throw new BufferError('Kanal TikTok tidak ditemukan di Buffer.');
  if (channel.isLocked || channel.isDisconnected || channel.isQueuePaused)
    throw new BufferError('Periksa koneksi dan aktifkan antrean kanal TikTok di Buffer.');
  return channel;
}

export async function prepareBufferVideo(organizationId: string, url: string, assetId?: string): Promise<Asset> {
  if (!assetId) {
    return request('https://uploads.buffer.com/uploads/url', {
      url, metadata: { name: 'simanten.mp4', organizationId },
    });
  }
  const { assets } = await query<{ assets: { edges: { node: Asset }[] } }>(
    'query Assets($input: AssetsInput!) { assets(input: $input) { edges { node { id status } } } }',
    { organizationId, ids: [assetId] },
  );
  const asset = assets.edges[0]?.node;
  if (asset?.id !== assetId) throw new BufferError('Video tidak ditemukan di Buffer.');
  return asset;
}

export async function sendBufferVideo(channelId: string, assetId: string, text: string) {
  const { createPost } = await query<{ createPost: { post?: Post } }>(
    `mutation Share($input: CreatePostInput!) {
      createPost(input: $input) {
        ... on PostActionSuccess { post { id status schedulingType } }
        ... on MutationError { message }
      }
    }`,
    {
      channelId, text, schedulingType: 'automatic', mode: 'shareNow',
      needsApproval: false, saveToDraft: false, assets: [{ video: { id: assetId } }],
    },
  );
  if (!createPost?.post?.id) throw new BufferError('Publikasi belum dikonfirmasi. Periksa postingan di Buffer.');
  return createPost.post;
}

export async function getBufferPost(id: string) {
  const { post } = await query<{ post: Post }>(
    'query Post($input: PostInput!) { post(input: $input) { id status schedulingType } }', { id },
  );
  if (post?.id !== id) throw new BufferError('Postingan tidak ditemukan di Buffer.');
  return post;
}

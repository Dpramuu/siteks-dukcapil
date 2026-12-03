import { jwtVerify } from 'jose';

async function serveVideo(request: Request) {
  const secret = process.env.AUTH_SECRET;
  if (!secret) return new Response(null, {status:503});
  let url: URL;
  try {
    const ticket = new URL(request.url).searchParams.get('ticket') ?? '';
    const {payload} = await jwtVerify(ticket, new TextEncoder().encode(secret), {
      audience:'tiktok-draft-media', algorithms:['HS256'],
    });
    url = new URL(String(payload.url));
    const prefix = '/' + process.env.CLOUDINARY_CLOUD_NAME + '/video/upload/';
    if (url.origin !== 'https://res.cloudinary.com' || !url.pathname.startsWith(prefix) ||
        !/^v\d+\/simanten\/schedules\/[\da-f-]+\.mp4$/i.test(url.pathname.slice(prefix.length)))
      return new Response(null,{status:403});
  } catch {
    return new Response(null,{status:403});
  }
  const headers = new Headers({'Accept-Encoding':'identity'});
  const range = request.headers.get('range');
  if (range) headers.set('Range',range);
  try {
    const media = await fetch(url,{method:request.method,headers,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(90000)});
    const outgoing = new Headers({'Cache-Control':'private, no-store'});
    for (const name of ['Content-Type','Content-Length','Content-Range','Accept-Ranges']) {
      const value = media.headers.get(name);
      if (value) outgoing.set(name,value);
    }
    return new Response(media.body,{status:media.status,headers:outgoing});
  } catch {
    return new Response(null,{status:502});
  }
}

export { serveVideo as GET, serveVideo as HEAD };

export async function tikTokApi(token:string,path:string,data:object) {
  const response=await fetch('https://open.tiktokapis.com/v2/post/publish/'+path,{
    method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify(data),signal:AbortSignal.timeout(30000),cache:'no-store',redirect:'error'
  });
  const json=await response.json();
  if (!response.ok || json.error?.code !== 'ok') {
    const rawCode = json.error?.code;
    const code = typeof rawCode === 'string' && /^[a-z0-9_]{1,100}$/.test(rawCode)
      ? rawCode : 'unknown';
    const hint = code === 'unaudited_client_can_only_post_to_private_accounts'
      ? ' TikTok mensyaratkan akun tujuan berstatus privat untuk aplikasi ini.'
      : '';
    throw Object.assign(new Error(`TikTok ${path} HTTP ${response.status} (${code}).${hint}`), {
      tikTokCode: code, status: response.status, path,
    });
  }
  return json.data;
}

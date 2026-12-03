import { cookies } from 'next/headers';
import { createHash } from 'node:crypto';
import { EncryptJWT, jwtDecrypt } from 'jose';

const cookieName = 'simanten_tt';
const key = () => createHash('sha256').update('tiktok:' + required('AUTH_SECRET')).digest();
export function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw Error('Konfigurasi belum lengkap');
  return value;
}
export async function storeTikTok(user: string, values: Record<string,string>, seconds: number) {
  const ticket = await new EncryptJWT(values).setProtectedHeader({alg:'dir',enc:'A256GCM'})
    .setSubject(user).setExpirationTime(Math.floor(Date.now()/1000)+seconds).encrypt(key());
  (await cookies()).set(cookieName,ticket,{httpOnly:true,sameSite:'lax',secure:true,path:'/',maxAge:seconds});
}
export async function readTikTok(user: string) {
  try {
    const ticket=(await cookies()).get(cookieName)?.value || '';
    return (await jwtDecrypt(ticket,key(),{subject:user})).payload;
  } catch { return {}; }
}
export { tikTokApi } from './tiktok-api';

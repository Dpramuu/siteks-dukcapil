import {createHash} from 'node:crypto';
import {EncryptJWT,jwtDecrypt} from 'jose';

export function accountKey(user:string, openId:string) {
  return createHash('sha256').update(JSON.stringify([user,openId])).digest('hex').slice(0,32);
}
function key(){
  if(!process.env.AUTH_SECRET)throw Error('Konfigurasi sesi belum lengkap.');
  return createHash('sha256').update('tiktok-worker:'+process.env.AUTH_SECRET).digest();
}
export function sealCredentials(account:string,data:{access_token:string;refresh_token:string;expires_in:number}){
  if(!data.access_token || !data.refresh_token || !(data.expires_in>0))throw Error('Token tidak lengkap.');
  return new EncryptJWT({token:data.access_token,refresh:data.refresh_token,until:Date.now()+data.expires_in*1000})
    .setSubject(account).setProtectedHeader({alg:'dir',enc:'A256GCM'}).encrypt(key());
}
export async function openCredentials(account:string,ticket:string){
  return (await jwtDecrypt(ticket,key(),{subject:account})).payload;
}

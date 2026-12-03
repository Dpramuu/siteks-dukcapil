'use client';
import {useState} from 'react';
export default function UploadForm({maxDuration}:{maxDuration:number}){
  const [preview,setPreview]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  return <form className="grid gap-4" onSubmit={async e=>{
    e.preventDefault();if(busy)return;
    const duration=e.currentTarget.querySelector('video')?.duration;
    if(!duration || duration>maxDuration){setMessage('Periksa durasi video dan tunggu pratinjau siap.');return;}
    const body=new FormData(e.currentTarget);setBusy(true);setMessage('Mengunggah…');
    try{const res=await fetch('/api/tiktok/upload',{method:'POST',body});const data=await res.json();
      setMessage(res.ok?'Diterima TikTok untuk diproses. ID unggahan: '+data.publishId:data.error);
    }catch{setMessage('Koneksi terputus. Periksa akun TikTok sebelum mengulang.');}finally{setBusy(false);}
  }}>
    <label>Video MP4 · maks. 10 MB dan {maxDuration} detik<input required name="video" type="file" accept="video/mp4" onChange={e=>{
      if(preview)URL.revokeObjectURL(preview);const file=e.target.files?.[0];setPreview(file?URL.createObjectURL(file):'');
    }}/></label>
    {preview && <video className="max-h-72" src={preview} controls/>}
    <label>Caption<textarea className="block w-full border p-2" name="caption" maxLength={2200}/></label>
    <label><input required type="checkbox" name="consent"/> Saya menyetujui pengiriman video ini ke TikTok dengan visibilitas Hanya Anda.</label>
    <button disabled={busy} className="rounded-lg bg-accent p-2 text-white">Unggah privat ke TikTok</button>
    <p role="status">{message}</p>
  </form>;
}

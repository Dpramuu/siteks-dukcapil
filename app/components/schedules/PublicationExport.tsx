'use client';

import { useState, type FormEvent } from 'react';
import Dialog from '@/app/components/ui/Dialog';
import { PLATFORMS } from './types';
import { dateKey } from './meta';

export default function PublicationExport() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const today = dateKey(new Date());
  const [start, setStart] = useState(today.slice(0, 8) + '01');
  const [end, setEnd] = useState(today);
  const [platform, setPlatform] = useState('all');
  const [format, setFormat] = useState('csv');
  const field = 'mt-1 block w-full rounded-lg border border-line bg-surface p-2 text-ink';
  async function download(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const until = new Date(end + 'T00:00');
      until.setDate(until.getDate() + 1);
      const params = new URLSearchParams({ start: new Date(start + 'T00:00').toISOString(),
        end: until.toISOString(), zone: Intl.DateTimeFormat().resolvedOptions().timeZone, platform, format });
      const res = await fetch('/api/reports/publication?' + params);
      if (!res.ok) {
        setError((await res.json()).error);
        return;
      }
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = `publikasi_${start}_${end}.${format}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setOpen(false);
    } catch {
      setError('Laporan gagal diunduh. Silakan coba lagi.');
    } finally {
      setBusy(false);
    }
  }
  return <>
    <button type="button" className="rounded-xl border border-line px-4 py-2 text-sm text-ink" onClick={() => { setError(''); setOpen(true); }}>Ekspor Laporan</button>
    {open && <Dialog titleId="publication-title" onClose={() => { if (!busy) setOpen(false); }}>
      <form onSubmit={download} className="grid gap-4 p-6 text-sm text-ink">
        <h2 id="publication-title" className="text-lg font-semibold">Ekspor Laporan</h2>
        <label>Dari tanggal<input className={field} type="date" required max={end} value={start} onChange={e => setStart(e.target.value)} /></label>
        <label>Sampai tanggal<input className={field} type="date" required min={start} value={end} onChange={e => setEnd(e.target.value)} /></label>
        <label>Platform<select className={field} value={platform} onChange={e => setPlatform(e.target.value)}>
          <option value="all">Semua platform</option>{[...PLATFORMS, 'Twitter'].map(p => <option key={p} value={p}>{p === 'Twitter' ? 'X' : p}</option>)}
        </select></label>
        <label>Format<select className={field} value={format} onChange={e => setFormat(e.target.value)}>
          <option value="csv">CSV</option><option value="xlsx">XLSX</option>
        </select></label>
        {error && <p role="alert" className="text-danger">{error}</p>}
        <div className="flex justify-end gap-3">
          <button type="button" disabled={busy} onClick={() => setOpen(false)}>Batal</button>
          <button disabled={busy} className="rounded-lg bg-accent px-4 py-2 text-white">{busy ? 'Menyiapkan…' : 'Unduh laporan'}</button>
        </div>
      </form>
    </Dialog>}
  </>;
}

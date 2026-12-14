import type { Platform, Schedule, SchedulePlatform } from './types';

export const PLATFORM_ICON: Record<Platform, string> = {
  Instagram: 'ti-brand-instagram',
  TikTok: 'ti-brand-tiktok',
  Facebook: 'ti-brand-facebook',
  Twitter: 'ti-brand-x',
};

export const PLATFORM_LIMIT: Record<Platform, number> = {
  Instagram: 2200,
  TikTok: 2200,
  Facebook: 63206,
  Twitter: 280,
};

export const pad = (n: number) => String(n).padStart(2, '0');

export const toDate = (v: string | Date | null | undefined): Date | null => {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** Kunci tanggal LOKAL (YYYY-MM-DD) — tidak bergeser karena UTC */
export const dateKey = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const scheduleDateKey = (s: Schedule) => {
  const d = toDate(s.scheduled_for);
  return d ? dateKey(d) : '';
};

export const timeOf = (v: string | Date | null | undefined) => {
  const d = toDate(v);
  return d ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : '--:--';
};

export const longDate = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
};

export const byTime = (a: Schedule, b: Schedule) =>
  (toDate(a.scheduled_for)?.getTime() ?? 0) -
  (toDate(b.scheduled_for)?.getTime() ?? 0);

export const progressOf = (s: Schedule) => {
  const list = s.schedule_platforms ?? [];
  return {
    done: list.filter((p) => p.is_uploaded).length,
    total: list.length,
  };
};

export const isDone = (s: Schedule) => {
  if (s.status === 'published') return true;
  const { done, total } = progressOf(s);
  return total > 0 && done === total;
};

export const isPending = (s: Schedule) => {
  if (isDone(s)) return false;
  const { done, total } = progressOf(s);
  return total > 0 ? done < total : s.status === 'scheduled';
};

// Allow a few one-minute worker cycles for a queued upload to start.
const queueGraceMs = 3 * 60_000;

export function publicationPhase(
  platforms: Pick<SchedulePlatform, 'is_uploaded' | 'delivery_state'>[],
  when: Date,
  now: Date,
) {
  const elapsed = now.getTime() - when.getTime();
  if (elapsed < 0) return null;
  const remaining = platforms.filter(p => !p.is_uploaded);
  if (!remaining.length) return null;
  const waiting = remaining.every(p =>
    p.delivery_state === 'publishing' ||
    (elapsed < queueGraceMs && ['queued', 'draft_queued'].includes(p.delivery_state ?? '')),
  );
  if (!waiting) return null;
  return remaining.some(p => p.delivery_state === 'publishing') ? 'Menunggu konfirmasi' : 'Antre unggah';
}

export const isOverdue = (s: Schedule, now = new Date()) => {
  if (isDone(s)) return false;
  const d = toDate(s.scheduled_for);
  return !!d && d < now && isPending(s) && !publicationPhase(s.schedule_platforms ?? [], d, now);
};

export const statusOf = (s: Schedule, now = new Date()) => {
  if (isDone(s)) return { label: 'Selesai', className: 'bg-ink text-bg' };
  const when = toDate(s.scheduled_for);
  const phase = when && publicationPhase(s.schedule_platforms ?? [], when, now);
  if (phase) return { label: phase, className: 'bg-accent-soft text-accent' };
  if (isOverdue(s, now))
    return { label: 'Terlewat', className: 'bg-danger/10 text-danger' };
  if (s.status === 'draft')
    return { label: 'Draft', className: 'border border-line text-muted' };
  return { label: 'Terjadwal', className: 'bg-accent-soft text-accent' };
};

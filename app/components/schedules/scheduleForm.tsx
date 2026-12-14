'use client';

import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react';

import Dialog from '@/app/components/ui/Dialog';
import ScheduleMedia from './ScheduleMedia';
import LivePreview from './livePreview';
import TemplateModal from './templateModal';
import { PLATFORMS, type Platform, type Schedule, type Template } from './types';
import { PLATFORM_ICON, PLATFORM_LIMIT, dateKey } from './meta';

export type ComposerInitial = {
  title?: string;
  caption?: string;
  date?: string; // YYYY-MM-DD
  time?: string; // HH:mm
  imageUrl?: string | null;
  platforms?: Platform[];
};

type Props = {
  initial?: ComposerInitial;
  templates: Template[];
  onSaved: (s: Schedule) => void;
  onClose: () => void;
};

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'video/mp4'];
const ALLOWED_EXT = ['jpg', 'jpeg', 'png', 'webp', 'mp4'];
const TIME_PRESETS = ['07:00', '12:00', '16:00', '19:00'];

const isValidMedia = (f: File) => {
  const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
  return (
    (ALLOWED_TYPES.includes(f.type) || ALLOWED_EXT.includes(ext)) &&
    f.size <= MAX_FILE_SIZE
  );
};

const fieldClass = (err: boolean) =>
  `w-full rounded-xl border bg-surface px-3.5 py-2.5 text-sm text-ink outline-none transition-colors placeholder:text-muted focus:ring-2 ${
    err
      ? 'border-danger focus:ring-danger/20'
      : 'border-line focus:border-accent focus:ring-accent/20'
  }`;

const chip =
  'cursor-pointer rounded-full border border-line px-2.5 py-1 text-xs font-medium text-ink-soft transition-colors hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

export default function ScheduleForm({
  initial,
  templates,
  onSaved,
  onClose,
}: Props) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [caption, setCaption] = useState(initial?.caption ?? '');
  const [date, setDate] = useState(initial?.date ?? dateKey(new Date()));
  const [time, setTime] = useState(initial?.time ?? '09:00');
  const [selectedPlatforms, setSelectedPlatforms] = useState<Platform[]>(
    initial?.platforms && initial.platforms.length > 0
      ? initial.platforms
      : ['Instagram', 'TikTok', 'Facebook'],
  );
  const [previewPlatform, setPreviewPlatform] = useState<Platform>(
    initial?.platforms && initial.platforms.length > 0
      ? initial.platforms[0]
      : 'Instagram',
  );

  const [file, setFile] = useState<File | null>(null);
  const [existingImage, setExistingImage] = useState<string | null>(
    initial?.imageUrl ?? null,
  );
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [photoError, setPhotoError] = useState('');

  const revision = useRef(0);
  const imageRequest = useRef<AbortController | null>(null);
  useEffect(() => () => {
    revision.current++;
    imageRequest.current?.abort();
  }, []);
  const captionInput = useRef<HTMLTextAreaElement>(null);
  const [tiktokMode, setTiktokMode] = useState('manual');
  const [autoFacebook, setAutoFacebook] = useState(false);
  const [autoInstagram, setAutoInstagram] = useState(false);
  const [imageRef, setImageRef] = useState('');
  const [uploading, setUploading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [draft, setDraft] = useState('');
  const [notes, setNotes] = useState('');
  const [captionError, setCaptionError] = useState('');

  const [usePrompt, setUsePrompt] = useState(false);
  const [prompt, setPrompt] = useState('');

  function resetImage() {
    revision.current++;
    imageRequest.current?.abort();
    setTiktokMode('manual');
    setAutoFacebook(false);
    setAutoInstagram(false);
    setImageRef('');
    setDraft('');
    setNotes('');
    setCaptionError('');
    setUploading(false);
    setGenerating(false);
  }

  async function generate() {
    if (!canGenerate || generating || uploading || saving) return;
    const version = revision.current;
    setGenerating(true);
    setCaptionError('');
    try {
      const controller = new AbortController();
      imageRequest.current = controller;
      const res = await fetch('/api/captions/generate', {
        signal: controller.signal,
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(usePrompt ? { prompt } : { imageRef }),
      });
      const data = await res.json();
      if (version !== revision.current) return;
      if (!res.ok) { setCaptionError(data.error); return; }
      setNotes(data.notes);
      if (captionInput.current?.value.trim()) setDraft(data.caption);
      else { setCaption(data.caption); setDraft(''); }
    } catch {
      if (version === revision.current) setCaptionError('Caption gagal dibuat. Silakan coba lagi.');
    } finally {
      if (version === revision.current) setGenerating(false);
    }
  }

  const [errors, setErrors] = useState<{
    title?: string;
    when?: string;
    platforms?: string;
  }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [tab, setTab] = useState<'form' | 'preview'>('form');
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  useEffect(() => {
    if (objectUrl) return () => URL.revokeObjectURL(objectUrl);
  }, [objectUrl]);

  const video = file ? file.type === "video/mp4" : /\.mp4$/i.test(existingImage ?? "");
  const canGenerate = usePrompt ? !!prompt.trim() : !!imageRef && !video;
  const photo = objectUrl ?? existingImage;

  const limit = PLATFORM_LIMIT[previewPlatform];
  const over = caption.length > limit;

  const when = date && time ? new Date(`${date}T${time}`) : null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  const isPast = when !== null && when.getTime() < now;

  const initialPlatforms =
    initial?.platforms && initial.platforms.length > 0
      ? initial.platforms
      : ['Instagram', 'TikTok', 'Facebook'];

  const dirty =
    title !== (initial?.title ?? '') ||
    caption !== (initial?.caption ?? '') ||
    file !== null ||
    JSON.stringify([...selectedPlatforms].sort()) !==
      JSON.stringify([...initialPlatforms].sort());

  const requestClose = () => {
    if (saving) return;
    if (dirty) setConfirmDiscard(true);
    else onClose();
  };

  const setQuickDate = (offset: number) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    setDate(dateKey(d));
    setErrors((p) => ({ ...p, when: undefined }));
  };

  const pickFile = async (f: File | undefined) => {
    if (!f) return;
    if (!isValidMedia(f)) {
      setPhotoError('Gunakan JPG, PNG, WebP, atau MP4 dengan ukuran maksimal 10 MB.');
      return;
    }
    setPhotoError('');
    resetImage();
    const version = revision.current;
    setExistingImage(null);
    setFile(f);
    setObjectUrl(URL.createObjectURL(f));
    setUploading(true);
    try {
      const body = new FormData();
      body.append('file', f);
      const controller = new AbortController();
      imageRequest.current = controller;
      const res = await fetch('/api/uploads/schedule', { method: 'POST', body, signal: controller.signal });
      const data = await res.json().catch(() => null);
      if (version !== revision.current) return;
      if (!res.ok || typeof data?.url !== 'string' || typeof data?.imageRef !== 'string') {
        const message = res.status === 413
          ? 'Server menolak ukuran berkas. Coba gunakan media yang lebih kecil.'
          : `Layanan unggah mengirim respons yang tidak sesuai (HTTP ${res.status}). Periksa apakah server SIMANTEN dapat dibuka, lalu coba lagi.`;
        setPhotoError(typeof data?.error === 'string' ? data.error : message);
        return;
      }
      setExistingImage(data.url);
      setImageRef(data.imageRef);
    } catch {
      if (version === revision.current) setPhotoError('Koneksi gagal. Coba unggah kembali media.');
    } finally {
      if (version === revision.current) setUploading(false);
    }
  };

  const removePhoto = () => {
    resetImage();
    setFile(null);
    setObjectUrl(null);
    setExistingImage(null);
    setPhotoError('');
  };

  const onDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setDragging(false);
    pickFile(e.dataTransfer.files?.[0]);
  };

  const applyTemplate = (t: Template) => {
    setCaption(t.content);
    if (!title.trim()) setTitle(t.name);
    setPreviewPlatform(t.platform);
    setSelectedPlatforms((prev) =>
      prev.includes(t.platform) ? prev : [...prev, t.platform],
    );
    setErrors((p) => ({ ...p, platforms: undefined }));
    setTemplatesOpen(false);
  };

  const togglePlatform = (p: Platform) => {
    if (p === 'TikTok') setTiktokMode('manual');
    setSelectedPlatforms((prev) => {
      const exists = prev.includes(p);
      const next = exists ? prev.filter((item) => item !== p) : [...prev, p];

      if (next.length === 0) {
        setErrors((errs) => ({
          ...errs,
          platforms: 'Pilih minimal satu platform tujuan upload.',
        }));
      } else {
        setErrors((errs) => ({ ...errs, platforms: undefined }));
        if (!next.includes(previewPlatform)) {
          setPreviewPlatform(next[0]);
        }
      }
      return next;
    });
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || generating || uploading || (file && !imageRef)) return;

    const next: { title?: string; when?: string; platforms?: string } = {};
    if (!title.trim()) next.title = 'Judul konten wajib diisi.';
    if (!date || !time) next.when = 'Tanggal dan waktu wajib diisi.';
    if (selectedPlatforms.length === 0) {
      next.platforms = 'Pilih minimal satu platform tujuan upload.';
    }
    setErrors(next);
    if (next.title || next.when || next.platforms) {
      setTab('form');
      return;
    }

    const sendTikTok = video && selectedPlatforms.includes('TikTok') && tiktokMode !== 'manual';
    setSaving(true);
    setServerError(null);

    try {
      const res = await fetch('/api/schedules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: title.trim(),
          caption: caption.trim(),
          status: 'scheduled',
          scheduled_for: new Date(`${date}T${time}`).toISOString(),
          image_url: existingImage,
          platforms: selectedPlatforms,
          tiktokMediaRef: sendTikTok ? imageRef : undefined,
          tiktokMode: sendTikTok ? tiktokMode : undefined,
          facebookMediaRef: autoFacebook && selectedPlatforms.includes('Facebook') ? imageRef : undefined,
          instagramImageRef: autoInstagram && selectedPlatforms.includes('Instagram') ? imageRef : undefined,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setServerError(err.error ?? 'Gagal menyimpan jadwal. Coba lagi.');
        setSaving(false);
        return;
      }

      const saved: Schedule = await res.json();
      onSaved(saved);
    } catch {
      setServerError('Tidak dapat terhubung ke server. Coba lagi.');
      setSaving(false);
    }
  };

  return (
    <>
      <Dialog
        onClose={requestClose}
        titleId="schedule-form-title"
        size="xl"
        dismissOnBackdrop={false}
      >
        <form onSubmit={submit} noValidate>
          {/* Header */}
          <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-5">
            <div>
              <h2
                id="schedule-form-title"
                className="text-lg font-semibold tracking-tight text-ink"
              >
                Jadwal baru
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                Isi detail konten dan lihat hasilnya langsung di sebelah.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              aria-label="Tutup"
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted transition-colors hover:bg-bg hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <i className="ti ti-x text-lg" aria-hidden="true" />
            </button>
          </div>

          {/* Tab mobile */}
          <div className="grid grid-cols-2 gap-1 border-b border-line p-2 lg:hidden">
            {(['form', 'preview'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                aria-pressed={tab === t}
                className={`cursor-pointer rounded-lg py-2 text-sm font-medium transition-colors ${
                  tab === t ? 'bg-ink text-bg' : 'text-ink-soft'
                }`}
              >
                {t === 'form' ? 'Isi jadwal' : 'Pratinjau'}
              </button>
            ))}
          </div>

          <div className="grid lg:grid-cols-[minmax(0,1fr)_400px]">
            {/* ───── Kolom form ───── */}
            <div
              className={`flex flex-col gap-5 p-6 ${
                tab === 'form' ? 'flex' : 'hidden lg:flex'
              }`}
            >
              {serverError && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-3 text-sm text-danger"
                >
                  <i className="ti ti-alert-circle mt-0.5 text-base" aria-hidden="true" />
                  <p>{serverError}</p>
                </div>
              )}

              {/* Judul */}
              <div>
                <label htmlFor="sch-title" className="mb-1.5 block text-sm font-medium text-ink">
                  Judul konten
                </label>
                <input
                  id="sch-title"
                  autoFocus
                  value={title}
                  maxLength={255}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (errors.title) setErrors((p) => ({ ...p, title: undefined }));
                  }}
                  aria-invalid={Boolean(errors.title)}
                  aria-describedby={errors.title ? 'sch-title-err' : undefined}
                  placeholder="Contoh: Laporan Harian Disdukcapil"
                  className={fieldClass(Boolean(errors.title))}
                />
                {errors.title && (
                  <p id="sch-title-err" className="mt-1.5 text-xs text-danger">
                    {errors.title}
                  </p>
                )}
              </div>

              {/* Tanggal & waktu */}
              <fieldset>
                <legend className="mb-1.5 text-sm font-medium text-ink">
                  Tanggal & waktu tayang
                </legend>

                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => {
                      setDate(e.target.value);
                      if (errors.when) setErrors((p) => ({ ...p, when: undefined }));
                    }}
                    aria-label="Tanggal"
                    aria-invalid={Boolean(errors.when)}
                    className={fieldClass(Boolean(errors.when))}
                  />
                  <input
                    type="time"
                    value={time}
                    onChange={(e) => {
                      setTime(e.target.value);
                      if (errors.when) setErrors((p) => ({ ...p, when: undefined }));
                    }}
                    aria-label="Waktu"
                    aria-invalid={Boolean(errors.when)}
                    className={fieldClass(Boolean(errors.when))}
                  />
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <button type="button" onClick={() => setQuickDate(0)} className={chip}>
                    Hari ini
                  </button>
                  <button type="button" onClick={() => setQuickDate(1)} className={chip}>
                    Besok
                  </button>
                  <span className="mx-1 h-4 w-px bg-line" aria-hidden="true" />
                  {TIME_PRESETS.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTime(t)}
                      className={`${chip} tabular-nums ${
                        time === t ? '!border-accent !bg-accent-soft !text-accent' : ''
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>

                {errors.when ? (
                  <p className="mt-1.5 text-xs text-danger">{errors.when}</p>
                ) : isPast ? (
                  <p className="mt-1.5 flex items-center gap-1 text-xs text-danger">
                    <i className="ti ti-alert-triangle text-sm" aria-hidden="true" />
                    Waktu sudah lewat. Publikasi otomatis dapat langsung diproses setelah jadwal disimpan.
                  </p>
                ) : null}
              </fieldset>

              {/* Foto */}
              <div>
                <p className="mb-1.5 text-sm font-medium text-ink">
                  Foto atau video <span className="font-normal text-muted">(opsional)</span>
                </p>

                {uploading && <p role="status">Mengunggah media…</p>}
                {file && !uploading && !imageRef && <button type="button" className={chip} onClick={() => pickFile(file)}>Coba unggah lagi</button>}
                {photoError && (
                  <p role="alert" className="mb-2 text-xs text-danger">
                    {photoError}
                  </p>
                )}

                {photo ? (
                  <div className="flex items-center gap-3 rounded-xl border border-line p-3">
                    <ScheduleMedia video={video}
                      src={photo}
                      alt={video ? "Video konten" : "Foto konten"}
                      className="h-16 w-16 shrink-0 rounded-lg border border-line object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">
                        {file?.name ?? 'Media dari jadwal sebelumnya'}
                      </p>
                      <p className="text-xs text-muted">
                        {file
                          ? `${(file.size / 1024 / 1024).toFixed(1)} MB`
                          : 'Digunakan ulang'}
                      </p>
                    </div>
                    <label className="cursor-pointer rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-ink-soft hover:border-line-strong hover:text-ink focus-within:outline-2 focus-within:outline-accent">
                      Ganti
                      <input
                        type="file"
                        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp,video/mp4,.mp4"
                        className="sr-only"
                        onChange={(e) => {
                          pickFile(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={removePhoto}
                      className="cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-medium text-danger hover:bg-danger/10"
                    >
                      Hapus
                    </button>
                  </div>
                ) : (
                  <label
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragging(true);
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={onDrop}
                    className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border border-dashed px-4 py-6 text-center transition-colors focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent ${
                      dragging
                        ? 'border-accent bg-accent-soft'
                        : 'border-line-strong hover:border-accent hover:bg-accent-soft/40'
                    }`}
                  >
                    <i className="ti ti-photo-up text-2xl text-accent" aria-hidden="true" />
                    <p className="text-sm text-ink-soft">
                      Tarik foto atau video ke sini atau{' '}
                      <span className="font-medium text-accent">pilih file</span>
                    </p>
                    <p className="text-xs text-muted">JPG, PNG, WebP, MP4 · maks. 10 MB</p>
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp,video/mp4,.mp4"
                      className="sr-only"
                      onChange={(e) => {
                        pickFile(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}
              </div>

              {/* Caption */}
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-3">
                  <label htmlFor="sch-caption" className="text-sm font-medium text-ink">
                    Caption
                  </label>
                  <button
                    type="button"
                    onClick={() => setTemplatesOpen(true)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-ink-soft transition-colors hover:border-accent hover:bg-accent-soft hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    <i className="ti ti-file-text text-sm" aria-hidden="true" />
                    Pakai template
                  </button>
                </div>
                <textarea
                  id="sch-caption"
                  ref={captionInput}
                  value={caption}
                  rows={7}
                  onChange={(e) => setCaption(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                      e.currentTarget.form?.requestSubmit();
                    }
                  }}
                  placeholder="Tulis caption di sini…"
                  className={`${fieldClass(false)} resize-y leading-relaxed`}
                />
                <fieldset disabled={generating || saving} className="my-3 space-y-2 text-sm">
                  <legend className="mb-2 font-medium">Buat caption dengan AI</legend>
                  <div className="flex flex-wrap gap-4">
                    {[false, true].map(custom => (
                      <label key={String(custom)} className="flex items-center gap-2">
                        <input type="radio" name="captionSource" checked={usePrompt === custom}
                          onChange={() => {
                            setUsePrompt(custom);
                            setCaptionError('');
                            setNotes('');
                            setDraft('');
                          }}
                        />
                        {custom ? 'Instruksi sendiri' : 'Dari gambar'}
                      </label>
                    ))}
                  </div>
                  {usePrompt && (
                    <textarea
                      aria-label="Instruksi untuk AI"
                      rows={3}
                      maxLength={2000}
                      value={prompt}
                      onChange={e => setPrompt(e.target.value)}
                      placeholder="Contoh: Ajak warga memperbarui Kartu Keluarga setelah pindah alamat. Gunakan bahasa ramah, maksimal dua kalimat."
                      className={fieldClass(false)}
                    />
                  )}
                  <button type="button" className={chip + ' disabled:opacity-50'}
                    disabled={!canGenerate || uploading || generating || saving} onClick={generate}>
                    {generating ? 'Sedang membuat caption…' : usePrompt ? 'Buat Caption dari Instruksi' : 'Buat Caption dari Gambar'}
                  </button>
                </fieldset>
                <div aria-live="polite" className="mt-2 space-y-2 text-sm">
                  {captionError && <p className="text-danger">{captionError}</p>}
                  {notes && <p>Catatan untuk petugas: {notes}</p>}
                  {draft && <div className="rounded-xl border border-line p-3">
                    <p className="whitespace-pre-wrap">{draft}</p>
                    <button type="button" className={chip} disabled={saving || generating} onClick={() => { setCaption(draft); setDraft(''); }}>Gunakan Caption Ini</button>
                  </div>}
                </div>
                <p
                  className={`mt-1.5 text-xs tabular-nums ${
                    over ? 'text-danger' : 'text-muted'
                  }`}
                >
                  {caption.length.toLocaleString('id-ID')}/
                  {limit.toLocaleString('id-ID')} karakter (batas{' '}
                  {previewPlatform === 'Twitter' ? 'X' : previewPlatform})
                </p>
                {selectedPlatforms.includes('Twitter') &&
                  previewPlatform !== 'Twitter' &&
                  caption.length > PLATFORM_LIMIT['Twitter'] && (
                    <p className="mt-1 flex items-center gap-1 text-xs text-danger">
                      <i className="ti ti-alert-triangle text-xs" aria-hidden="true" />
                      Caption melebihi 280 karakter untuk X / Twitter ({caption.length}/280).
                    </p>
                  )}
              </div>

              {/* Platform tujuan upload */}
              <fieldset>
                <div className="mb-1.5 flex items-center justify-between">
                  <legend className="text-sm font-medium text-ink">
                    Platform tujuan upload
                  </legend>
                  <span className="text-xs text-muted">
                    {selectedPlatforms.length} dipilih
                  </span>
                </div>
                <p className="mb-2.5 text-xs text-muted">
                  Pilih platform tujuan (bisa satu atau lebih). Jadwal dianggap selesai jika platform yang dipilih sudah terunggah.
                </p>

                <div className="grid grid-cols-3 gap-2">
                  {PLATFORMS.map((p) => {
                    const isSelected = selectedPlatforms.includes(p);
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => togglePlatform(p)}
                        aria-pressed={isSelected}
                        className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border p-3 text-center transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                          isSelected
                            ? 'border-accent bg-accent-soft/60 text-accent ring-1 ring-accent'
                            : 'border-line bg-surface text-ink-soft hover:border-line-strong hover:bg-bg/60'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <i
                            className={`ti ${PLATFORM_ICON[p]} text-lg`}
                            aria-hidden="true"
                          />
                          <span className="text-xs font-semibold text-ink">
                            {p === 'Twitter' ? 'X' : p}
                          </span>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] ${
                            isSelected ? 'font-medium text-accent' : 'text-muted'
                          }`}
                        >
                          <i
                            className={`ti ${
                              isSelected
                                ? 'ti-circle-check-filled'
                                : 'ti-circle'
                            } text-xs`}
                            aria-hidden="true"
                          />
                          {isSelected ? 'Dipilih' : 'Tidak dipilih'}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {selectedPlatforms.includes('Instagram') && (
                  <label className="mt-3 flex items-center gap-2 text-sm text-ink">
                    <input type="checkbox" checked={autoInstagram} disabled={!imageRef}
                      onChange={e => setAutoInstagram(e.target.checked)} />
                    {video ? 'Terbitkan video sebagai Instagram Reel' : 'Terbitkan foto ke Instagram'} otomatis saat jadwal tayang
                  </label>
                )}
                {video && selectedPlatforms.includes('TikTok') && (
                  <div className="mt-3 space-y-1.5 text-sm">
                    <label htmlFor="tiktok-mode" className="font-medium text-ink">Publikasi video TikTok</label>
                    <select id="tiktok-mode" className={fieldClass(false)} value={tiktokMode}
                      disabled={!imageRef || saving} onChange={e => setTiktokMode(e.target.value)}>
                      <option value="manual">Unggah sendiri</option>
                      <option value="buffer">Terbitkan otomatis lewat Buffer</option>
                      <option value="draft">Kirim draf ke TikTok</option>
                    </select>
                    {tiktokMode === 'buffer' && (
                      <p>Video dan caption akan diterbitkan ke akun TikTok tim saat jadwal tiba.</p>
                    )}
                    {tiktokMode === 'draft' && (
                      <p>Buka notifikasi TikTok untuk mengisi caption, memilih visibilitas, dan menekan Posting.</p>
                    )}
                  </div>
                )}
                {selectedPlatforms.includes('Facebook') && (
                  <label className="mt-3 flex items-center gap-2 text-sm text-ink">
                    <input type="checkbox" checked={autoFacebook} disabled={!imageRef} onChange={e => setAutoFacebook(e.target.checked)} />
                    Terbitkan otomatis ke Facebook Page
                  </label>
                )}
                {errors.platforms && (
                  <p className="mt-1.5 text-xs text-danger">
                    {errors.platforms}
                  </p>
                )}
              </fieldset>

              {/* Info ringkas status penyelesaian */}
              <div className="flex items-start gap-3 rounded-xl bg-bg p-3.5">
                <i className="ti ti-info-circle mt-0.5 text-base text-accent" aria-hidden="true" />
                <div className="text-xs leading-relaxed text-muted">
                  {selectedPlatforms.length === 0 ? (
                    <p className="text-danger">
                      Pilih minimal satu platform di atas agar jadwal dapat diproses.
                    </p>
                  ) : selectedPlatforms.length === 1 ? (
                    <p>
                      Jadwal ini hanya akan dipantau untuk{' '}
                      <span className="font-semibold text-ink">
                        {selectedPlatforms[0] === 'Twitter' ? 'X' : selectedPlatforms[0]}
                      </span>
                      . Status otomatis menjadi{' '}
                      <span className="font-semibold text-ink">Selesai</span> saat platform tersebut dicentang di agenda.
                    </p>
                  ) : (
                    <p>
                      Jadwal ini dipantau untuk{' '}
                      <span className="font-semibold text-ink">{selectedPlatforms.length} platform</span> (
                      {selectedPlatforms
                        .map((p) => (p === 'Twitter' ? 'X' : p))
                        .join(', ')}
                      ). Status otomatis menjadi{' '}
                      <span className="font-semibold text-ink">Selesai</span> saat semua platform terpilih dicentang di agenda.
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* ───── Kolom pratinjau ───── */}
            <aside
              className={`border-t border-line bg-bg p-5 lg:border-l lg:border-t-0 ${
                tab === 'preview' ? 'block' : 'hidden lg:block'
              }`}
            >
              <p className="mb-3 text-sm font-medium text-ink">Pratinjau langsung</p>
              <LivePreview
                platform={previewPlatform}
                setPlatform={setPreviewPlatform}
                title={title}
                caption={caption}
                photo={photo}
                video={video}
                availablePlatforms={
                  selectedPlatforms.length > 0 ? selectedPlatforms : undefined
                }
              />
            </aside>
          </div>

          {/* Footer */}
          <div className="flex flex-wrap items-center gap-3 border-t border-line px-6 py-4">
            {confirmDiscard ? (
              <div role="alert" className="flex w-full flex-wrap items-center gap-3">
                <p className="text-sm text-ink">Buang perubahan yang belum disimpan?</p>
                <div className="ml-auto flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDiscard(false)}
                    className="cursor-pointer rounded-xl border border-line px-4 py-2 text-sm font-medium text-ink-soft hover:border-line-strong hover:text-ink"
                  >
                    Lanjut mengisi
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="cursor-pointer rounded-xl bg-danger px-4 py-2 text-sm font-medium text-bg hover:opacity-90"
                  >
                    Buang
                  </button>
                </div>
              </div>
            ) : (
              <div className="ml-auto flex gap-2">
                <button
                  type="button"
                  onClick={requestClose}
                  disabled={saving}
                  className="cursor-pointer rounded-xl border border-line px-4 py-2.5 text-sm font-medium text-ink-soft transition-colors hover:border-line-strong hover:text-ink disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving || generating || uploading || Boolean(file && !imageRef)}
                  className="inline-flex min-w-36 cursor-pointer items-center justify-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  {saving && (
                    <i className="ti ti-loader-2 animate-spin text-base" aria-hidden="true" />
                  )}
                  {saving ? 'Menyimpan…' : 'Simpan jadwal'}
                </button>
              </div>
            )}
          </div>
        </form>
      </Dialog>

      {templatesOpen && (
        <TemplateModal
          templates={templates}
          onSelect={applyTemplate}
          onClose={() => setTemplatesOpen(false)}
        />
      )}
    </>
  );
}

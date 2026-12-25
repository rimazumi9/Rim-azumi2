import { useRef, useState } from 'react';
import { X, ImagePlus } from 'lucide-react';
import { api } from '../api';
import { getTranslations } from '../i18n';
import type { GameCategory, Language } from '../types';
import { compressImageForUpload, MAX_IMAGE_UPLOAD_BYTES } from '../utils/platform';

const PALETTES = [
  { from: '#7CC6FE', to: '#F6B8CC' },
  { from: '#8CA8F8', to: '#B9E3FF' },
  { from: '#F59BB8', to: '#FCD5CE' },
  { from: '#7BD3EA', to: '#A1EEBD' },
  { from: '#9AA8C7', to: '#D8E2F2' },
];

export function AddGameModal({
  open,
  lang,
  onClose,
  onCreated,
}: {
  open: boolean;
  lang: Language;
  onClose: () => void;
  onCreated: (game: GameCategory) => void;
}) {
  const t = getTranslations(lang);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [name, setName] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [genre, setGenre] = useState('');
  const [description, setDescription] = useState('');
  const [accentIdx, setAccentIdx] = useState(0);
  const [coverUrl, setCoverUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleCoverFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
      setError(t.imageHint);
      return;
    }
    setUploading(true);
    setError('');
    try {
      const { dataUrl } = await compressImageForUpload(file, 2048, 0.94);
      const res = await api.uploadImage(dataUrl);
      setCoverUrl(res.url);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const palette = PALETTES[accentIdx];
      const { game } = await api.createGame({
        name,
        nameAr: nameAr || name,
        genre: genre || 'Gaming',
        genreAr: genre || 'ألعاب',
        description,
        descriptionAr: description,
        coverUrl,
        accentFrom: palette.from,
        accentTo: palette.to,
      });
      setName('');
      setNameAr('');
      setGenre('');
      setDescription('');
      setCoverUrl('');
      onCreated(game);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4 backdrop-blur-md" onClick={onClose}>
      <div
        className="animate-fade-up liquid-glass-strong relative w-full max-w-md max-h-[90vh] overflow-y-auto rounded-[28px] p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={t.close}
          className="liquid-glass-subtle absolute top-4 end-4 flex h-9 w-9 items-center justify-center rounded-full text-slate-600 dark:text-slate-200"
        >
          <X className="h-4.5 w-4.5" />
        </button>

        <h2 className="text-lg font-bold text-slate-900 dark:text-white">{t.newGameTitle}</h2>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">{t.gameNameEn}</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Valorant"
              dir="ltr"
              className="liquid-input w-full rounded-2xl px-4 py-2.5 text-sm text-start"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">{t.gameNameAr}</label>
            <input
              type="text"
              value={nameAr}
              onChange={(e) => setNameAr(e.target.value)}
              placeholder="مثال: فالورانت"
              className="liquid-input w-full rounded-2xl px-4 py-2.5 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">{t.gameGenre}</label>
            <input
              type="text"
              value={genre}
              onChange={(e) => setGenre(e.target.value)}
              placeholder="FPS / RPG / Sandbox"
              className="liquid-input w-full rounded-2xl px-4 py-2.5 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">{t.gameDescription}</label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="liquid-input w-full rounded-2xl px-4 py-2.5 text-sm resize-none"
            />
          </div>

          {/* Accent gradient picker */}
          <div className="flex items-center gap-2.5">
            {PALETTES.map((p, i) => (
              <button
                key={p.from}
                type="button"
                onClick={() => setAccentIdx(i)}
                aria-label={`Color ${i + 1}`}
                className={`h-8 w-8 rounded-full transition-transform ${
                  accentIdx === i ? 'scale-110 ring-2 ring-sky-500 ring-offset-2 ring-offset-white dark:ring-offset-slate-900' : ''
                }`}
                style={{ background: `linear-gradient(135deg, ${p.from}, ${p.to})` }}
              />
            ))}
          </div>

          <div>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="hidden"
              onChange={(e) => handleCoverFile(e.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="liquid-glass-subtle flex w-full min-h-[44px] items-center justify-center gap-2 rounded-2xl px-4 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              <ImagePlus className="h-4 w-4 text-sky-500" />
              <span>{uploading ? t.uploading : coverUrl ? t.savedSuccess : t.gameCover}</span>
            </button>
          </div>

          {error && (
            <p className="rounded-xl bg-rose-500/12 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">{error}</p>
          )}

          <button
            type="submit"
            disabled={submitting || uploading}
            className="liquid-btn-primary flex min-h-[46px] w-full items-center justify-center rounded-2xl text-sm font-semibold disabled:opacity-60"
          >
            {submitting ? t.loading : t.createGame}
          </button>
        </form>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { X, ImagePlus, Camera, Plus, Gamepad2, ChevronDown } from 'lucide-react';
import { api } from '../api';
import { getTranslations } from '../i18n';
import {
  compressImageForUpload,
  MAX_IMAGE_UPLOAD_BYTES,
  requestCameraPermissionNatively,
  requestMediaPermissionsNatively,
} from '../utils/platform';
import type { GameCategory, Language, PostItem } from '../types';

interface PublishModalProps {
  open: boolean;
  lang: Language;
  games: GameCategory[];
  editingPost?: PostItem | null;
  defaultGameId?: string;
  onClose: () => void;
  onSaved: (post: PostItem, isEdit: boolean) => void;
}

export function PublishModal({
  open,
  lang,
  games,
  editingPost,
  defaultGameId,
  onClose,
  onSaved,
}: PublishModalProps) {
  const t = getTranslations(lang);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const [imageUrl, setImageUrl] = useState('');
  const [aspectRatio, setAspectRatio] = useState(1.2);
  const [gameId, setGameId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [hashtags, setHashtags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState('');
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [suggestedTags, setSuggestedTags] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    setError('');
    setTagDraft('');
    if (editingPost) {
      setImageUrl(editingPost.imageUrl);
      setAspectRatio(editingPost.aspectRatio || 1.2);
      setGameId(editingPost.gameId);
      setTitle(editingPost.title);
      setDescription(editingPost.description);
      setHashtags(editingPost.hashtags);
    } else {
      setImageUrl('');
      setAspectRatio(1.2);
      setGameId(defaultGameId && defaultGameId !== 'all' ? defaultGameId : games[0]?.id || '');
      setTitle('');
      setDescription('');
      setHashtags([]);
    }
  }, [open, editingPost, defaultGameId, games]);

  useEffect(() => {
    if (!open || !gameId) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      api
        .suggestHashtags(gameId, tagDraft.replace(/^#+/, '').trim())
        .then((res) => {
          if (!cancelled) setSuggestedTags(res.suggestions || []);
        })
        .catch(() => {
          if (!cancelled) setSuggestedTags([]);
        });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, gameId, tagDraft]);

  if (!open) return null;

  const isEdit = Boolean(editingPost);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
      setError(t.imageHint);
      return;
    }
    setUploading(true);
    setError('');
    try {
      const { dataUrl, aspectRatio: measuredRatio } = await compressImageForUpload(file, 4096, 0.94);
      setAspectRatio(measuredRatio);
      const res = await api.uploadImage(dataUrl);
      setImageUrl(res.url);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const commitTag = () => {
    const clean = tagDraft.replace(/^#+/, '').replace(/,/g, '').trim().slice(0, 28);
    if (!clean) return;
    if (!hashtags.some((tItem) => tItem.toLowerCase() === clean.toLowerCase()) && hashtags.length < 10) {
      setHashtags((prev) => [...prev, clean]);
    }
    setTagDraft('');
  };

  const submitForm = async () => {
    setError('');
    if (!imageUrl) {
      setError(lang === 'ar' ? 'يرجى اختيار صورة أولاً.' : 'Please choose a screenshot image first.');
      return;
    }
    if (!gameId) {
      setError(lang === 'ar' ? 'يرجى تحديد اللعبة المناسبة.' : 'Please select a game section.');
      return;
    }
    if (title.trim().length < 2) {
      setError(lang === 'ar' ? 'يرجى كتابة عنوان مناسب.' : 'Please enter a title.');
      return;
    }
    setSubmitting(true);
    try {
      const finalTags = tagDraft.trim()
        ? Array.from(new Set([...hashtags, tagDraft.replace(/^#+/, '').trim().slice(0, 28)])).slice(0, 10)
        : hashtags;

      if (editingPost) {
        const { post } = await api.updatePost(editingPost.id, {
          gameId,
          title,
          description,
          hashtags: finalTags,
        });
        onSaved(post, true);
      } else {
        const { post } = await api.createPost({
          gameId,
          title,
          description,
          imageUrl,
          aspectRatio,
          hashtags: finalTags,
        });
        onSaved(post, false);
      }
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-stretch justify-center bg-[#23183c]/45 p-0 backdrop-blur-md sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="animate-fade-up liquid-glass-strong relative flex h-[100dvh] w-full max-w-lg flex-col overflow-y-auto rounded-none border-0 bg-gradient-to-b from-[#f3edff]/96 via-[#f8eefc]/96 to-[#edf3ff]/96 dark:from-[#1f1734]/95 dark:to-[#171128]/98 sm:h-auto sm:max-h-[94vh] sm:rounded-[32px] sm:border pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Reference Top Bar: X  ·  Create Post  ·  Pink Publish Pill */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-white/70 dark:border-white/10 bg-white/70 dark:bg-[#1f1734]/80 px-5 py-3.5 pt-safe backdrop-blur-2xl">
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="flex h-9 w-9 items-center justify-center rounded-full text-[#2b2042] dark:text-white hover:bg-white/60 dark:hover:bg-white/10"
          >
            <X className="h-5 w-5" />
          </button>

          <h2 className="text-base font-extrabold text-[#1e1633] dark:text-white">
            {isEdit ? t.editPostTitle : t.publishTitle}
          </h2>

          <button
            type="button"
            disabled={submitting || uploading}
            onClick={() => void submitForm()}
            className="liquid-pill-active min-h-[36px] rounded-full px-5 text-xs font-bold transition-transform active:scale-95 disabled:opacity-55"
          >
            {submitting ? '...' : isEdit ? t.saveChanges : t.publishAction}
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitForm();
          }}
          className="space-y-4 p-5"
        >
          {/* Image Preview / Gallery + Camera Pickers */}
          {!isEdit ? (
            <div>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="hidden"
                onChange={(e) => {
                  void handleFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <input
                ref={cameraRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  void handleFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              {imageUrl ? (
                <div className="relative overflow-hidden rounded-[24px] border border-white/80 bg-white/50 shadow-sm">
                  <img src={imageUrl} alt="Preview" className="max-h-64 w-full object-contain bg-black/5" />
                  <div className="absolute bottom-3 end-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        requestCameraPermissionNatively();
                        cameraRef.current?.click();
                      }}
                      className="liquid-glass-strong inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold text-[#2b2042] dark:text-white"
                    >
                      <Camera className="h-3.5 w-3.5 text-[#f04fa6]" />
                      {t.takePhoto}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        requestMediaPermissionsNatively();
                        fileRef.current?.click();
                      }}
                      className="liquid-glass-strong inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold text-[#2b2042] dark:text-white"
                    >
                      <ImagePlus className="h-3.5 w-3.5 text-[#7c3aed]" />
                      {t.chooseFromGallery}
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    void handleFile(e.dataTransfer.files?.[0]);
                  }}
                  className="flex flex-col items-center justify-center rounded-[24px] border-2 border-dashed border-[#c084fc]/60 bg-white/50 dark:bg-violet-950/30 p-5 text-center"
                >
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#f472b6]/25 to-[#818cf8]/25 text-[#c026d3] dark:text-pink-300">
                    <ImagePlus className="h-6 w-6" />
                  </div>
                  <span className="mt-2.5 text-sm font-bold text-[#2b2042] dark:text-white">
                    {uploading ? t.uploading : t.chooseImage}
                  </span>
                  <span className="mt-1 text-xs text-[#7a6f99] dark:text-violet-200/75">{t.imageHint20mb}</span>
                  <div className="mt-4 grid w-full max-w-xs grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => {
                        requestMediaPermissionsNatively();
                        fileRef.current?.click();
                      }}
                      className="liquid-pill-active flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-4 text-xs font-bold transition-transform active:scale-95 disabled:opacity-60"
                    >
                      <ImagePlus className="h-4 w-4" />
                      {t.chooseFromGallery}
                    </button>
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => {
                        requestCameraPermissionNatively();
                        cameraRef.current?.click();
                      }}
                      className="liquid-glass-strong flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-4 text-xs font-bold text-[#2b2042] dark:text-white transition-transform active:scale-95 disabled:opacity-60"
                    >
                      <Camera className="h-4 w-4 text-[#f04fa6]" />
                      {t.takePhoto}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="overflow-hidden rounded-[24px] border border-white/80 bg-white/50">
              <img src={imageUrl} alt={title} className="max-h-52 w-full object-cover" />
            </div>
          )}

          {/* Reference Select Game row */}
          <div className="liquid-glass-subtle flex items-center justify-between gap-3 rounded-2xl px-4 py-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#2b2042] dark:text-white shrink-0">
              <Gamepad2 className="h-4.5 w-4.5 text-[#7c3aed] dark:text-violet-300" />
              <span>{t.selectGame}</span>
            </div>
            <div className="relative min-w-0">
              <select
                required
                value={gameId}
                onChange={(e) => setGameId(e.target.value)}
                className="appearance-none rounded-full border border-white/85 bg-white/80 dark:bg-white/10 py-1.5 ps-3.5 pe-8 text-xs font-bold text-[#3f335c] dark:text-white focus:outline-none focus:ring-2 focus:ring-pink-400/50"
              >
                {games.map((g) => (
                  <option key={g.id} value={g.id} className="text-slate-900">
                    {lang === 'ar' ? g.nameAr || g.name : g.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute top-1/2 end-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#6c618a] dark:text-violet-200" />
            </div>
          </div>

          {/* Title */}
          <div>
            <label className="mb-1.5 block px-1 text-xs font-bold text-[#4c3f6b] dark:text-violet-200">
              {t.postTitleLabel}
            </label>
            <input
              type="text"
              required
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t.postTitlePlaceholder}
              className="liquid-input w-full rounded-2xl px-4 py-3 text-sm"
            />
          </div>

          {/* Description */}
          <div>
            <label className="mb-1.5 block px-1 text-xs font-bold text-[#4c3f6b] dark:text-violet-200">
              {t.postDescLabel}
            </label>
            <textarea
              rows={3}
              maxLength={600}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t.postDescPlaceholder}
              className="liquid-input w-full rounded-2xl px-4 py-3 text-sm resize-none"
            />
          </div>

          {/* Add Tags Pills matching reference */}
          <div>
            <label className="mb-1.5 block px-1 text-xs font-bold text-[#4c3f6b] dark:text-violet-200">
              {t.hashtagsLabel}
            </label>
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/85 bg-white/55 dark:border-white/15 dark:bg-[#1a132e]/50 p-2.5">
              {hashtags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setHashtags((prev) => prev.filter((item) => item !== tag))}
                  dir="ltr"
                  className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-[#ede9fe] to-[#fce7f3] dark:from-violet-500/30 dark:to-pink-500/25 px-3 py-1 text-xs font-semibold text-[#6d28d9] dark:text-violet-100"
                >
                  #{tag}
                  <X className="h-3 w-3 opacity-70" />
                </button>
              ))}
              <div className="flex flex-1 min-w-[140px] items-center gap-1.5">
                <input
                  type="text"
                  value={tagDraft}
                  onChange={(e) => setTagDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ',') {
                      e.preventDefault();
                      commitTag();
                    }
                  }}
                  placeholder={t.hashtagsPlaceholder}
                  className="flex-1 bg-transparent px-1.5 py-1 text-xs text-[#1e1633] dark:text-white placeholder:text-[#9085ad] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={commitTag}
                  aria-label="Add tag"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/90 dark:bg-white/15 text-[#7c3aed] dark:text-white shadow-sm"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            {suggestedTags.length > 0 && hashtags.length < 10 && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 px-1">
                {suggestedTags
                  .filter((s) => !hashtags.some((h) => h.toLowerCase() === s.toLowerCase()))
                  .slice(0, 8)
                  .map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      dir="ltr"
                      onClick={() => {
                        setHashtags((prev) =>
                          prev.some((h) => h.toLowerCase() === suggestion.toLowerCase()) || prev.length >= 10
                            ? prev
                            : [...prev, suggestion]
                        );
                        setTagDraft('');
                      }}
                      className="rounded-full border border-violet-200/80 bg-white/65 px-2.5 py-0.5 text-[11px] font-semibold text-[#6d28d9] transition hover:bg-violet-100 dark:border-white/15 dark:bg-white/10 dark:text-violet-200"
                    >
                      + #{suggestion}
                    </button>
                  ))}
              </div>
            )}
          </div>

          {error && (
            <p className="rounded-2xl bg-rose-500/14 border border-rose-400/30 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-200">
              {error}
            </p>
          )}
        </form>
      </div>
    </div>
  );
}

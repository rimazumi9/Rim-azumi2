import React, { useEffect, useState } from 'react';
import { Check, FolderPlus, Lock, Globe, Trash2, X } from 'lucide-react';
import { api } from '../api';
import type { CollectionItem, Language } from '../types';

interface CollectionsModalProps {
  open: boolean;
  language: Language;
  postId?: string;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export const CollectionsModal: React.FC<CollectionsModalProps> = ({
  open,
  language,
  postId,
  onClose,
  onToast,
}) => {
  const isAr = language === 'ar';
  const [collections, setCollections] = useState<CollectionItem[]>([]);
  const [name, setName] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [loading, setLoading] = useState(false);

  const load = () => {
    setLoading(true);
    api
      .getCollections()
      .then((res) => setCollections(res.collections))
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (open) load();
  }, [open]);

  if (!open) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return;
    try {
      await api.createCollection({ name: name.trim(), isPrivate, postId });
      setName('');
      onToast(isAr ? 'تم إنشاء المجموعة' : 'Collection created');
      load();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error');
    }
  };

  const handleTogglePost = async (col: CollectionItem) => {
    if (!postId) return;
    try {
      const res = await api.toggleCollectionPost(col.id, postId);
      setCollections((prev) =>
        prev.map((c) => (c.id === col.id ? { ...c, postIds: res.postIds, postsCount: res.postsCount } : c))
      );
      onToast(
        res.added
          ? isAr
            ? `أُضيف إلى ${col.name}`
            : `Saved to ${col.name}`
          : isAr
            ? `أُزيل من ${col.name}`
            : `Removed from ${col.name}`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error');
    }
  };

  const handleTogglePrivacy = async (col: CollectionItem) => {
    try {
      await api.updateCollection(col.id, { isPrivate: !col.isPrivate });
      setCollections((prev) => prev.map((c) => (c.id === col.id ? { ...c, isPrivate: !c.isPrivate } : c)));
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error');
    }
  };

  const handleDelete = async (colId: string) => {
    try {
      await api.deleteCollection(colId);
      setCollections((prev) => prev.filter((c) => c.id !== colId));
      onToast(isAr ? 'تم حذف المجموعة' : 'Collection deleted');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Error');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 backdrop-blur-sm sm:items-center">
      <div className="animate-modal-pop liquid-glass-card w-full max-w-md rounded-[28px] p-5">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-black text-[#1c1630] dark:text-white">
            {postId ? (isAr ? 'حفظ في مجموعة' : 'Save to collection') : isAr ? 'مجموعاتي' : 'My Collections'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/60 text-[#2b2147] dark:bg-white/10 dark:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleCreate} className="mb-4 space-y-2 rounded-2xl bg-white/50 p-3 dark:bg-white/8">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={isAr ? 'اسم المجموعة الجديدة...' : 'New collection name...'}
              className="min-w-0 flex-1 rounded-xl bg-white/80 px-3 py-2 text-xs text-[#1c1630] focus:outline-none dark:bg-white/10 dark:text-white"
            />
            <button
              type="submit"
              disabled={name.trim().length < 2}
              className="flex items-center gap-1 rounded-xl bg-gradient-to-r from-[#f04fa6] to-[#8f5cf6] px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              {isAr ? 'إنشاء' : 'Create'}
            </button>
          </div>
          <button
            type="button"
            onClick={() => setIsPrivate((v) => !v)}
            className="flex items-center gap-1.5 text-[11px] font-semibold text-[#645982] dark:text-[#c7bce6]"
          >
            {isPrivate ? <Lock className="h-3.5 w-3.5 text-[#f04fa6]" /> : <Globe className="h-3.5 w-3.5 text-emerald-500" />}
            {isPrivate ? (isAr ? 'مجموعة خاصة (تظهر لك فقط)' : 'Private (only you)') : isAr ? 'مجموعة عامة' : 'Public collection'}
          </button>
        </form>

        <div className="max-h-72 space-y-2 overflow-y-auto">
          {loading ? (
            <p className="py-6 text-center text-xs text-[#6d628c]">{isAr ? 'جارٍ التحميل...' : 'Loading...'}</p>
          ) : collections.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#6d628c] dark:text-[#b8acd8]">
              {isAr ? 'لم تنشئ أي مجموعة بعد.' : 'No collections yet.'}
            </p>
          ) : (
            collections.map((c) => {
              const hasPost = postId ? c.postIds.includes(postId) : false;
              return (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-2 rounded-2xl bg-white/65 p-2.5 dark:bg-white/10"
                >
                  <button
                    type="button"
                    onClick={() => (postId ? handleTogglePost(c) : undefined)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-start"
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-[#e7d6ff] to-[#ffd6ec]">
                      {c.previewImages?.[0] ? (
                        <img src={c.previewImages[0]} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <FolderPlus className="h-4 w-4 text-[#8f5cf6]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-[#1c1630] dark:text-white">{c.name}</p>
                      <p className="text-[10px] text-[#73688f] dark:text-[#b2a7d1]">
                        {c.postsCount + (c.externalLinks?.length || 0)} {isAr ? 'عنصر' : 'items'} · {c.isPrivate ? (isAr ? 'خاصة' : 'Private') : isAr ? 'عامة' : 'Public'}
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-1">
                    {postId && (
                      <button
                        type="button"
                        onClick={() => handleTogglePost(c)}
                        className={`flex h-7 w-7 items-center justify-center rounded-full ${
                          hasPost ? 'bg-[#f04fa6] text-white' : 'bg-white/70 text-[#6d628c] dark:bg-white/15 dark:text-white'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleTogglePrivacy(c)}
                      title={isAr ? 'تغيير الخصوصية' : 'Toggle privacy'}
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-white/70 text-[#6d628c] dark:bg-white/15 dark:text-white"
                    >
                      {c.isPrivate ? <Lock className="h-3.5 w-3.5" /> : <Globe className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(c.id)}
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

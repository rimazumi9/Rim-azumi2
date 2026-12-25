import React, { useState } from 'react';
import { Flag, X } from 'lucide-react';
import { api } from '../api';
import type { Language } from '../types';

interface ReportModalProps {
  open: boolean;
  language: Language;
  targetType: 'post' | 'user';
  targetId: string;
  targetLabel?: string;
  onClose: () => void;
  onToast: (msg: string) => void;
}

const REASONS_AR = ['محتوى غير لائق', 'رسائل مزعجة أو سبام', 'انتحال شخصية', 'سرقة حقوق أو صور', 'تحرش أو إساءة', 'أخرى'];
const REASONS_EN = ['Inappropriate content', 'Spam or scam', 'Impersonation', 'Copyright issue', 'Harassment', 'Other'];

export const ReportModal: React.FC<ReportModalProps> = ({
  open,
  language,
  targetType,
  targetId,
  targetLabel,
  onClose,
  onToast,
}) => {
  const isAr = language === 'ar';
  const reasons = isAr ? REASONS_AR : REASONS_EN;
  const [reason, setReason] = useState(reasons[0]);
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.submitReport({ targetType, targetId, reason, details });
      onToast(isAr ? 'تم إرسال البلاغ للمراجعة' : 'Report submitted for review');
      setDetails('');
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : isAr ? 'تعذر إرسال البلاغ' : 'Could not submit report');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 backdrop-blur-sm sm:items-center">
      <form onSubmit={handleSubmit} className="liquid-glass-card w-full max-w-md space-y-3 rounded-[28px] p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Flag className="h-5 w-5 text-rose-500" />
            <h3 className="text-base font-black text-[#1c1630] dark:text-white">
              {targetType === 'post'
                ? isAr
                  ? 'الإبلاغ عن منشور'
                  : 'Report Post'
                : isAr
                  ? 'الإبلاغ عن حساب'
                  : 'Report Account'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-white/60 text-[#2b2147] dark:bg-white/10 dark:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {targetLabel && (
          <p className="truncate rounded-xl bg-white/50 px-3 py-1.5 text-xs font-semibold text-[#5b5079] dark:bg-white/8 dark:text-[#c7bce6]">
            {targetLabel}
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          {reasons.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setReason(r)}
              className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                reason === r
                  ? 'bg-rose-500 text-white'
                  : 'bg-white/65 text-[#493e66] dark:bg-white/10 dark:text-[#dcd3f2]'
              }`}
            >
              {r}
            </button>
          ))}
        </div>

        <textarea
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          rows={3}
          placeholder={isAr ? 'تفاصيل إضافية (اختياري)...' : 'Additional details (optional)...'}
          className="w-full rounded-2xl bg-white/75 p-3 text-xs text-[#1c1630] focus:outline-none dark:bg-white/10 dark:text-white"
        />

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-full bg-rose-500 py-2.5 text-sm font-bold text-white shadow-md disabled:opacity-60"
        >
          {submitting ? (isAr ? 'جارٍ الإرسال...' : 'Sending...') : isAr ? 'إرسال البلاغ' : 'Submit Report'}
        </button>
      </form>
    </div>
  );
};

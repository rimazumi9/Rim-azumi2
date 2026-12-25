import { useEffect, useRef, useState } from 'react';
import { X, Mail, Lock, User as UserIcon, AtSign, Copy, Check, AlertCircle, CheckCircle2, RotateCcw } from 'lucide-react';
import { api, isStandaloneEmbeddedApp } from '../api';
import { getTranslations } from '../i18n';
import type { CurrentUser, Language, OAuthProviderStatus } from '../types';
import { copyTextSafely, isAndroidNativeApp, openExternalUrlNatively } from '../utils/platform';
import { formatOAuthErrorMessage, type OAuthProviderId } from '../utils/authErrors';
import { BrandLogoMark } from './BrandMark';

interface AuthModalProps {
  open: boolean;
  lang: Language;
  onClose: () => void;
  onAuthenticated: (user: CurrentUser) => void;
}

type ProviderId = 'google' | 'facebook' | 'x';

export function AuthModal({ open, lang, onClose, onAuthenticated }: AuthModalProps) {
  const isAr = lang === 'ar';
  const t = getTranslations(lang);
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [mode, setMode] = useState<'register' | 'login' | 'recover'>('register');
  const [signupStep, setSignupStep] = useState<'form' | 'verify' | 'success'>('form');
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resendingCode, setResendingCode] = useState(false);
  const [verifiedUser, setVerifiedUser] = useState<CurrentUser | null>(null);
  const [emailSetupNeeded, setEmailSetupNeeded] = useState(false);
  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);
  const [recoveryStep, setRecoveryStep] = useState<'request' | 'confirm'>('request');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [recoveryMsg, setRecoveryMsg] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [providers, setProviders] = useState<OAuthProviderStatus | null>(null);
  const [setupProvider, setSetupProvider] = useState<ProviderId | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [oauthBusy, setOauthBusy] = useState<ProviderId | null>(null);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (!open) {
      stopPolling();
      return;
    }
    setError('');
    setRecoveryMsg('');
    setRecoveryStep('request');
    setRecoveryCode('');
    setSignupStep('form');
    setOtpDigits(['', '', '', '', '', '']);
    setResendCooldown(0);
    setVerifiedUser(null);
    setEmailSetupNeeded(false);
    setSetupProvider(null);
    setShowEmailForm(false);
    api.getProviders().then(setProviders).catch(() => {});
  }, [open]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const tId = window.setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(tId);
  }, [resendCooldown]);

  useEffect(() => {
    if (!open) return;
    const onMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source !== popupRef.current) return;
      const data = event.data as { type?: string; message?: string; provider?: string };
      if (data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setOauthBusy(null);
        try {
          const { user } = await api.me();
          if (user) {
            onAuthenticated(user);
            onClose();
          } else {
            setError(
              isAr
                ? 'تم التحقق مع المزوّد لكن تعذّر حفظ الجلسة في المتصفح. تأكد من السماح بملفات تعريف الارتباط أو افتح التطبيق في نافذة مستقلة.'
                : 'Sign-in succeeded with the provider, but the browser blocked the session cookie. Allow cookies or open the app in a separate tab.'
            );
          }
        } catch {
          setError(isAr ? 'تعذّر تحميل بيانات الحساب بعد تسجيل الدخول.' : 'Failed to load account after sign-in.');
        }
      } else if (data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setOauthBusy(null);
        const prov =
          data.provider === 'google' || data.provider === 'facebook' || data.provider === 'x'
            ? (data.provider as OAuthProviderId)
            : undefined;
        setError(formatOAuthErrorMessage(data.message || '', lang, prov));
      }
    };
    const onOAuthResume = () => {
      setOauthBusy((current) => {
        if (current) {
          setError(isAr ? 'تم إلغاء تسجيل الدخول. يمكنك المحاولة مرة أخرى.' : 'Sign-in was cancelled. You can try again.');
        }
        return null;
      });
    };
    window.addEventListener('message', onMessage);
    window.addEventListener('rimazumi-oauth-resume', onOAuthResume);
    return () => {
      window.removeEventListener('message', onMessage);
      window.removeEventListener('rimazumi-oauth-resume', onOAuthResume);
      stopPolling();
    };
  }, [open, lang, isAr, onAuthenticated, onClose]);

  if (!open) return null;

  const handleOAuthClick = async (provider: ProviderId) => {
    setError('');
    setSetupProvider(null);
    setOauthBusy(provider);
    try {
      const nativeAndroid = isAndroidNativeApp();
      const { url } = await api.getOAuthUrl(provider, nativeAndroid ? 'android' : 'web');
      if (nativeAndroid && openExternalUrlNatively(url)) {
        return;
      }
      const win = window.open(url, 'rim_azumi_oauth', 'width=560,height=680');
      if (!win) {
        setOauthBusy(null);
        setError(lang === 'ar' ? 'يرجى السماح بالنوافذ المنبثقة لإتمام تسجيل الدخول.' : 'Please allow popups to sign in.');
        return;
      }
      popupRef.current = win;
      stopPolling();
      pollTimerRef.current = window.setInterval(() => {
        if (win.closed) {
          stopPolling();
          popupRef.current = null;
          setOauthBusy(null);
          api
            .me()
            .then(({ user }) => {
              if (user) {
                onAuthenticated(user);
                onClose();
              }
            })
            .catch(() => {});
        }
      }, 500);
    } catch (err) {
      setOauthBusy(null);
      const e = err as Error & { status?: number };
      if (e.status === 501) {
        setSetupProvider(provider);
      } else {
        setError(
          e.message ||
            (isAr ? 'تعذّر بدء تسجيل الدخول. تحقّق من الاتصال وحاول مجدداً.' : 'Could not start sign-in. Check your connection and try again.')
        );
      }
    }
  };

  const formatOtpError = (msg: string) => {
    if (msg.includes('VERIFICATION_CODE_EXPIRED') || msg.toLowerCase().includes('expired')) {
      return isAr ? 'انتهت صلاحية رمز التحقق. يرجى طلب رمز جديد.' : 'This verification code has expired. Please request a new one.';
    }
    if (msg.includes('TOO_MANY_ATTEMPTS') || msg.toLowerCase().includes('too many invalid')) {
      return isAr ? 'تجاوزت عدد المحاولات المسموح بها. اطلب رمزاً جديداً.' : 'Too many invalid attempts. Please request a new code.';
    }
    if (msg.includes('INVALID_VERIFICATION_CODE') || msg.toLowerCase().includes('incorrect verification')) {
      return isAr ? 'رمز التحقق غير صحيح. يرجى المحاولة مرة أخرى.' : 'Incorrect verification code. Please try again.';
    }
    return msg;
  };

  const handleOtpDigitChange = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, '');
    if (cleaned.length > 1) {
      const next = [...otpDigits];
      for (let i = 0; i < 6 && index + i < 6; i++) {
        next[index + i] = cleaned[i] || '';
      }
      setOtpDigits(next);
      const focusIdx = Math.min(5, index + cleaned.length);
      otpRefs.current[focusIdx]?.focus();
      return;
    }
    const next = [...otpDigits];
    next[index] = cleaned;
    setOtpDigits(next);
    if (cleaned && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = otpDigits.join('');
    if (!/^\d{6}$/.test(code)) {
      setError(isAr ? 'أدخل رمز التحقق المكوّن من 6 أرقام.' : 'Enter the 6-digit verification code.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const res = await api.verifyRegisterCode({ email, code });
      setVerifiedUser(res.user);
      setSignupStep('success');
      onAuthenticated(res.user);
      window.setTimeout(() => {
        onClose();
      }, 1700);
    } catch (err) {
      setError(formatOtpError((err as Error).message));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || resendingCode) return;
    setError('');
    setResendingCode(true);
    try {
      const res = await api.resendRegisterCode(email);
      setOtpDigits(['', '', '', '', '', '']);
      setResendCooldown(res.resendCooldownSeconds || 60);
      setRecoveryMsg(isAr ? 'تم إرسال رمز تحقق جديد إلى بريدك الإلكتروني.' : 'A new verification code has been sent.');
      otpRefs.current[0]?.focus();
    } catch (err) {
      setError(formatOtpError((err as Error).message));
    } finally {
      setResendingCode(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setRecoveryMsg('');
    setEmailSetupNeeded(false);
    setSubmitting(true);
    try {
      if (mode === 'recover') {
        if (recoveryStep === 'request') {
          const res = await api.requestRecovery(email);
          setRecoveryMsg(
            res.message ||
              (isAr
                ? 'تم تسجيل طلب الاستعادة. أدخل رمز التحقق لمتابعة تغيير كلمة المرور.'
                : 'Recovery request recorded. Enter your verification code to reset password.')
          );
          setRecoveryStep('confirm');
        } else {
          await api.confirmRecovery({ email, code: recoveryCode, newPassword: password });
          setRecoveryMsg(isAr ? 'تم تحديث كلمة المرور بنجاح. يمكنك تسجيل الدخول الآن.' : 'Password reset! You can sign in now.');
          setMode('login');
          setRecoveryStep('request');
          setRecoveryCode('');
          setPassword('');
        }
        return;
      }
      if (mode === 'login') {
        const res = await api.login({ email, password });
        onAuthenticated(res.user);
        onClose();
      } else if (isStandaloneEmbeddedApp()) {
        const res = await api.register({ email, password, displayName, username: username || undefined });
        onAuthenticated(res.user);
        onClose();
      } else {
        const res = await api.requestRegisterCode({
          email,
          password,
          displayName,
          username: username || undefined,
        });
        setOtpDigits(['', '', '', '', '', '']);
        setResendCooldown(res.resendCooldownSeconds || 60);
        setSignupStep('verify');
        window.setTimeout(() => otpRefs.current[0]?.focus(), 120);
      }
    } catch (err) {
      const e2 = err as Error & { status?: number };
      if (e2.status === 501 && mode === 'register') {
        setEmailSetupNeeded(true);
        setError(
          isAr
            ? 'خدمة إرسال رمز التحقق عبر البريد الإلكتروني غير مُعدّة بعد. أضف RESEND_API_KEY و EMAIL_FROM في إعدادات Secrets.'
            : 'Email verification delivery is not configured yet. Add RESEND_API_KEY and EMAIL_FROM in Settings > Secrets.'
        );
      } else {
        setError(e2.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const isOfflineStandalone = isStandaloneEmbeddedApp();
  const callbackUrl = isOfflineStandalone
    ? ''
    : providers?.callbackUrl || `${window.location.origin}/auth/callback`;
  const androidDeepLinkUrl = providers?.androidCallbackUrl || 'rimazumi://oauth-callback';
  const providerLabel = (p: ProviderId) => (p === 'google' ? 'Google' : p === 'facebook' ? 'Facebook' : 'X / Twitter');
  const providerEnvKeys = (p: ProviderId) =>
    p === 'google'
      ? ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']
      : p === 'facebook'
      ? ['FACEBOOK_CLIENT_ID', 'FACEBOOK_CLIENT_SECRET']
      : ['X_CLIENT_ID', 'X_CLIENT_SECRET'];

  const copyCallback = async () => {
    const ok = await copyTextSafely(callbackUrl);
    setCopiedUrl(ok);
    if (ok) {
      window.setTimeout(() => setCopiedUrl(false), 1800);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-stretch justify-center bg-[#23183c]/45 p-0 backdrop-blur-md sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="animate-fade-up relative flex h-[100dvh] w-full flex-col overflow-hidden overflow-y-auto rounded-none border-0 shadow-[0_32px_70px_rgba(74,40,136,0.34)] sm:h-auto sm:max-h-[92vh] sm:max-w-md sm:rounded-[34px] sm:border sm:border-white/75"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Pure CSS luminous pastel aurora backdrop */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed sm:absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 18% 15%, rgba(255, 200, 236, 0.9) 0%, rgba(255, 200, 236, 0) 52%), radial-gradient(circle at 86% 26%, rgba(160, 214, 255, 0.9) 0%, rgba(160, 214, 255, 0) 56%), linear-gradient(180deg, #988df2 0%, #c8a2f5 48%, #77a3f0 100%)',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none fixed sm:absolute -top-20 -end-16 h-60 w-60 rounded-full bg-white/30 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none fixed sm:absolute bottom-8 -start-12 h-56 w-56 rounded-full bg-pink-200/35 blur-3xl"
        />

        <div className="relative z-10 flex min-h-full flex-1 flex-col justify-between px-6 pb-7 pt-10 sm:p-7 pt-safe pb-safe">
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="absolute top-4 end-4 flex h-10 w-10 items-center justify-center rounded-full border border-white/60 bg-white/28 text-white backdrop-blur-xl transition-transform hover:bg-white/45 active:scale-95"
          >
            <X className="h-4.5 w-4.5" />
          </button>

          {/* Crown + Brand + Liquid Glass Medallion */}
          <div className="flex flex-col items-center pt-4 text-center sm:pt-1">
            <h2
              dir="ltr"
              className="font-display mt-2 text-[34px] font-extrabold tracking-[0.1em] text-white drop-shadow-[0_4px_16px_rgba(88,52,162,0.35)]"
            >
              RIM AZUMI
            </h2>
            <p className="mt-1 text-xs font-semibold text-white/95 drop-shadow-sm">{t.authSubtitle}</p>

            <div className="mt-6 flex h-28 w-28 items-center justify-center overflow-hidden rounded-full border-[3px] border-white/90 bg-white shadow-[0_14px_34px_rgba(92,58,164,0.34),0_0_24px_rgba(255,255,255,0.45)] sm:mt-4 sm:h-24 sm:w-24">
              <BrandLogoMark size={84} />
            </div>
          </div>

          {!showEmailForm ? (
            <div className="mt-auto pt-8 space-y-3 sm:mt-6 sm:pt-0 sm:space-y-2.5">
              {/* Google Pill Button */}
              <button
                type="button"
                disabled={oauthBusy !== null}
                onClick={() => void handleOAuthClick('google')}
                className="flex min-h-[52px] sm:min-h-[48px] w-full items-center justify-center gap-3 rounded-full border border-white/90 bg-white/90 px-5 text-sm font-semibold text-slate-800 shadow-[0_8px_22px_rgba(74,40,136,0.14)] backdrop-blur-xl transition-all hover:bg-white active:scale-[0.985] disabled:opacity-60"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.49 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.44a5.51 5.51 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.57-5.15 3.57-8.83z" />
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.9l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.11A12 12 0 0 0 12 24z" />
                  <path fill="#FBBC05" d="M5.28 14.3a7.2 7.2 0 0 1 0-4.6V6.59H1.28a12 12 0 0 0 0 10.82l4-3.11z" />
                  <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.6 4.58 1.79l3.43-3.43C17.95 1.18 15.24 0 12 0A12 12 0 0 0 1.28 6.59l4 3.11c.95-2.84 3.6-4.95 6.72-4.95z" />
                </svg>
                <span>{oauthBusy === 'google' ? t.loading : t.continueGoogle}</span>
              </button>

              {/* Facebook Pill Button */}
              <button
                type="button"
                disabled={oauthBusy !== null}
                onClick={() => void handleOAuthClick('facebook')}
                className="flex min-h-[52px] sm:min-h-[48px] w-full items-center justify-center gap-3 rounded-full border border-white/90 bg-white/90 px-5 text-sm font-semibold text-slate-800 shadow-[0_8px_22px_rgba(74,40,136,0.14)] backdrop-blur-xl transition-all hover:bg-white active:scale-[0.985] disabled:opacity-60"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#1877F2" d="M24 12a12 12 0 1 0-13.88 11.86v-8.39H7.08V12h3.04V9.36c0-3 1.79-4.66 4.53-4.66 1.31 0 2.68.23 2.68.23v2.95h-1.51c-1.49 0-1.95.92-1.95 1.87V12h3.32l-.53 3.47h-2.79v8.39A12 12 0 0 0 24 12z" />
                </svg>
                <span>{oauthBusy === 'facebook' ? t.loading : t.continueFacebook}</span>
              </button>

              {/* X / Twitter Pill Button */}
              <button
                type="button"
                disabled={oauthBusy !== null}
                onClick={() => void handleOAuthClick('x')}
                className="flex min-h-[52px] sm:min-h-[48px] w-full items-center justify-center gap-3 rounded-full border border-white/90 bg-white/90 px-5 text-sm font-semibold text-slate-800 shadow-[0_8px_22px_rgba(74,40,136,0.14)] backdrop-blur-xl transition-all hover:bg-white active:scale-[0.985] disabled:opacity-60"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
                <span>{oauthBusy === 'x' ? t.loading : t.continueX}</span>
              </button>

              <div className="my-2 flex items-center gap-3 text-xs font-medium text-white/90">
                <div className="h-px flex-1 bg-white/45" />
                <span>{t.orEmail}</span>
                <div className="h-px flex-1 bg-white/45" />
              </div>

              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                  setSetupProvider(null);
                  setShowEmailForm(true);
                }}
                className="flex min-h-[52px] sm:min-h-[48px] w-full items-center justify-center gap-2.5 rounded-full border border-white/85 bg-white/28 px-5 text-sm font-semibold text-white backdrop-blur-xl transition-all hover:bg-white/40 active:scale-[0.985]"
              >
                <Mail className="h-4.5 w-4.5" />
                <span>{t.signUp}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                  setSetupProvider(null);
                  setShowEmailForm(true);
                }}
                className="flex min-h-[36px] w-full items-center justify-center text-xs font-semibold text-white/95 hover:underline"
              >
                {t.signIn}
              </button>

              <p className="pt-2 text-center text-[11px] leading-relaxed text-white/80">
                {t.termsNote}
              </p>
            </div>
          ) : mode === 'register' && signupStep === 'success' ? (
            <div className="mt-auto animate-fade-up rounded-[28px] border border-white/80 bg-white/88 p-6 text-center shadow-[0_20px_50px_rgba(124,58,237,0.22)] backdrop-blur-2xl sm:mt-5">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-[#f04fa6] to-[#9c7dff] text-white shadow-[0_10px_28px_rgba(240,79,166,0.38)] animate-bounce">
                <CheckCircle2 className="h-9 w-9" />
              </div>
              <h3 className="mt-4 text-lg font-extrabold text-[#1e1633]">
                {isAr ? 'تم التحقق من بريدك الإلكتروني بنجاح' : 'Email verified successfully'}
              </h3>
              <p className="mt-1.5 text-xs font-medium text-[#5c5079]">
                {isAr
                  ? `مرحباً ${verifiedUser?.displayName || displayName}! جارٍ نقلك إلى الصفحة الرئيسية...`
                  : `Welcome ${verifiedUser?.displayName || displayName}! Taking you to your home feed...`}
              </p>
            </div>
          ) : mode === 'register' && signupStep === 'verify' ? (
            <div className="mt-auto animate-fade-up rounded-[28px] border border-white/80 bg-white/85 p-5 shadow-[0_20px_50px_rgba(124,58,237,0.2)] backdrop-blur-2xl sm:mt-5">
              <div className="text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#f04fa6]/20 to-[#9c7dff]/25 text-[#7c3aed]">
                  <Mail className="h-6 w-6 text-[#f04fa6]" />
                </div>
                <h3 className="mt-3 text-base font-extrabold text-[#1e1633]">
                  {isAr ? 'أدخل رمز التحقق' : 'Enter verification code'}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-[#5c5079]">
                  {isAr
                    ? 'إذا كان البريد صالحاً وجديداً، فقد أرسلنا رمزاً من 6 أرقام إلى:'
                    : 'If eligible, we sent a 6-digit verification code to:'}
                </p>
                <p dir="ltr" className="mt-0.5 truncate text-xs font-bold text-[#7c3aed]">
                  {email}
                </p>
              </div>

              <form onSubmit={(e) => void handleVerifyOtp(e)} className="mt-4 space-y-3.5">
                <div dir="ltr" className="grid grid-cols-6 gap-2">
                  {otpDigits.map((digit, i) => (
                    <input
                      key={i}
                      ref={(el) => {
                        otpRefs.current[i] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={digit}
                      onChange={(e) => handleOtpDigitChange(i, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(i, e)}
                      aria-label={`${isAr ? 'رقم' : 'Digit'} ${i + 1}`}
                      className="h-12 w-full rounded-2xl border border-[#c8b8f6]/80 bg-white/90 text-center text-lg font-extrabold text-[#1e1633] shadow-[inset_0_2px_6px_rgba(124,58,237,0.08)] outline-none transition-all focus:border-[#f04fa6] focus:ring-2 focus:ring-[#f04fa6]/30"
                    />
                  ))}
                </div>

                {recoveryMsg && (
                  <p className="rounded-2xl bg-emerald-500/15 px-3 py-2 text-center text-xs font-medium text-emerald-800">
                    {recoveryMsg}
                  </p>
                )}

                {error && (
                  <p className="rounded-2xl bg-rose-500/15 px-3 py-2 text-center text-xs font-medium text-rose-700">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting || otpDigits.join('').length !== 6}
                  className="liquid-btn-primary flex min-h-[46px] w-full items-center justify-center rounded-full text-sm font-bold disabled:opacity-55"
                >
                  {submitting
                    ? t.loading
                    : isAr
                      ? 'تأكيد البريد وإنشاء الحساب'
                      : 'Verify & Create Account'}
                </button>
              </form>

              <div className="mt-3.5 flex items-center justify-between gap-2 text-xs font-semibold text-violet-800/85">
                <button
                  type="button"
                  disabled={resendCooldown > 0 || resendingCode}
                  onClick={() => void handleResendOtp()}
                  className="inline-flex items-center gap-1 hover:underline disabled:opacity-55 disabled:no-underline"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {resendCooldown > 0
                    ? isAr
                      ? `إعادة الإرسال (${resendCooldown}ث)`
                      : `Resend (${resendCooldown}s)`
                    : isAr
                      ? 'إعادة إرسال الرمز'
                      : 'Resend code'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSignupStep('form');
                    setError('');
                    setRecoveryMsg('');
                  }}
                  className="hover:underline"
                >
                  {isAr ? 'تعديل البريد' : 'Change email'}
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-auto rounded-[26px] border border-white/75 bg-white/82 p-4 shadow-lg backdrop-blur-2xl sm:mt-5">
              <div className="mb-3.5 grid grid-cols-2 rounded-full bg-violet-100/80 p-1">
                <button
                  type="button"
                  onClick={() => { setMode('login'); setSignupStep('form'); setError(''); setEmailSetupNeeded(false); }}
                  className={`min-h-[36px] rounded-full text-xs font-bold transition-all ${
                    mode === 'login' ? 'liquid-pill-active' : 'text-violet-900/75'
                  }`}
                >
                  {t.signIn}
                </button>
                <button
                  type="button"
                  onClick={() => { setMode('register'); setSignupStep('form'); setError(''); setEmailSetupNeeded(false); }}
                  className={`min-h-[36px] rounded-full text-xs font-bold transition-all ${
                    mode === 'register' ? 'liquid-pill-active' : 'text-violet-900/75'
                  }`}
                >
                  {t.signUp}
                </button>
              </div>

              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-2.5">
                {mode === 'register' && (
                  <>
                    <div className="relative">
                      <UserIcon className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-violet-400" />
                      <input
                        type="text"
                        required
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder={t.displayName}
                        className="liquid-input w-full rounded-full py-2.5 ps-10 pe-4 text-sm"
                      />
                    </div>
                    <div className="relative">
                      <AtSign className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-violet-400" />
                      <input
                        type="text"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder={t.username}
                        dir="ltr"
                        className="liquid-input w-full rounded-full py-2.5 ps-10 pe-4 text-sm text-start"
                      />
                    </div>
                  </>
                )}
                <div className="relative">
                  <Mail className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-violet-400" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t.email}
                    dir="ltr"
                    className="liquid-input w-full rounded-full py-2.5 ps-10 pe-4 text-sm text-start"
                  />
                </div>
                {mode === 'recover' && recoveryStep === 'confirm' && (
                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-violet-400" />
                    <input
                      type="text"
                      required
                      value={recoveryCode}
                      onChange={(e) => setRecoveryCode(e.target.value)}
                      placeholder={isAr ? 'رمز الاستعادة' : 'Recovery code'}
                      dir="ltr"
                      className="liquid-input w-full rounded-full py-2.5 ps-10 pe-4 text-sm text-start"
                    />
                  </div>
                )}
                {(mode !== 'recover' || recoveryStep === 'confirm') && (
                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-violet-400" />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        mode === 'recover'
                          ? isAr
                            ? 'كلمة المرور الجديدة'
                            : 'New password'
                          : mode === 'register'
                          ? `${t.password} (${t.passwordHint})`
                          : t.password
                      }
                      dir="ltr"
                      className="liquid-input w-full rounded-full py-2.5 ps-10 pe-4 text-sm text-start"
                    />
                  </div>
                )}

                {recoveryMsg && (
                  <p className="rounded-2xl bg-emerald-500/15 px-3 py-2 text-xs font-medium text-emerald-800">
                    {recoveryMsg}
                  </p>
                )}

                {error && (
                  <p className="rounded-2xl bg-rose-500/15 px-3 py-2 text-xs font-medium text-rose-700">
                    {error}
                  </p>
                )}

                {emailSetupNeeded && (
                  <p dir="ltr" className="rounded-2xl bg-violet-500/10 px-3 py-2 text-center font-mono text-[11px] font-semibold text-violet-900">
                    RESEND_API_KEY  ·  EMAIL_FROM
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="liquid-btn-primary mt-1 flex min-h-[46px] w-full items-center justify-center rounded-full text-sm font-bold disabled:opacity-60"
                >
                  {submitting
                    ? t.loading
                    : mode === 'recover'
                    ? recoveryStep === 'request'
                      ? isAr
                        ? 'طلب رمز استعادة'
                        : 'Request recovery code'
                      : isAr
                      ? 'تأكيد كلمة المرور الجديدة'
                      : 'Reset password'
                    : mode === 'login'
                    ? t.signIn
                    : isAr
                    ? 'إرسال رمز التحقق'
                    : 'Send verification code'}
                </button>
              </form>

              <div className="mt-3 flex items-center justify-between gap-2 text-xs font-semibold text-violet-800/80">
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setRecoveryMsg('');
                    setEmailSetupNeeded(false);
                    if (mode === 'recover') {
                      setMode('login');
                    } else {
                      setMode('recover');
                      setRecoveryStep('request');
                    }
                  }}
                  className="hover:underline"
                >
                  {mode === 'recover'
                    ? isAr
                      ? 'العودة لتسجيل الدخول'
                      : 'Back to sign in'
                    : isAr
                    ? 'نسيت كلمة المرور؟'
                    : 'Forgot password?'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowEmailForm(false)}
                  className="hover:underline"
                >
                  Google / Facebook / X
                </button>
              </div>
            </div>
          )}

          {error && !showEmailForm && (
            <p className="mt-3 rounded-2xl border border-rose-200/80 bg-white/88 px-3.5 py-2.5 text-center text-xs font-semibold text-rose-700 backdrop-blur-xl">
              {error}
            </p>
          )}

          {setupProvider && !providers?.[setupProvider] && (
            <div className="mt-4 rounded-2xl border border-white/80 bg-white/88 p-4 text-xs text-slate-800 backdrop-blur-xl">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-pink-600" />
                <div className="min-w-0 flex-1">
                  {isOfflineStandalone ? (
                    <>
                      <p className="font-bold">
                        {isAr
                          ? `يتطلب تسجيل الدخول عبر ${providerLabel(setupProvider)} ربط التطبيق بالخادم`
                          : `${providerLabel(setupProvider)} sign-in requires a connected server`}
                      </p>
                      <p className="mt-1 leading-relaxed text-slate-600">
                        {isAr
                          ? 'هذه النسخة من APK تعمل في الوضع المحلي غير المتصل لأن رابط الخادم غير مضبوط وقت البناء. لا تُوضع مفاتيح OAuth السرية داخل التطبيق أبداً؛ اضبط متغير RIM_AZUMI_API_BASE_URL في GitHub وأعد البناء، أو استخدم البريد الإلكتروني حالياً.'
                          : 'This APK was built in standalone offline mode because the HTTPS backend URL was not set at build time. OAuth secrets are never stored in the APK; set RIM_AZUMI_API_BASE_URL in GitHub and rebuild, or use email sign-in for now.'}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="font-bold">
                        {t.oauthSetupTitle} {providerLabel(setupProvider)}
                      </p>
                      <p className="mt-1 leading-relaxed text-slate-600">{t.oauthSetupBody}</p>
                      {callbackUrl && (
                        <div className="mt-2 flex items-center gap-1.5 rounded-xl bg-violet-50 px-2.5 py-2 border border-violet-200">
                          <code dir="ltr" className="truncate text-[11px] flex-1">
                            {callbackUrl}
                          </code>
                          <button
                            type="button"
                            onClick={() => void copyCallback()}
                            className="flex shrink-0 items-center gap-1 rounded-lg bg-pink-500/15 px-2 py-1 text-[11px] font-semibold text-pink-700"
                          >
                            {copiedUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                            {copiedUrl ? t.copied : t.copy}
                          </button>
                        </div>
                      )}
                      <p dir="ltr" className="mt-2 font-mono text-[11px] text-slate-600">
                        {providerEnvKeys(setupProvider).join('  ·  ')}
                      </p>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                        {isAr ? (
                          <>
                            ملاحظة: الرابط الداخلي <code dir="ltr" className="font-mono text-violet-700">{androidDeepLinkUrl}</code> يُستخدم تلقائياً للعودة لتطبيق Android ولا يُسجَّل كرابط ويب في Google Cloud.
                          </>
                        ) : (
                          <>
                            Note: <code dir="ltr" className="font-mono text-violet-700">{androidDeepLinkUrl}</code> is only the internal Android return link handled automatically by the server, not the Google Cloud Web Redirect URI.
                          </>
                        )}
                      </p>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

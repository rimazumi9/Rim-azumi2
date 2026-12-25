import type { Language } from '../types';

export type OAuthProviderId = 'google' | 'facebook' | 'x';

/**
 * Maps OAuth callback/runtime error codes to clear, honest user-facing messages.
 * Never claims success; returns Arabic when lang === 'ar', English otherwise.
 */
export function formatOAuthErrorMessage(
  rawCode: string,
  lang: Language,
  provider?: OAuthProviderId
): string {
  const isAr = lang === 'ar';
  const code = rawCode.trim().toLowerCase();
  const providerName =
    provider === 'google'
      ? 'Google'
      : provider === 'facebook'
      ? 'Facebook'
      : provider === 'x'
      ? 'X'
      : isAr
      ? 'مزوّد الدخول'
      : 'the provider';

  switch (code) {
    case 'access_denied':
    case 'user_denied':
      return isAr
        ? `تم إلغاء تسجيل الدخول عبر ${providerName}.`
        : `Sign-in with ${providerName} was cancelled.`;
    case 'session_expired':
      return isAr
        ? 'انتهت مهلة جلسة تسجيل الدخول. يرجى المحاولة مرة أخرى.'
        : 'Sign-in session expired. Please try again.';
    case 'invalid_csrf':
      return isAr
        ? 'تعذّر التحقق من أمان جلسة تسجيل الدخول. أعد المحاولة من نفس الصفحة.'
        : 'Could not verify sign-in session security. Please retry from the same tab.';
    case 'provider_not_configured':
      return isAr
        ? `خدمة تسجيل الدخول عبر ${providerName} غير مُعدّة على الخادم بعد.`
        : `${providerName} sign-in is not configured on the server yet.`;
    case 'token_exchange_failed':
      return isAr
        ? `تعذّر إكمال التحقق مع ${providerName}. تأكد من تطابق رابط الاستدعاء والمفاتيح ثم حاول مجدداً.`
        : `Could not verify the sign-in token with ${providerName}. Check redirect URI and credentials and try again.`;
    case 'profile_failed':
      return isAr
        ? `تعذّر جلب بيانات حسابك من ${providerName}.`
        : `Could not retrieve your profile from ${providerName}.`;
    case 'account_suspended':
      return isAr ? 'تم تعليق هذا الحساب.' : 'This account has been suspended.';
    case 'missing_code_or_state':
      return isAr
        ? 'بيانات العودة من تسجيل الدخول غير مكتملة. حاول مرة أخرى.'
        : 'Incomplete sign-in callback data. Please try again.';
    case 'unexpected_error':
      return isAr
        ? 'حدث خطأ غير متوقع أثناء تسجيل الدخول. حاول مرة أخرى.'
        : 'An unexpected error occurred during sign-in. Please try again.';
    default:
      if (!code) {
        return isAr
          ? 'فشل تسجيل الدخول. يرجى المحاولة مرة أخرى.'
          : 'Sign-in failed. Please try again.';
      }
      return isAr
        ? `تعذّر إتمام تسجيل الدخول: ${rawCode}`
        : `Sign-in failed: ${rawCode}`;
  }
}

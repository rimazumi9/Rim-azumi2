export function isEmailProviderConfigured(): boolean {
  const apiKey = (process.env['RESEND_API_KEY'] || '').trim();
  const from = (process.env['EMAIL_FROM'] || '').trim();
  return Boolean(apiKey && from && !apiKey.startsWith('MY_'));
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function sendVerificationEmail(params: {
  to: string;
  code: string;
  displayName: string;
  expiresMinutes?: number;
}): Promise<{ ok: true } | { ok: false; error: 'EMAIL_PROVIDER_NOT_CONFIGURED' | 'EMAIL_SEND_FAILED'; detail?: string }> {
  const apiKey = (process.env['RESEND_API_KEY'] || '').trim();
  const from = (process.env['EMAIL_FROM'] || '').trim();
  if (!apiKey || !from || apiKey.startsWith('MY_')) {
    return { ok: false, error: 'EMAIL_PROVIDER_NOT_CONFIGURED' };
  }

  const minutes = params.expiresMinutes ?? 10;
  const safeName = escapeHtml(params.displayName || 'Player');
  const safeCode = escapeHtml(params.code);

  const html = `<!doctype html>
<html lang="ar" dir="rtl">
  <body style="margin:0;padding:28px 16px;background:linear-gradient(135deg,#f3edff 0%,#fceaf4 100%);font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1e1633;">
    <div style="max-width:460px;margin:0 auto;padding:32px 26px;border-radius:26px;background:rgba(255,255,255,0.94);border:1px solid #ece3ff;box-shadow:0 16px 40px rgba(124,58,237,0.12);text-align:center;">
      <div style="font-size:20px;font-weight:800;letter-spacing:0.12em;color:#7c3aed;margin-bottom:8px;" dir="ltr">RIM AZUMI</div>
      <h1 style="margin:0 0 10px;font-size:20px;font-weight:800;color:#1e1633;">تأكيد بريدك الإلكتروني</h1>
      <p style="margin:0 0 22px;font-size:14px;line-height:1.7;color:#5c5079;">
        مرحباً ${safeName}، استخدم رمز التحقق التالي لإكمال إنشاء حسابك في RIM AZUMI:
      </p>
      <div dir="ltr" style="display:inline-block;padding:16px 28px;border-radius:18px;background:linear-gradient(90deg,#f04fa6 0%,#9c7dff 100%);color:#ffffff;font-size:30px;font-weight:800;letter-spacing:0.28em;box-shadow:0 10px 26px rgba(240,79,166,0.28);">
        ${safeCode}
      </div>
      <p style="margin:22px 0 0;font-size:12px;color:#7a6f99;">
        الرمز صالح لمدة ${minutes} دقائق ويُستخدم مرة واحدة فقط. إذا لم تطلب إنشاء حساب، يمكنك تجاهل هذه الرسالة بأمان.
      </p>
    </div>
  </body>
</html>`;

  const text = `RIM AZUMI\n\nمرحباً ${params.displayName || 'Player'},\nرمز تأكيد بريدك الإلكتروني هو: ${params.code}\nصالح لمدة ${minutes} دقائق ويُستخدم مرة واحدة فقط.\n\nHello ${params.displayName || 'Player'},\nYour RIM AZUMI email verification code is: ${params.code}\nIt expires in ${minutes} minutes and can only be used once.`;

  try {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject: `RIM AZUMI — رمز تأكيد البريد الإلكتروني: ${params.code}`,
        html,
        text,
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      console.error('Resend email send failed:', resp.status, errText.slice(0, 300));
      return { ok: false, error: 'EMAIL_SEND_FAILED', detail: `HTTP ${resp.status}` };
    }
    return { ok: true };
  } catch (err) {
    console.error('Resend email error:', err);
    return { ok: false, error: 'EMAIL_SEND_FAILED' };
  }
}

export async function sendExistingAccountNotice(params: { to: string }): Promise<void> {
  const apiKey = (process.env['RESEND_API_KEY'] || '').trim();
  const from = (process.env['EMAIL_FROM'] || '').trim();
  if (!apiKey || !from || apiKey.startsWith('MY_')) return;

  try {
    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject: 'RIM AZUMI — محاولة تسجيل بحساب موجود',
        text: 'تمت محاولة إنشاء حساب جديد باستخدام هذا البريد الإلكتروني، لكن لديك حساب مسجّل مسبقاً. يمكنك تسجيل الدخول أو استخدام خيار استعادة كلمة المرور.\n\nA sign-up attempt was made with this email, which is already registered on RIM AZUMI. Please sign in or use password recovery.',
      }),
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    // Non-blocking anti-enumeration notice
  }
}

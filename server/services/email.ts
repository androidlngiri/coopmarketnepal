export interface SendEmailInput {
  to: string | string[];
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
}

export interface SendEmailResult {
  configured: boolean;
  sent: boolean;
  status: 'sent' | 'unconfigured' | 'invalid_recipient' | 'failed';
  message: string;
  providerId?: string;
}

const DEFAULT_EMAIL_FROM = 'Sahakari Bazar Nepal <noreply@sahakaribazar.com>';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isEmailConfigured(): boolean {
  const apiKey = String(process.env.RESEND_API_KEY || '').trim();
  return apiKey.length > 0;
}

export function getEmailFromAddress(): string {
  return String(process.env.EMAIL_FROM || '').trim() || DEFAULT_EMAIL_FROM;
}

export function escapeEmailHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function plainTextToEmailHtml(text: string, title?: string): string {
  const safeBody = escapeEmailHtml(text).replace(/\r?\n/g, '<br />');
  const safeTitle = title ? escapeEmailHtml(title) : 'Sahakari Bazar Nepal';
  return `<!doctype html>
<html lang="ne">
  <body style="margin:0;padding:24px;background:#f8faf9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1f2937;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;">
      <div style="background:#0f6b46;color:#ffffff;padding:14px 20px;font-weight:600;font-size:15px;">
        ${safeTitle}
      </div>
      <div style="padding:20px;font-size:14px;line-height:1.65;">
        ${safeBody}
      </div>
      <div style="padding:12px 20px;background:#f9fafb;border-top:1px solid #f3f4f6;font-size:12px;color:#6b7280;">
        सहकारी बजार नेपाल · sahakaribazar.com
      </div>
    </div>
  </body>
</html>`;
}

export async function sendTransactionalEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const apiKey = String(process.env.RESEND_API_KEY || '').trim();
  if (!apiKey) {
    return {
      configured: false,
      sent: false,
      status: 'unconfigured',
      message: 'Transactional email provider is not configured.',
    };
  }

  const rawRecipients = Array.isArray(input.to) ? input.to : [input.to];
  const recipients = Array.from(
    new Set(
      rawRecipients
        .map((addr) => String(addr || '').trim().toLowerCase())
        .filter((addr) => EMAIL_REGEX.test(addr))
    )
  ).slice(0, 20);

  if (recipients.length === 0) {
    return {
      configured: true,
      sent: false,
      status: 'invalid_recipient',
      message: 'No valid recipient email address provided.',
    };
  }

  const subject = String(input.subject || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 180);
  const text = String(input.text || '').trim();
  if (!subject || !text) {
    return {
      configured: true,
      sent: false,
      status: 'failed',
      message: 'Email subject and body are required.',
    };
  }

  const payload: Record<string, unknown> = {
    from: getEmailFromAddress(),
    to: recipients,
    subject,
    text,
    html: input.html ? input.html : plainTextToEmailHtml(text, subject),
  };

  if (input.replyTo && EMAIL_REGEX.test(input.replyTo.trim())) {
    payload.reply_to = input.replyTo.trim().toLowerCase();
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    let bodyJson: Record<string, unknown> | null = null;
    try {
      bodyJson = (await response.json()) as Record<string, unknown>;
    } catch {
      bodyJson = null;
    }

    if (!response.ok) {
      const errMsg =
        (bodyJson && typeof bodyJson.message === 'string' && bodyJson.message) ||
        `Email provider returned HTTP ${response.status}`;
      return {
        configured: true,
        sent: false,
        status: 'failed',
        message: errMsg.slice(0, 240),
      };
    }

    return {
      configured: true,
      sent: true,
      status: 'sent',
      message: 'Email sent successfully.',
      providerId: bodyJson && typeof bodyJson.id === 'string' ? bodyJson.id : undefined,
    };
  } catch (err) {
    const message =
      err instanceof Error && err.name === 'AbortError'
        ? 'Email request timed out.'
        : err instanceof Error
        ? err.message
        : 'Email request failed.';
    return {
      configured: true,
      sent: false,
      status: 'failed',
      message: message.slice(0, 240),
    };
  } finally {
    clearTimeout(timeout);
  }
}

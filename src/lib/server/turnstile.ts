/**
 * Cloudflare Turnstile: stops bots from submitting the website's forms.
 *
 * Set TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY (Cloudflare dashboard →
 * Turnstile). Without them the widget is not shown and submissions are not
 * checked, so local development and a fresh deploy keep working.
 */

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/** The field the widget adds to the form it sits in. */
export const TURNSTILE_FIELD = 'cf-turnstile-response';

export const turnstileSiteKey = () => (process.env.TURNSTILE_SITE_KEY || '').trim();
const secretKey = () => (process.env.TURNSTILE_SECRET_KEY || '').trim();

/** True when submissions must carry a valid Turnstile token. */
export const turnstileEnabled = () => Boolean(turnstileSiteKey() && secretKey());

export type TurnstileResult = { ok: true } | { ok: false; error: string };

export const TURNSTILE_FAILED = 'Please complete the security check (“Verify you are human”) and try again.';

/**
 * Checks a token with Cloudflare. Passes automatically when Turnstile is not
 * configured. A Cloudflare outage fails closed: the visitor is asked to retry.
 */
export async function verifyTurnstile(token: unknown, ip?: string | null, fetchImpl: typeof fetch = fetch): Promise<TurnstileResult> {
  if (!turnstileEnabled()) return { ok: true };
  const response = typeof token === 'string' ? token.trim() : '';
  if (!response || response.length > 2048) return { ok: false, error: TURNSTILE_FAILED };

  const body = new URLSearchParams({ secret: secretKey(), response });
  if (ip && ip !== 'unknown') body.set('remoteip', ip);
  try {
    const res = await fetchImpl(VERIFY_URL, { method: 'POST', body, signal: AbortSignal.timeout(8000) });
    const data = (await res.json()) as { success?: boolean; 'error-codes'?: string[] };
    if (data.success === true) return { ok: true };
    const codes = data['error-codes'] ?? [];
    // Misconfiguration on our side, not the visitor's fault: log it loudly.
    if (codes.some((c) => c.includes('secret') || c === 'internal-error')) console.error('[turnstile] verification error', codes);
    return { ok: false, error: TURNSTILE_FAILED };
  } catch (err) {
    console.error('[turnstile] could not reach Cloudflare', err);
    return { ok: false, error: 'We could not run the security check right now. Please try again in a moment.' };
  }
}

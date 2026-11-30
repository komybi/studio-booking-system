export type TurnstileConfig = {
  enabled: boolean
  misconfigured: boolean
  siteKey: string
  secretKey: string
}

export function getTurnstileConfig(): TurnstileConfig {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ?? ''
  const secretKey = process.env.TURNSTILE_SECRET_KEY?.trim() ?? ''
  const enabled = Boolean(siteKey && secretKey)
  return { enabled, misconfigured: Boolean(siteKey) !== Boolean(secretKey), siteKey, secretKey }
}

const VERIFY_ENDPOINT = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'

/**
 * Verifies a Turnstile token server-side.
 * When Turnstile is not configured (`enabled: false`), verification is
 * skipped so local development still works without keys.
 */
export async function verifyTurnstile(
  token: unknown,
  request: Request,
): Promise<{ ok: boolean; error?: string; status?: number }> {
  const { enabled, misconfigured, secretKey } = getTurnstileConfig()
  if (misconfigured) {
    return { ok: false, error: 'Turnstile is misconfigured. Configure both Turnstile keys.', status: 503 }
  }
  if (!enabled) return { ok: true }

  const response = String(token ?? '').trim()
  if (!response) return { ok: false, error: 'Complete the verification checkbox.' }

  try {
    const form = new URLSearchParams({ secret: secretKey, response })
    const forwardedFor = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    if (forwardedFor) form.set('remoteip', forwardedFor)

    const verification = await fetch(VERIFY_ENDPOINT, {
      method: 'POST',
      // Keep Cloudflare's verify endpoint out of Next's fetch cache.
      cache: 'no-store',
      body: form,
      signal: AbortSignal.timeout(10_000),
    })
    if (!verification.ok) {
      return { ok: false, error: 'Unable to verify the challenge. Please try again.' }
    }
    const data = (await verification.json().catch(() => null)) as { success?: boolean } | null
    if (data?.success !== true) return { ok: false, error: 'Verification failed. Please try again.' }
    return { ok: true }
  } catch (error) {
    console.error('[v0] Turnstile verification failed', error)
    return { ok: false, error: 'Unable to verify the challenge. Please try again.' }
  }
}

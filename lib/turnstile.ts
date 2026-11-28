export type TurnstileConfig = { enabled: boolean; siteKey: string }

export function getTurnstileConfig(): TurnstileConfig {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() ?? ''
  const secretKey = process.env.TURNSTILE_SECRET_KEY?.trim() ?? ''
  return { enabled: Boolean(siteKey && secretKey), siteKey }
}

export async function verifyTurnstile(token: unknown, request: Request): Promise<{ ok: boolean; error?: string }> {
  const config = getTurnstileConfig()
  if (!config.enabled) return { ok: true }
  const response = String(token ?? '').trim()
  if (!response) return { ok: false, error: 'Complete the verification checkbox.' }

  try {
    const form = new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY!.trim(), response })
    const forwardedFor = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    if (forwardedFor) form.set('remoteip', forwardedFor)
    const verification = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form })
    const data = await verification.json().catch(() => ({ success: false }))
    if (!data.success) return { ok: false, error: 'Verification failed. Please try again.' }
    return { ok: true }
  } catch (error) {
    console.error('[v0] Turnstile verification failed', error)
    return { ok: false, error: 'Unable to verify the challenge. Please try again.' }
  }
}

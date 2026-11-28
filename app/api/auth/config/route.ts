import { NextResponse } from 'next/server'
import { googleConfigured } from '@/lib/googleAuth'
import { getTurnstileConfig } from '@/lib/turnstile'

export async function GET() {
  const turnstile = getTurnstileConfig()
  return NextResponse.json({
    googleEnabled: googleConfigured(),
    turnstileEnabled: turnstile.enabled,
    turnstileSiteKey: turnstile.enabled ? turnstile.siteKey : '',
  })
}

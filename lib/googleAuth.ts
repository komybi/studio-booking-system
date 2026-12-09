const googleClientId = () => (process.env.AUTH_GOOGLE_ID ?? process.env.GOOGLE_CLIENT_ID)?.trim()
const googleClientSecret = () => (process.env.AUTH_GOOGLE_SECRET ?? process.env.GOOGLE_CLIENT_SECRET)?.trim()

export function googleConfigured() {
  return Boolean(googleClientId() && googleClientSecret())
}

export function googleAuthUrl(redirectUri: string, state: string) {
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.searchParams.set('client_id', googleClientId()!)
  url.searchParams.set('redirect_uri', redirectUri)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', 'openid email profile')
  url.searchParams.set('state', state)
  url.searchParams.set('prompt', 'select_account')
  return url
}

export async function fetchGoogleProfile(code: string, redirectUri: string) {
  const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: googleClientId()!,
      client_secret: googleClientSecret()!,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  })
  const tokens = await tokenResponse.json().catch(() => ({}))
  if (!tokenResponse.ok || !tokens.access_token) throw new Error('Google sign-in could not complete. Please try again.')

  const profileResponse = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  })
  const profile = await profileResponse.json().catch(() => ({}))
  if (!profileResponse.ok || !profile.email) throw new Error('Google account details could not be read. Please try again.')
  return {
    email: String(profile.email).trim().toLowerCase(),
    emailVerified: profile.email_verified === true,
    name: String(profile.name ?? ''),
  }
}

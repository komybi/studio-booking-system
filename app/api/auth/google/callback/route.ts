import { NextResponse, type NextRequest } from 'next/server'
import { getAppUrl } from '@/lib/appUrl'
import { createSession, setSessionCookie } from '@/lib/authSession'
import { getDb } from '@/lib/db'
import { fetchGoogleProfile, googleConfigured } from '@/lib/googleAuth'

function errorRedirect(_request: NextRequest, message: string) {
  const url = getAppUrl('/')
  url.searchParams.set('authError', message)
  const response = NextResponse.redirect(url)
  response.cookies.delete('studioflow_google_state')
  return response
}

export async function GET(request: NextRequest) {
  if (!googleConfigured()) return errorRedirect(request, 'Google sign-in is not configured.')

  const code = request.nextUrl.searchParams.get('code') ?? ''
  const state = request.nextUrl.searchParams.get('state') ?? ''
  const expectedState = request.cookies.get('studioflow_google_state')?.value ?? ''
  if (!code || !state || !expectedState || state !== expectedState) {
    return errorRedirect(request, 'Google sign-in verification failed. Please try again.')
  }

  try {
    const profile = await fetchGoogleProfile(code, getAppUrl('/api/auth/google/callback', request.url).toString())
    if (!profile.emailVerified) return errorRedirect(request, 'Verify your Google email address before signing in.')
    const db = await getDb()
    const users = db.collection('users')
    const user = await users.findOne({ email: profile.email }) ?? (await users.find({}, { projection: { _id: 1, email: 1 } }).toArray())
      .find((candidate) => typeof candidate.email === 'string' && candidate.email.trim().toLowerCase() === profile.email)
    if (!user) return errorRedirect(request, 'No studio account matches this Google email. Contact your administrator.')

    const token = await createSession(db, user._id)
    const response = NextResponse.redirect(getAppUrl('/', request.url))
    setSessionCookie(response, token, request)
    response.cookies.delete('studioflow_google_state')
    return response
  } catch (error) {
    console.error('[v0] Google callback failed', error)
    return errorRedirect(request, error instanceof Error ? error.message : 'Google sign-in failed. Please try again.')
  }
}

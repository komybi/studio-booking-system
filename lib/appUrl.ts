const DEFAULT_APP_URL = 'https://studio-booking-system-lac.vercel.app'

/** Base URL used for links sent in emails and OAuth redirects. */
export function getAppUrl(path = '/', requestUrl?: string | URL): URL {
  const configured = process.env.APP_BASE_URL?.trim()
  if (configured) return new URL(path, configured)
  if (process.env.NODE_ENV === 'production') return new URL(path, DEFAULT_APP_URL)
  if (requestUrl) {
    const request = new URL(requestUrl)
    if (request.hostname === '0.0.0.0') request.hostname = 'localhost'
    return new URL(path, request)
  }
  return new URL(path, DEFAULT_APP_URL)
}

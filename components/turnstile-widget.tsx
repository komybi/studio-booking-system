'use client'

import { useEffect, useRef, useState } from 'react'

type TurnstileApi = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string
  reset: (widgetId: string) => void
  remove: (widgetId: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

export type TurnstileTheme = 'light' | 'dark' | 'auto'
export type TurnstileSize = 'normal' | 'compact'

interface TurnstileWidgetProps {
  siteKey: string
  onToken: (token: string) => void
  theme?: TurnstileTheme
  size?: TurnstileSize
}

/**
 * Renders the Cloudflare Turnstile challenge widget.
 *
 * - Loads the Turnstile script on demand (once per page).
 * - Calls `onToken('')` when the token expires or on error so the parent
 *   form can clear its stored token.
 * - Removes the widget properly on unmount to avoid orphaned iframes.
 */
export default function TurnstileWidget({
  siteKey,
  onToken,
  theme = 'light',
  size = 'normal',
}: TurnstileWidgetProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const widgetIdRef = useRef<string | null>(null)
  const [loadError, setLoadError] = useState(false)
  // Keep the callback ref stable so the render closure never stales.
  const onTokenRef = useRef(onToken)
  onTokenRef.current = onToken

  useEffect(() => {
    if (!siteKey || !containerRef.current) return

    let mounted = true
    let script: HTMLScriptElement | null = null

    function handleScriptError() {
      if (mounted) setLoadError(true)
    }

    function renderWidget() {
      if (!mounted || !containerRef.current) return
      if (!window.turnstile) {
        setLoadError(true)
        return
      }

      // If a widget is already rendered in this container, remove it first.
      if (widgetIdRef.current) {
        try { window.turnstile!.remove(widgetIdRef.current) } catch { /* ignore */ }
        widgetIdRef.current = null
      }

      // Clear any stale iframe the previous render may have left.
      containerRef.current.innerHTML = ''

      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        theme: 'light',
        size: 'normal',
        // Always show the checkbox-style widget instead of hiding the challenge.
        appearance: 'always',
        callback: (token: string) => { if (!cancelled) onTokenRef.current(token) },
        'expired-callback': () => { if (!cancelled) onTokenRef.current('') },
        'error-callback': () => { if (!cancelled) onTokenRef.current('') },
      })
    }

    if (window.turnstile) {
      renderWidget()
    } else {
      // Reuse an existing script tag if another widget already injected it.
      script = document.querySelector<HTMLScriptElement>(
        'script[data-studioflow-turnstile]',
      )
      if (!script) {
        script = document.createElement('script')
        script.src =
          'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
        script.async = true
        script.defer = true
        script.dataset.studioflowTurnstile = 'true'
        document.head.appendChild(script)
      }
      script.addEventListener('load', renderWidget, { once: true })
      script.addEventListener('error', handleScriptError, { once: true })
    }

    return () => {
      mounted = false
      script?.removeEventListener('load', renderWidget)
      script?.removeEventListener('error', handleScriptError)
      if (widgetIdRef.current && window.turnstile) {
        try { window.turnstile.remove(widgetIdRef.current) } catch { /* ignore */ }
        widgetIdRef.current = null
      }
    }
  // Re-render if siteKey, theme, or size change.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteKey, theme, size])

  return (
    <div
      ref={containerRef}
      className="turnstile-widget"
      aria-label="Human verification challenge"
      role="region"
    >
      {loadError && <p role="alert">Unable to load verification. Check your connection and refresh the page.</p>}
    </div>
  )
}

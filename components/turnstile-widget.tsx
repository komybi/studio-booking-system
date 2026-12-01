'use client'

import { useEffect, useRef } from 'react'

type TurnstileApi = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string
  reset: (widgetId?: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

export default function TurnstileWidget({ siteKey, onToken }: { siteKey: string; onToken: (token: string) => void }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const onTokenRef = useRef(onToken)
  onTokenRef.current = onToken

  useEffect(() => {
    if (!siteKey || !containerRef.current) return
    let cancelled = false
    let widgetId: string | undefined

    const render = () => {
      if (cancelled || !window.turnstile || !containerRef.current) return
      containerRef.current.innerHTML = ''
      widgetId = window.turnstile.render(containerRef.current, {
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
      render()
    } else {
      let script = document.querySelector<HTMLScriptElement>('script[data-studioflow-turnstile]')
      if (!script) {
        script = document.createElement('script')
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
        script.async = true
        script.defer = true
        script.dataset.studioflowTurnstile = 'true'
        document.head.appendChild(script)
      }
      script.addEventListener('load', render, { once: true })
    }

    return () => {
      cancelled = true
      if (widgetId && window.turnstile) window.turnstile.reset(widgetId)
    }
  }, [siteKey])

  return <div className="turnstile-widget" ref={containerRef} />
}

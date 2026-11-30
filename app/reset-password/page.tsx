'use client'

import { FormEvent, useEffect, useRef, useState } from 'react'
import { Check, Eye, EyeOff, Globe } from 'lucide-react'
import TurnstileWidget from '@/components/turnstile-widget'
import { useLanguage } from '@/lib/i18n'

export default function ResetPasswordPage() {
  const { language, setLanguage, t } = useLanguage()
  const [token, setToken] = useState('')
  const tokenRef = useRef('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [captchaToken, setCaptchaToken] = useState('')
  const [captchaResetKey, setCaptchaResetKey] = useState(0)
  const [turnstileEnabled, setTurnstileEnabled] = useState(false)
  const [turnstileSiteKey, setTurnstileSiteKey] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [message, setMessage] = useState('')
  const [success, setSuccess] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!tokenRef.current) {
      tokenRef.current = new URLSearchParams(window.location.search).get('token') ?? ''
      setToken(tokenRef.current)
    }
    if (window.location.search) window.history.replaceState({}, '', '/reset-password')
    fetch('/api/auth/config', { cache: 'no-store' })
      .then(async (response) => response.ok ? await response.json() : {})
      .then((data) => {
        setTurnstileEnabled(Boolean(data.turnstileEnabled))
        setTurnstileSiteKey(String(data.turnstileSiteKey ?? ''))
      })
      .catch(() => undefined)
  }, [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setMessage('')
    setSuccess('')
    if (password.length < 8) return setMessage(t('Password must be 8+ characters.'))
    if (password !== confirm) return setMessage(t('Passwords do not match.'))
    if (turnstileEnabled && !captchaToken) return setMessage(t('Complete the verification checkbox.'))
    setSubmitting(true)
    try {
      const response = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password, captchaToken }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setMessage(t(data.message ?? 'Unable to reset the password.'))
        // Token is single-use — reset the widget so the user can try again.
        setCaptchaToken('')
        setCaptchaResetKey((k) => k + 1)
        return
      }
      setSuccess(t(data.message ?? 'Password reset successfully.'))
      setPassword('')
      setConfirm('')
    } catch {
      setMessage(t('Unable to reach the server. Please try again.'))
      setCaptchaToken('')
      setCaptchaResetKey((k) => k + 1)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="auth-shell">
      <div className="auth-brand-lockup">
        <img className="auth-logo-image" src="/ena-logo.png" alt="ENA Reliable News Source" />
      </div>
      <h1 className="auth-title">{t('Reset password')}</h1>
      <p className="auth-subtitle">{t('Choose a new password for your studio account.')}</p>
      <div className="auth-card">
        <div className="auth-language-row">
          <button
            type="button"
            className="language-toggle"
            aria-label={t(language === 'en' ? 'Switch to Amharic' : 'Switch to English')}
            title={t('Change language')}
            onClick={() => setLanguage(language === 'en' ? 'am' : 'en')}
          >
            <Globe size={16} />
            <span>{language === 'en' ? 'አማ' : 'EN'}</span>
          </button>
        </div>
        {!token && (
          <div className="form-message" role="alert">
            {t('The reset link is invalid or has expired.')}
          </div>
        )}
        <form onSubmit={submit} className="auth-form">
          <label>
            {t('New password')}
            <div className="password-field">
              <input
                required
                minLength={8}
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
              <button
                type="button"
                className="password-toggle"
                aria-label={t(showPassword ? 'Hide password' : 'Show password')}
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
              </button>
            </div>
          </label>
          <label>
            {t('Confirm new password')}
            <input
              required
              minLength={8}
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
            />
          </label>
          {turnstileEnabled && (
            <TurnstileWidget
              key={`reset-${captchaResetKey}`}
              siteKey={turnstileSiteKey}
              onToken={setCaptchaToken}
            />
          )}
          {message && (
            <div className="form-message" role="alert">
              {message}
            </div>
          )}
          {success && (
            <div className="form-message success-message" role="status">
              <Check size={16} /> {success}
            </div>
          )}
          <button
            className="primary-button"
            type="submit"
            disabled={submitting || !token}
          >
            {submitting ? t('Resetting...') : t('Reset password')}
          </button>
        </form>
        <a className="auth-link" href="/">
          {t('Back to login')}
        </a>
        <p className="auth-footer">© 2026 ENA. All rights reserved.</p>
      </div>
    </main>
  )
}

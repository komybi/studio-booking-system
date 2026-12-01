'use client'

import { FormEvent, useEffect, useState } from 'react'
import { Check, Eye, EyeOff, Globe, X } from 'lucide-react'
import TurnstileWidget from '@/components/turnstile-widget'
import { useLanguage } from '@/lib/i18n'
import { ETHIOPIAN_PHONE_PATTERN, normalizeEthiopianPhone } from '@/lib/phone'

export default function RegisterPage() {
  const { language, setLanguage, t } = useLanguage()
  const [form, setForm] = useState({ name: '', username: '', email: '', password: '', role: 'admin', phoneNumber: '' })
  const [showPassword, setShowPassword] = useState(false)
  const [message, setMessage] = useState('')
  const [toast, setToast] = useState('')
  const [bootstrapAvailable, setBootstrapAvailable] = useState<boolean | null>(null)
  const [bootstrapError, setBootstrapError] = useState('')
  const [captchaToken, setCaptchaToken] = useState('')
  const [captchaResetKey, setCaptchaResetKey] = useState(0)
  const [turnstileEnabled, setTurnstileEnabled] = useState(false)
  const [turnstileSiteKey, setTurnstileSiteKey] = useState('')

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 6500)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    let active = true
    // Check whether initial setup is still allowed and load captcha config in parallel.
    Promise.all([
      fetch('/api/auth?resource=bootstrap', { cache: 'no-store' })
        .then(async (response) => {
          const data = await response.json().catch(() => null)
          if (!response.ok || typeof data?.canInitialize !== 'boolean') {
            throw new Error(data?.message || 'Unable to check initial account setup.')
          }
          return data as { canInitialize: boolean }
        }),
      fetch('/api/auth/config', { cache: 'no-store' })
        .then(async (response) => response.ok ? await response.json() : {})
        .catch(() => ({})),
    ])
      .then(([bootstrap, config]) => {
        if (!active) return
        setBootstrapAvailable(bootstrap.canInitialize)
        setTurnstileEnabled(Boolean(config.turnstileEnabled))
        setTurnstileSiteKey(String(config.turnstileSiteKey ?? ''))
      })
      .catch((error: unknown) => {
        if (!active) return
        setBootstrapError(error instanceof Error ? error.message : 'Unable to check initial account setup.')
      })
    return () => { active = false }
  }, [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setMessage('')
    setToast('')
    if (turnstileEnabled && !captchaToken) return setMessage(t('Complete the verification checkbox.'))
    try {
      const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'register', ...form, captchaToken }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setMessage(data.message || `Registration failed (${response.status}).`)
        // Token is single-use — reset the widget so the user can retry.
        setCaptchaToken('')
        setCaptchaResetKey((k) => k + 1)
        return
      }
      setToast(
        data.emailSent
          ? 'Account created. Login details were sent by email.'
          : data.emailError
          ? `Account created, but email delivery failed: ${data.emailError}`
          : data.temporaryPassword
          ? `Account created. Temporary password: ${data.temporaryPassword}`
          : 'Account created successfully.',
      )
      setForm({ name: '', username: '', email: '', password: '', role: 'admin', phoneNumber: '' })
      setCaptchaToken('')
      setCaptchaResetKey((k) => k + 1)
    } catch {
      setMessage('Unable to reach the server. Please try again.')
      setCaptchaToken('')
      setCaptchaResetKey((k) => k + 1)
    }
  }

  return <main className="auth-shell"><div className="auth-brand-lockup"><img className="auth-logo-image" src="/ena-logo.png" alt="ENA Reliable News Source" /></div><div className="auth-language-row"><button type="button" className="language-toggle" aria-label={t(language === 'en' ? 'Switch to Amharic' : 'Switch to English')} title={t('Change language')} onClick={() => setLanguage(language === 'en' ? 'am' : 'en')}><Globe size={16} /><span>{language === 'en' ? 'አማ' : 'EN'}</span></button></div><h1 className="auth-title">{t("Initial System Administrator")}</h1><p className="auth-subtitle">{t("Studio Booking System")}</p><div className="auth-card">{bootstrapAvailable === true ? <form onSubmit={submit} className="auth-form"><label>{t("Full name")}<input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label><label>{t("Username")}<input required minLength={3} autoComplete="username" value={form.username} onChange={(event) => setForm({ ...form, username: event.target.value })} /></label><label>{t("Email address")}<input required type="email" autoComplete="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label><label>{t("Phone number")}<input required type="tel" inputMode="tel" pattern={ETHIOPIAN_PHONE_PATTERN} title={t("Enter a valid Ethiopian phone number with country code +251, for example +251 91 234 5678")} placeholder="+251 91 234 5678" value={form.phoneNumber} onChange={(event) => setForm({ ...form, phoneNumber: event.target.value })} onBlur={(event) => { const normalized = normalizeEthiopianPhone(event.target.value); if (normalized) setForm((current) => ({ ...current, phoneNumber: normalized })) }} /></label><label>{t("Password")}<div className="password-field"><input required minLength={8} type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /><button type="button" className="password-toggle" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword((value) => !value)}>{showPassword ? <EyeOff size={20} /> : <Eye size={20} />}</button></div></label><label>{t("Account role")}<select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}><option value="admin">{t("Super Admin")}</option></select></label>{message && <div className="form-message" role="alert">{message}</div>}{toast && <div className="action-toast" role="status" aria-live="polite"><span className="action-toast-icon"><Check size={18} /></span><p>{toast}</p><button type="button" className="action-toast-close" aria-label={t("Dismiss message")} onClick={() => setToast('')}><X size={15} /></button></div>}<button className="primary-button" type="submit">{t("Create account")}</button></form> : <p className="auth-subtitle" role={bootstrapError ? 'alert' : 'status'}>{bootstrapError || (bootstrapAvailable === false ? 'Initial setup is complete. Contact a Super Admin to create an account.' : 'Checking initial account setup…')}</p>}<a className="auth-link" href="/">{t("Back to login")}</a></div></main>
}

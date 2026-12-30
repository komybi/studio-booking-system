'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { CircleHelp } from 'lucide-react'
import { driver, type Config, type DriveStep, type Driver } from 'driver.js'
import { useLanguage } from '@/lib/i18n'
import { canCreateBookingRequest } from '@/lib/userRoles'

type ProductTourUser = {
  username: string
  role: string
  functionalities?: string[]
}

const USER_EVENT = 'studioflow-product-tour-user'
const NAVIGATE_EVENT = 'studioflow-product-tour-navigate'
const COMPLETED_PREFIX = 'studioflow-product-tour-completed'

export function publishProductTourUser(user: ProductTourUser | null) {
  window.dispatchEvent(new CustomEvent<ProductTourUser | null>(USER_EVENT, { detail: user }))
}

export function navigateProductTourToSection(section: 'Bookings') {
  window.dispatchEvent(new CustomEvent<'Bookings'>(NAVIGATE_EVENT, { detail: section }))
}

export default function ProductTour() {
  const pathname = usePathname()
  const { language, t } = useLanguage()
  const [user, setUser] = useState<ProductTourUser | null>(null)
  const driverRef = useRef<Driver | null>(null)
  const completedInSession = useRef(new Set<string>())
  const mobileMenuOpenedByTour = useRef(false)
  const launchFrameRef = useRef<number | null>(null)
  const translateRef = useRef(t)
  const startTourRef = useRef<(stepIndex?: number) => void>(() => {})
  const currentKey = user ? `${COMPLETED_PREFIX}:${user.username}:${user.role}` : ''
  translateRef.current = t

  const tourSteps = useCallback((): DriveStep[] => {
    if (!user) return []

    const navigationItem = (label: string) =>
      Array.from(document.querySelectorAll('.side-nav .nav-item'))
        .find((item) =>
          item.querySelector('span')?.textContent?.trim() === t(label) &&
          window.getComputedStyle(item).display !== 'none',
        )
    const steps: DriveStep[] = [
      {
        element: '.side-nav',
        popover: {
          title: t('Menu'),
          description: t('Use the menu to move between sections.'),
        },
      },
    ]

    const sectionSteps = [
      ['Overview', 'See a summary of studio activity and booking requests.'],
      ['Bookings', 'View reservations and check request status.'],
      ['Calendar', 'Check studio reservations and availability by date.'],
    ] as const

    for (const [label, description] of sectionSteps) {
      const element = navigationItem(label)
      if (!element) continue

      steps.push({
        element,
        popover: { title: t(label), description: t(description) },
        ...(label === 'Bookings' ? { onHighlighted: () => navigateProductTourToSection('Bookings') } : {}),
      })

      if (label === 'Bookings' && canCreateBookingRequest(user.role, user.functionalities)) {
        steps.push({
          element: '.schedule-view .booking-section-actions .primary-button',
          waitForElement: 3000,
          popover: {
            title: t('New booking'),
            description: t('Select New booking to start a booking request.'),
          },
        })
      }
    }

    steps.push(
      {
        element: '.top-actions .language-toggle',
        popover: {
          title: t('Language'),
          description: t('Switch between English and Amharic here. The tour follows your selected language.'),
        },
      },
      {
        element: '.notification-trigger',
        popover: {
          title: t('Notifications'),
          description: t('Find updates about booking activity here.'),
        },
      },
    )
    return steps
  }, [user, t])

  const markCompleted = useCallback((key: string) => {
    if (!key) return
    completedInSession.current.add(key)
    try {
      window.localStorage.setItem(key, 'true')
    } catch {
      // The in-memory value still prevents the tour from repeating this session.
    }
  }, [])

  const startTour = useCallback((stepIndex = 0) => {
    if (!user || pathname !== '/') return
    driverRef.current?.destroy()

    const mobileMenuToggle = document.querySelector<HTMLButtonElement>('.mobile-menu-toggle')
    if (
      mobileMenuToggle &&
      window.getComputedStyle(mobileMenuToggle).display !== 'none' &&
      mobileMenuToggle.getAttribute('aria-expanded') !== 'true'
    ) {
      mobileMenuOpenedByTour.current = true
      mobileMenuToggle.click()
    }

    const key = `${COMPLETED_PREFIX}:${user.username}:${user.role}`
    const config: Config = {
      steps: tourSteps(),
      showProgress: true,
      progressText: t('{{current}} of {{total}}'),
      nextBtnText: t('Next'),
      prevBtnText: t('Back'),
      doneBtnText: t('Finish'),
      showButtons: ['next', 'previous'],
      onPopoverRender: (popover, { driver: activeDriver }) => {
        if (popover.footerButtons.querySelector('[data-product-tour-skip]')) return
        const skipButton = document.createElement('button')
        skipButton.type = 'button'
        skipButton.className = 'driver-popover-btn product-tour-skip'
        skipButton.dataset.productTourSkip = 'true'
        skipButton.textContent = translateRef.current('Skip tour')
        skipButton.addEventListener('click', () => {
          markCompleted(key)
          activeDriver.destroy()
        })
        popover.footerButtons.prepend(skipButton)
      },
      onDestroyStarted: (_element, _step, { driver: activeDriver }) => {
        markCompleted(key)
        activeDriver.destroy()
      },
      onDestroyed: () => {
        if (!mobileMenuOpenedByTour.current) return
        const toggle = document.querySelector<HTMLButtonElement>('.mobile-menu-toggle')
        if (toggle?.getAttribute('aria-expanded') === 'true') toggle.click()
        mobileMenuOpenedByTour.current = false
      },
    }
    if (launchFrameRef.current !== null) window.cancelAnimationFrame(launchFrameRef.current)
    launchFrameRef.current = window.requestAnimationFrame(() => {
      launchFrameRef.current = null
      if (window.location.pathname !== '/') return
      const activeDriver = driver(config)
      driverRef.current = activeDriver
      activeDriver.drive(stepIndex)
    })
  }, [markCompleted, pathname, t, tourSteps, user])
  startTourRef.current = startTour

  useEffect(() => {
    const updateUser = (event: Event) => {
      setUser((event as CustomEvent<ProductTourUser | null>).detail)
    }
    window.addEventListener(USER_EVENT, updateUser)
    return () => window.removeEventListener(USER_EVENT, updateUser)
  }, [])

  useEffect(() => {
    if (!user || pathname !== '/') {
      if (launchFrameRef.current !== null) window.cancelAnimationFrame(launchFrameRef.current)
      launchFrameRef.current = null
      driverRef.current?.destroy()
      driverRef.current = null
      return
    }

    let completed = completedInSession.current.has(currentKey)
    try {
      completed = completed || window.localStorage.getItem(currentKey) === 'true'
    } catch {
      // Continue with the in-memory completion state.
    }
    if (completed) return

    const timer = window.setTimeout(() => startTourRef.current(), 500)
    return () => window.clearTimeout(timer)
  }, [currentKey, pathname, user])

  useEffect(() => {
    const activeDriver = driverRef.current
    if (!activeDriver?.isActive() || !user) return

    const activeIndex = activeDriver.getActiveIndex() ?? 0
    activeDriver.setConfig({
      ...activeDriver.getConfig(),
      progressText: t('{{current}} of {{total}}'),
      nextBtnText: t('Next'),
      prevBtnText: t('Back'),
      doneBtnText: t('Finish'),
    })
    activeDriver.setSteps(tourSteps())
    activeDriver.drive(activeIndex)
  }, [language, t, tourSteps, user])

  useEffect(() => () => {
    if (launchFrameRef.current !== null) window.cancelAnimationFrame(launchFrameRef.current)
    driverRef.current?.destroy()
  }, [])

  if (!user || pathname !== '/') return null

  return (
    <button
      type="button"
      className="product-tour-trigger"
      onClick={() => startTour()}
      aria-label={t('Take a tour')}
      title={t('Take a tour')}
    >
      <CircleHelp size={17} aria-hidden="true" />
      <span>{t('Take a tour')}</span>
    </button>
  )
}

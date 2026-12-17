'use client'

import { FormEvent, useEffect, useRef, useState } from 'react'
import { AlertTriangle, Bell, CalendarDays, Check, ChevronLeft, ChevronRight, Clock3, Download, Eye, EyeOff, FileBarChart, Globe, KeyRound, Languages, LayoutDashboard, LogOut, Mail, Menu, Moon, Pencil, PhoneCall, Plus, RefreshCw, ScrollText, ShieldCheck, Sun, Trash2, UserPlus, Users, Video, X } from 'lucide-react'
import EthiopianDatePicker from '@/components/ethiopian-date-picker'
import TurnstileWidget from '@/components/turnstile-widget'
import { studioCNewsReservations, studioNames } from '@/lib/bookingAvailability'
import { defaultDepartments, normalizeDepartmentName } from '@/lib/departments'
import { APP_TIME_ZONE, getTodayIso } from '@/lib/ethiopicCalendar'
import { defaultLanguages, normalizeLanguageName } from '@/lib/languages'
import { normalizeProductionType, productionTypes } from '@/lib/productionTypes'
import { dateLocale, useLanguage } from '@/lib/i18n'
import { ETHIOPIAN_PHONE_PATTERN, normalizeEthiopianPhone } from '@/lib/phone'
import { allBookingColumns, appRoleLabel, appRoles, type AccessPermission, type AppRole, type BookingColumn, bookingColumns, canAccessSection, canCreateBookingRequest, canViewAllBookings, dashboardPermissions, defaultBookingColumnsForRole, functionalityPermissions, type FunctionalityPermission, hasManagementAccess, isStudioAdmin, isSuperAdmin, managementPermissions, type ManagementPermission, permissionsWithManagementOverview, type RoleDefinition } from '@/lib/userRoles'

type User = { username: string; email?: string; name: string; role: AppRole; roleLabel?: string; department?: string; phoneNumber?: string; permissions?: AccessPermission[]; functionalities?: FunctionalityPermission[]; bookingColumns?: BookingColumn[]; managementPermissions?: ManagementPermission[] }
type RegisteredUser = { username: string; email: string; name: string; role: string; roleLabel?: string; department?: string; phoneNumber?: string; status: string }
type Booking = { id: string; title: string; department: string; language?: string; date: string; startTime: string; endTime: string; priority: string; urgencyReason?: string; status: string; requestedBy: string; requesterName?: string; requesterEmail?: string; requesterRole?: string; requesterRoleLabel?: string; createdAt?: string | Date; reviewedBy?: string; reviewedByName?: string; reviewedAt?: string | Date; studio?: string; responsiblePerson?: string; responsibleEmail?: string; phoneNumber?: string; guest?: string; guestKnown?: boolean; guestCount?: number; presenterName?: string; presenterPhone?: string; broadcastType?: string; equipment?: string; notes?: string }
type Maintenance = { id: string; title: string; date: string; startTime: string; endTime: string; studio: string; notes?: string }
type GuestRow = { id: string; title: string; department: string; date: string; startTime: string; endTime: string; studio: string; status: string; guest: string; guestCount?: number; presenterName: string; presenterPhone: string; responsiblePerson: string; phoneNumber: string; requesterName: string; requesterRoleLabel: string }
type Notification = { id: string; title: string; message: string; bookingId: string; href: string; read?: boolean; createdAt: string }
type SystemLog = { id: string; actor?: string; action: string; bookingId?: string; at?: string | Date; changedFields?: string[]; priority?: string; details?: Record<string, unknown> }
type ReportPeriod = 'daily' | 'weekly' | 'monthly'
type ReportData = { period: ReportPeriod; start: string; end: string; total: number; counts: { approved: number; pending: number; rejected: number }; bookings: Booking[] }

const SESSION_TIMEOUT_MS = 30 * 60 * 1000
const SESSION_WARNING_MS = 60 * 1000

function timeInMinutes(time: string) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time)
  return match ? Number(match[1]) * 60 + Number(match[2]) : null
}

function timeFromMinutes(minutes: number) {
  if (minutes === 24 * 60) return '24:00'
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

type BookingLocalPeriod = 'morning' | 'day' | 'evening' | 'night'

const bookingLocalPeriodRanges: { period: BookingLocalPeriod; start: number; end: number }[] = [
  { period: 'morning', start: 0, end: 6 * 60 },
  { period: 'day', start: 6 * 60, end: 12 * 60 },
  { period: 'evening', start: 12 * 60, end: 18 * 60 },
  { period: 'night', start: 18 * 60, end: 24 * 60 },
]

function bookingLocalPeriods(startTime: string, endTime: string): BookingLocalPeriod[] {
  const start = timeInMinutes(startTime)
  const end = timeInMinutes(endTime)
  if (start === null || end === null || end === start) return []
  const intervals = end > start
    ? [{ start, end }]
    : [{ start, end: 24 * 60 }, { start: 0, end }]
  return bookingLocalPeriodRanges
    .filter((period) => intervals.some((interval) => interval.start < period.end && interval.end > period.start))
    .map(({ period }) => period)
}

function BookingLocalPeriodBadges({ periods }: { periods: BookingLocalPeriod[] }) {
  const { t } = useLanguage()
  if (!periods.length) return null

  const labels: Record<BookingLocalPeriod, string> = {
    morning: 'Morning',
    day: 'Day',
    evening: 'Evening',
    night: 'Night',
  }

  return <span className="booking-daynight" role="group" aria-label={t('Local period')}>
    {periods.map((period) => {
      const isDaylight = period === 'morning' || period === 'day'
      const PeriodIcon = isDaylight ? Sun : Moon
      return <span key={period} className={`booking-daynight-badge ${isDaylight ? 'day' : 'night'} active`}><PeriodIcon size={13} /> {t(labels[period])}</span>
    })}
  </span>
}

function getFreePeriods(bookings: Booking[], date: string, studio: string) {
  const reservations = bookings
    .filter((booking) => booking.date === date && booking.studio === studio && (booking.status === 'Pending' || booking.status === 'Approved' || booking.status === 'Maintenance'))
    .map((booking) => ({ start: timeInMinutes(booking.startTime), end: timeInMinutes(booking.endTime) }))
    .filter((booking): booking is { start: number; end: number } => booking.start !== null && booking.end !== null && booking.end > booking.start)
    .sort((left, right) => left.start - right.start)

  const freePeriods: { start: number; end: number }[] = []
  let cursor = 0
  for (const reservation of reservations) {
    if (reservation.start > cursor) freePeriods.push({ start: cursor, end: reservation.start })
    cursor = Math.max(cursor, reservation.end)
  }
  if (cursor < 24 * 60) freePeriods.push({ start: cursor, end: 24 * 60 })
  return freePeriods
}

function conflictSuggestions(data: { nextAvailableTime?: { startTime: string; endTime: string }; availableStudios?: string[] }) {
  return [
    data.nextAvailableTime && `Next available: ${data.nextAvailableTime.startTime}–${data.nextAvailableTime.endTime}`,
    data.availableStudios?.length && `Available studios: ${data.availableStudios.join(', ')}`,
  ].filter(Boolean).join('. ')
}

function sanitizeGuestCount(value: string) {
  const digits = value.replace(/[^0-9]/g, '').slice(0, 6)
  return digits.replace(/^0+(?=\d)/, '')
}

function dateOnlyInstant(iso: string) {
  return new Date(`${iso}T12:00:00Z`)
}

function getLocalDateKey(value?: string | Date) {
  if (!value) return ''
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: APP_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date)
  const year = parts.find((part) => part.type === 'year')?.value
  const month = parts.find((part) => part.type === 'month')?.value
  const day = parts.find((part) => part.type === 'day')?.value
  return year && month && day ? `${year}-${month}-${day}` : ''
}

function getRelativeDateKey(offsetDays: number) {
  const date = dateOnlyInstant(getTodayIso())
  date.setUTCDate(date.getUTCDate() + offsetDays)
  return date.toISOString().slice(0, 10)
}

function getStudioColorClass(studio: string) {
  const index = studioNames.indexOf(studio)
  return `studio-color-${index < 0 ? 'other' : index}`
}

function getBookingRequestTimestamp(booking: Booking) {
  const createdAt = booking.createdAt instanceof Date ? booking.createdAt : new Date(booking.createdAt ?? `${booking.date}T00:00:00`)
  const timestamp = createdAt.getTime()
  return Number.isNaN(timestamp) ? Number.MAX_SAFE_INTEGER : timestamp
}

function formatCreatedAt(value?: string | Date) {
  if (!value) return 'Not recorded'
  const date = value instanceof Date ? value : new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Not recorded'
    : new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: APP_TIME_ZONE }).format(date)
}

export default function Page() {
  const { language, setLanguage, t } = useLanguage()
  const [user, setUser] = useState<User | null>(null)
  const [authChecking, setAuthChecking] = useState(true)
  const [authSubmitting, setAuthSubmitting] = useState(false)
  const [auth, setAuth] = useState({ username: '', password: '' })
  const [authConfig, setAuthConfig] = useState({ googleEnabled: false, turnstileEnabled: false, turnstileSiteKey: '' })
  const [captchaToken, setCaptchaToken] = useState('')
  const [captchaResetKey, setCaptchaResetKey] = useState(0)
  const [showForgot, setShowForgot] = useState(false)
  const [forgotEmail, setForgotEmail] = useState('')
  const [forgotCaptchaToken, setForgotCaptchaToken] = useState('')
  const [forgotCaptchaResetKey, setForgotCaptchaResetKey] = useState(0)
  const [newUserRole, setNewUserRole] = useState('viewer')
  const [newUserDepartment, setNewUserDepartment] = useState('')
  const [roles, setRoles] = useState<RoleDefinition[]>(() => appRoles.map((role) => ({ key: role.value, name: role.label, permissions: [...role.permissions] as AccessPermission[], functionalities: [...role.functionalities] as FunctionalityPermission[], bookingColumns: [...role.bookingColumns] as BookingColumn[], managementPermissions: [...role.managementPermissions] as ManagementPermission[], builtIn: true })))
  const [newRoleName, setNewRoleName] = useState('')
  const [newRolePermissions, setNewRolePermissions] = useState<AccessPermission[]>([])
  const [newRoleManagementPermissions, setNewRoleManagementPermissions] = useState<ManagementPermission[]>([])
  const [newRoleFunctionalities, setNewRoleFunctionalities] = useState<FunctionalityPermission[]>([])
  const [newRoleBookingColumns, setNewRoleBookingColumns] = useState<BookingColumn[]>([...allBookingColumns])
  const [editingRole, setEditingRole] = useState<RoleDefinition | null>(null)
  const [bookings, setBookings] = useState<Booking[]>([])
  const [guests, setGuests] = useState<GuestRow[]>([])
  const [maintenance, setMaintenance] = useState<Maintenance[]>([])
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [bookingRefreshError, setBookingRefreshError] = useState('')
  const [systemLogs, setSystemLogs] = useState<SystemLog[]>([])
  const [priorityFilter, setPriorityFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')
  const [dateFilter, setDateFilter] = useState('All')
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null)
  const [registeredUsers, setRegisteredUsers] = useState<RegisteredUser[]>([])
  const [departments, setDepartments] = useState<string[]>([...defaultDepartments])
  const [newDepartment, setNewDepartment] = useState('')
  const [languages, setLanguages] = useState<string[]>([...defaultLanguages])
  const [newLanguage, setNewLanguage] = useState('')
  const [editingUser, setEditingUser] = useState<RegisteredUser | null>(null)
  const [viewingUser, setViewingUser] = useState<RegisteredUser | null>(null)
  const [resetTarget, setResetTarget] = useState<RegisteredUser | null>(null)
  const [resetPassword, setResetPassword] = useState('')
  const [editingBooking, setEditingBooking] = useState<Booking | null>(null)
  const [rescheduleReason, setRescheduleReason] = useState('')
  const [showNew, setShowNew] = useState(false)
  const [bookingFormStep, setBookingFormStep] = useState(1)
  const bookingFormRef = useRef<HTMLFormElement>(null)
  const explicitBookingSubmitRef = useRef(false)
  const [showUsers, setShowUsers] = useState(false)
  const [showNotifications, setShowNotifications] = useState(false)
  const [highlightedBookingId, setHighlightedBookingId] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [telegram, setTelegram] = useState({ configured: false, linked: false })
  const [passwordForm, setPasswordForm] = useState({ password: '', confirm: '' })
  const [form, setForm] = useState({ title: '', department: 'English', language: 'English', date: '', startTime: '', endTime: '', priority: 'Standard', urgencyReason: '', studio: 'Studio C', responsiblePerson: '', responsibleEmail: '', phoneNumber: '', guest: '', guestKnown: false, guestCount: '', presenterName: '', presenterPhone: '', broadcastType: 'Program and News', equipment: '', notes: '' })
  const [message, setMessage] = useState('')
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null)
  const [active, setActive] = useState('Overview')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [displayedMonth, setDisplayedMonth] = useState(() => {
    const [year, month] = getTodayIso().split('-').map(Number)
    return new Date(year, month - 1, 1)
  })
  const [reportMonth, setReportMonth] = useState(() => getTodayIso().slice(0, 7))
  const [reportPeriod, setReportPeriod] = useState<ReportPeriod>('monthly')
  const [reportDate, setReportDate] = useState(() => getTodayIso())
  const [reportData, setReportData] = useState<ReportData | null>(null)
  const [reportLoading, setReportLoading] = useState(false)
  const [reportError, setReportError] = useState('')
  const [sessionCountdown, setSessionCountdown] = useState<number | null>(null)
  const lastActivityRef = useRef(Date.now())
  const logoutRef = useRef<() => Promise<void>>(async () => {})
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string | null>(null)
  const isSuperAdminUser = isSuperAdmin(user?.role)
  const isManagementAdminUser = hasManagementAccess(user?.role, user?.managementPermissions)
  const selectableRoles = roles.filter((role) => isSuperAdminUser || role.key !== 'admin')
  const editingProtectedRole = editingRole?.key === 'admin' || editingRole?.key === 'operations_admin'
  const isStudioAdminUser = user?.role === 'studio_admin'
  const canCreateBookings = Boolean(user) && canCreateBookingRequest(user?.role, user?.functionalities)
  const visibleBookingColumns = user?.bookingColumns ?? [...allBookingColumns]
  const canViewOverviewSection = canAccessSection(user?.role, user?.permissions, 'overview') && user?.role !== 'admin' && user?.role !== 'viewer'
  const canViewBookings = canAccessSection(user?.role, user?.permissions, 'bookings')
  const canViewGuests = canAccessSection(user?.role, user?.permissions, 'guests')
  const canViewCalendarSection = canAccessSection(user?.role, user?.permissions, 'calendar')
  const canViewReportsSection = canAccessSection(user?.role, user?.permissions, 'reports')
  const workspaceNav: Array<[string, React.ElementType]> = [
    ...(canViewOverviewSection ? [['Overview', LayoutDashboard] as [string, React.ElementType]] : []),
    ...(canViewBookings ? [['Bookings', Video] as [string, React.ElementType]] : []),
    ...(canViewGuests ? [['Guest List', UserPlus] as [string, React.ElementType]] : []),
    ...(canViewCalendarSection ? [['Calendar', CalendarDays] as [string, React.ElementType]] : []),
    ...(canViewReportsSection ? [['Reports', FileBarChart] as [string, React.ElementType]] : []),
  ]

  function showSuccess(text: string) {
    setMessage('')
    setToast({ id: Date.now(), text })
  }

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 6500)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    fetch('/api/auth/config', { cache: 'no-store' })
      .then(async (response) => response.ok ? await response.json() : {})
      .then((data) => setAuthConfig({
        googleEnabled: Boolean(data.googleEnabled),
        turnstileEnabled: Boolean(data.turnstileEnabled),
        turnstileSiteKey: String(data.turnstileSiteKey ?? ''),
      }))
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    const authError = new URLSearchParams(window.location.search).get('authError')
    if (authError) {
      setMessage(authError)
      window.history.replaceState({}, '', '/')
    }
  }, [])

  useEffect(() => {
    let active = true
    fetch('/api/auth?resource=me', { cache: 'no-store' })
      .then(async (response) => response.ok ? (await response.json()).user : null)
      .then((restored) => { if (active && restored) setUser(restored) })
      .catch(() => undefined)
      .finally(() => { if (active) setAuthChecking(false) })
    return () => { active = false }
  }, [])

  async function refreshRegisteredUsers() {
    try {
      const response = await fetch('/api/auth?resource=users', { cache: 'no-store' })
      const data = await response.json().catch(() => null)
      if (response.ok && data?.users) setRegisteredUsers(data.users)
    } catch {
      // Keep the existing list if the refresh fails.
    }
  }

  async function refreshRoles() {
    try {
      const response = await fetch('/api/roles', { cache: 'no-store' })
      const data = await response.json().catch(() => null)
      if (response.ok && Array.isArray(data?.roles)) setRoles(data.roles)
    } catch {
      // Keep the existing list if the refresh fails.
    }
  }

  async function refreshCurrentUser() {
    try {
      const response = await fetch('/api/auth?resource=me', { cache: 'no-store' })
      const data = await response.json().catch(() => null)
      if (response.ok && data?.user) setUser(data.user)
    } catch {
      // Keep the existing session if the refresh fails.
    }
  }

  async function refreshGuests() {
    try {
      const response = await fetch(`/api/guests?t=${Date.now()}`, { cache: 'no-store' })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.message || 'Unable to load the guest list.')
      if (Array.isArray(data.guests)) setGuests(data.guests)
    } catch (error: unknown) {
      setMessage(error instanceof Error ? error.message : 'Unable to load the guest list.')
    }
  }

  useEffect(() => {
    if (!user || !canViewGuests || active !== 'Guest List') return
    let activeRequest = true
    const load = async () => {
      try {
        const response = await fetch(`/api/guests?t=${Date.now()}`, { cache: 'no-store' })
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.message || 'Unable to load the guest list.')
        if (activeRequest && Array.isArray(data.guests)) setGuests(data.guests)
      } catch (error: unknown) {
        if (activeRequest) setMessage(error instanceof Error ? error.message : 'Unable to load the guest list.')
      }
    }
    void load()
    window.addEventListener('focus', load)
    return () => { activeRequest = false; window.removeEventListener('focus', load) }
  }, [user, canViewGuests, active])

  useEffect(() => {
    if (!mobileMenuOpen) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [mobileMenuOpen])

  useEffect(() => {
    window.scrollTo({ top: 0 })
  }, [active])

  useEffect(() => {
    if (!user) return
    const refreshTelegram = () => fetch('/api/telegram', { cache: 'no-store' }).then((response) => response.ok ? response.json() : null).then((data) => { if (data) setTelegram({ configured: Boolean(data.configured), linked: Boolean(data.linked) }) }).catch(() => undefined)
    refreshTelegram()
    window.addEventListener('focus', refreshTelegram)
    return () => window.removeEventListener('focus', refreshTelegram)
  }, [user])

  useEffect(() => {
    const bookingId = new URLSearchParams(window.location.search).get('booking')
    if (bookingId) {
      setHighlightedBookingId(bookingId)
      setActive('Bookings')
    }
  }, [])

  useEffect(() => {
    if (!highlightedBookingId || active !== 'Bookings') return
    document.getElementById(`booking-${highlightedBookingId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [active, bookings, highlightedBookingId])

  useEffect(() => {
    if (showNew) setMessage('')
  }, [showNew])

  useEffect(() => {
    document.body.classList.toggle('standard-user-view', !isManagementAdminUser && user?.role !== 'studio_admin')
    return () => document.body.classList.remove('standard-user-view')
  }, [user, isManagementAdminUser])

  useEffect(() => {
    if (!user) return
    if (isManagementAdminUser && workspaceNav.length === 0) {
      setActive('User Management')
      return
    }
    setActive(user.role === 'admin' || user.role === 'viewer' || !canViewOverviewSection ? 'Bookings' : 'Overview')
  }, [user, isManagementAdminUser, workspaceNav.length, canViewOverviewSection])

  useEffect(() => {
    if (!isManagementAdminUser || active !== 'System Log') return
    let activeRequest = true
    fetch('/api/system-log', { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.message || 'Unable to load system logs.')
        if (activeRequest) setSystemLogs(data.logs ?? [])
      })
      .catch((error: unknown) => {
        if (activeRequest) setMessage(error instanceof Error ? error.message : 'Unable to load system logs.')
      })
    return () => { activeRequest = false }
  }, [user, isManagementAdminUser, active])

  useEffect(() => {
    if (!user) return
    let active = true
    let refreshInProgress = false
    const refreshBookings = async () => {
      if (refreshInProgress) return
      refreshInProgress = true
      let refreshError = ''
      let sessionExpired = false
      try {
        const response = await fetch('/api/bookings', { cache: 'no-store' })
        if (response.status === 401) {
          sessionExpired = true
        } else {
          const data = await response.json().catch(() => null)
          if (!response.ok) throw new Error(data?.message || `Unable to load bookings (${response.status}).`)
          if (!data || !Array.isArray(data.bookings)) throw new Error('The bookings response was invalid.')
          if (active) {
            setBookings(data.bookings)
            setMaintenance(data.maintenance ?? [])
          }
        }
      } catch {
        refreshError = 'Unable to refresh bookings. Check your connection; trying again automatically.'
      }
      if (!sessionExpired) {
        try {
          const response = await fetch('/api/notifications', { cache: 'no-store' })
          if (response.status === 401) {
            sessionExpired = true
          } else {
            const data = await response.json().catch(() => null)
            if (!response.ok) throw new Error(data?.message || `Unable to load notifications (${response.status}).`)
            if (!data || !Array.isArray(data.notifications)) throw new Error('The notifications response was invalid.')
            if (active) setNotifications(data.notifications)
          }
        } catch {
          refreshError = refreshError
            ? 'Unable to refresh bookings and notifications. Check your connection; trying again automatically.'
            : 'Unable to refresh notifications. Check your connection; trying again automatically.'
        }
      }
      if (active) {
        if (sessionExpired) setUser(null)
        setBookingRefreshError(refreshError)
      }
      refreshInProgress = false
    }
    void refreshBookings()
    const interval = window.setInterval(refreshBookings, 5000)
    return () => { active = false; window.clearInterval(interval) }
  }, [user])
  useEffect(() => { if (isManagementAdminUser) void refreshRegisteredUsers() }, [isManagementAdminUser, user])
  useEffect(() => { if (isManagementAdminUser) void refreshRoles() }, [isManagementAdminUser])
  useEffect(() => {
    if (!user || !canViewReportsSection || active !== 'Reports') return
    let activeRequest = true
    const controller = new AbortController()
    const params = new URLSearchParams({ period: reportPeriod, date: reportDate, month: reportMonth })
    setReportLoading(true)
    setReportError('')
    fetch(`/api/reports?${params.toString()}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const data = await response.json().catch(() => null)
        if (response.status === 401) {
          if (activeRequest) setUser(null)
          return
        }
        if (!response.ok || !data || !Array.isArray(data.bookings)) throw new Error(data?.message || 'Unable to load the report.')
        if (activeRequest) setReportData(data as ReportData)
      })
      .catch((error: unknown) => {
        if (activeRequest && error instanceof Error && error.name !== 'AbortError') {
          setReportData(null)
          setReportError(t('Unable to load the report. Please try again.'))
        }
      })
      .finally(() => { if (activeRequest) setReportLoading(false) })
    return () => { activeRequest = false; controller.abort() }
  }, [user, canViewReportsSection, active, reportPeriod, reportDate, reportMonth, t])
  useEffect(() => {
    if (!user) return
    let active = true
    fetch('/api/departments', { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.message || 'Unable to load departments.')
        if (active && Array.isArray(data.departments)) setDepartments(data.departments)
      })
      .catch((error: unknown) => {
        if (active) setMessage(error instanceof Error ? error.message : 'Unable to load departments.')
      })
    return () => { active = false }
  }, [user])
  useEffect(() => {
    if (!user) return
    let active = true
    fetch('/api/languages', { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data.message || 'Unable to load languages.')
        if (active && Array.isArray(data.languages)) setLanguages(data.languages)
      })
      .catch((error: unknown) => {
        if (active) setMessage(error instanceof Error ? error.message : 'Unable to load languages.')
      })
    return () => { active = false }
  }, [user])
  async function updateRegisteredUser(userToUpdate: RegisteredUser) { const response = await fetch('/api/auth', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(userToUpdate) }); const data = await response.json().catch(() => ({})); if (!response.ok) return setMessage(data.message || 'Unable to update user.'); setRegisteredUsers((current) => current.map((item) => item.username === userToUpdate.username ? { ...userToUpdate, roleLabel: appRoleLabel(userToUpdate.role, roles) } : item)); setEditingUser(null); showSuccess('User updated successfully.'); }
  async function deleteRegisteredUser(username: string) { if (!window.confirm('Delete this user?')) return; const response = await fetch('/api/auth', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username }) }); const data = await response.json().catch(() => ({})); if (!response.ok) return setMessage(data.message || 'Unable to delete user.'); setRegisteredUsers((current) => current.filter((item) => item.username !== username)); showSuccess('User deleted successfully.'); }
  async function resetUserPassword(event: FormEvent) {
    event.preventDefault()
    if (!resetTarget) return
    setMessage('')
    try {
      const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'admin-reset-password', username: resetTarget.username, password: resetPassword }) })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) return setMessage(data.message || 'Unable to reset password.')
      const name = resetTarget.name
      setResetTarget(null)
      setResetPassword('')
      showSuccess(data.emailSent ? `Password reset for ${name}. Login details were sent by email.` : `Password reset for ${name}. Temporary password: ${data.temporaryPassword ?? resetPassword}`)
    } catch {
      setMessage('Unable to reach the server. Please try again.')
    }
  }
  async function addDepartment(event: FormEvent) {
    event.preventDefault()
    const name = normalizeDepartmentName(newDepartment)
    if (!name) return setMessage('Enter a department name.')
    setMessage('')
    try {
      const response = await fetch('/api/departments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) return setMessage(data.message || 'Unable to add department.')
      setDepartments((items) => [...new Set([...items, data.department])].sort((left, right) => left.localeCompare(right)))
      setNewDepartment('')
      showSuccess(`${data.department} department added.`)
    } catch {
      setMessage('Unable to reach the server. Please try again.')
    }
  }
  async function deleteDepartment(name: string) {
    if (!window.confirm(`Delete the ${name} department?`)) return
    setMessage('')
    try {
      const response = await fetch('/api/departments', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) return setMessage(data.message || 'Unable to delete department.')
      setDepartments((items) => items.filter((item) => normalizeDepartmentName(item).toLocaleLowerCase('en-US') !== normalizeDepartmentName(name).toLocaleLowerCase('en-US')))
      showSuccess(`${data.department ?? name} department deleted.`)
    } catch {
      setMessage('Unable to reach the server. Please try again.')
    }
  }
  async function addLanguage(event: FormEvent) {
    event.preventDefault()
    const name = normalizeLanguageName(newLanguage)
    if (!name) return setMessage('Enter a language name.')
    setMessage('')
    try {
      const response = await fetch('/api/languages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) return setMessage(data.message || 'Unable to add language.')
      setLanguages((items) => [...new Set([...items, data.language])].sort((left, right) => left.localeCompare(right)))
      setNewLanguage('')
      showSuccess(`${data.language} language added.`)
    } catch {
      setMessage('Unable to reach the server. Please try again.')
    }
  }
  async function deleteLanguage(name: string) {
    if (!window.confirm(`Delete the ${name} language?`)) return
    setMessage('')
    try {
      const response = await fetch('/api/languages', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) return setMessage(data.message || 'Unable to delete language.')
      setLanguages((items) => items.filter((item) => normalizeLanguageName(item).toLocaleLowerCase('en-US') !== normalizeLanguageName(name).toLocaleLowerCase('en-US')))
      showSuccess(`${data.language ?? name} language deleted.`)
    } catch {
      setMessage('Unable to reach the server. Please try again.')
    }
  }
  async function addRole(event: FormEvent) {
    event.preventDefault()
    const name = newRoleName.trim()
    if (!name) return setMessage('Enter a role name.')
    setMessage('')
    try {
      const response = await fetch('/api/roles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, permissions: permissionsWithManagementOverview(newRolePermissions, newRoleManagementPermissions), managementPermissions: newRoleManagementPermissions, functionalities: newRoleFunctionalities, bookingColumns: newRoleBookingColumns }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) return setMessage(data.message || 'Unable to add role.')
      setRoles((items) => [...items, data.role])
      setNewRoleName('')
      setNewRolePermissions([])
      setNewRoleManagementPermissions([])
      setNewRoleFunctionalities([])
      setNewRoleBookingColumns([...allBookingColumns])
      showSuccess(`${data.role.name} role added.`)
    } catch {
      setMessage('Unable to reach the server. Please try again.')
    }
  }
  async function updateRole(event: FormEvent) {
    event.preventDefault()
    if (!editingRole) return
    setMessage('')
    try {
      const response = await fetch('/api/roles', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: editingRole.key, permissions: permissionsWithManagementOverview(editingRole.permissions, editingRole.managementPermissions), managementPermissions: editingRole.managementPermissions, functionalities: editingRole.functionalities, bookingColumns: editingRole.bookingColumns }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) return setMessage(data.message || 'Unable to update role.')
      setRoles((items) => items.map((item) => item.key === data.role.key ? data.role : item))
      if (editingRole.key === user?.role) void refreshCurrentUser()
      setEditingRole(null)
      showSuccess(`${data.role.name} access updated.`)
    } catch {
      setMessage('Unable to reach the server. Please try again.')
    }
  }
  async function deleteRole(role: RoleDefinition) {
    if (!window.confirm(`Delete the ${role.name} role?`)) return
    setMessage('')
    try {
      const response = await fetch('/api/roles', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: role.key }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) return setMessage(data.message || 'Unable to delete role.')
      setRoles((items) => items.filter((item) => item.key !== role.key))
      showSuccess(`${role.name} role deleted.`)
    } catch {
      setMessage('Unable to reach the server. Please try again.')
    }
  }
  async function submitAuth(event: FormEvent) {
    event.preventDefault()
    setMessage('')
    setAuthSubmitting(true)
    try {
      const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'login', ...auth, captchaToken }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setMessage(data.message || 'Login failed (' + response.status + ').')
        // Reset the widget — Turnstile tokens are single-use.
        setCaptchaToken('')
        setCaptchaResetKey((k) => k + 1)
        return
      }
      setUser(data.user)
    } catch {
      setMessage('Unable to reach the server. Please try again.')
      setCaptchaToken('')
      setCaptchaResetKey((k) => k + 1)
    } finally {
      setAuthSubmitting(false)
    }
  }
  async function submitForgotPassword(event: FormEvent) {
    event.preventDefault()
    setMessage('')
    if (authConfig.turnstileEnabled && !forgotCaptchaToken) return setMessage('Complete the verification checkbox.')
    try {
      const response = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: forgotEmail, captchaToken: forgotCaptchaToken }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setMessage(t(data.message || 'Unable to send the reset email.'))
        // Reset the widget — token is consumed even on failure.
        setForgotCaptchaToken('')
        setForgotCaptchaResetKey((k) => k + 1)
        return
      }
      setShowForgot(false)
      setForgotEmail('')
      setForgotCaptchaToken('')
      showSuccess(t(data.message || 'If an account exists for that email, a reset link has been sent.'))
    } catch {
      setMessage('Unable to reach the server. Please try again.')
      setForgotCaptchaToken('')
      setForgotCaptchaResetKey((k) => k + 1)
    }
  }
  async function changePassword(event: FormEvent) { event.preventDefault(); setMessage(''); if (passwordForm.password.length < 8) return setMessage('Password must be 8+ characters.'); if (passwordForm.password !== passwordForm.confirm) return setMessage('Passwords do not match.'); try { const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'change-password', password: passwordForm.password }) }); const data = await response.json(); if (!response.ok) return setMessage(data.message || 'Unable to change password.'); setPasswordForm({ password: '', confirm: '' }); setShowPassword(false); showSuccess('Password changed successfully.'); } catch { setMessage('Unable to reach the server. Please try again.'); } }
  async function submitBooking(event: FormEvent) { event.preventDefault(); setMessage(''); try { const response = await fetch('/api/bookings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) }); const data = await response.json().catch(() => ({})); if (!response.ok) return setMessage([data.message || 'Unable to send request.', conflictSuggestions(data)].filter(Boolean).join(' ')); setBookings((items) => [data.booking, ...items]); setMessage(''); showSuccess(form.priority === 'Urgent' ? 'Urgent booking request sent. Studio Admins have been notified for priority review.' : 'Booking request sent and is now pending approval.'); setShowNew(false); setForm({ title: '', department: 'English', language: 'English', date: '', startTime: '', endTime: '', priority: 'Standard', urgencyReason: '', studio: 'Studio C', responsiblePerson: '', responsibleEmail: '', phoneNumber: '', guest: '', guestKnown: false, guestCount: '', presenterName: '', presenterPhone: '', broadcastType: 'Program and News', equipment: '', notes: '' }) } catch { setMessage('Unable to reach the server. Please try again.') } }
  async function review(id: string, status: 'Approved' | 'Rejected') {
    const reviewer = user
    if (!reviewer) return
    const response = await fetch('/api/bookings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, status }) })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) {
      setMessage([data.message || 'Unable to review booking.', conflictSuggestions(data)].filter(Boolean).join(' '))
      return
    }
    const reviewedAt = new Date().toISOString()
    setBookings((items) => items.map((item) => item.id === id ? { ...item, status, reviewedBy: reviewer.username, reviewedByName: reviewer.name, reviewedAt } : item))
    setSelectedBooking((booking) => booking?.id === id ? { ...booking, status, reviewedBy: reviewer.username, reviewedByName: reviewer.name, reviewedAt } : booking)
    setMessage('')
    showSuccess(`Booking ${status.toLowerCase()}. The requester was notified.`)
  }
  function startNewBooking() {
    if (!user) return
    setMessage('')
    setBookingFormStep(1)
    setForm({
      title: '',
      department: 'English',
      language: 'English',
      date: '',
      startTime: '',
      endTime: '',
      priority: 'Standard',
      urgencyReason: '',
      studio: 'Studio C',
      responsiblePerson: user.name,
      responsibleEmail: user.email ?? '',
      phoneNumber: user.phoneNumber ?? '',
      guest: '',
      guestKnown: false,
      guestCount: '',
      presenterName: '',
      presenterPhone: '',
      broadcastType: 'Program and News',
      equipment: '',
      notes: '',
    })
    setEditingBooking(null)
    setShowNew(true)
  }

  function editBooking(booking: Booking) {
    setBookingFormStep(isStudioAdminUser ? 3 : 1)
    setRescheduleReason('')
    setForm({
      title: booking.title,
      department: booking.department,
      language: booking.language ?? 'English',
      date: booking.date,
      startTime: booking.startTime,
      endTime: booking.endTime,
      priority: booking.priority,
      urgencyReason: booking.urgencyReason ?? '',
      studio: booking.studio ?? 'Studio C',
      responsiblePerson: booking.responsiblePerson ?? '',
      responsibleEmail: booking.responsibleEmail ?? '',
      phoneNumber: booking.phoneNumber ?? '',
      guest: booking.guest ?? '',
      guestKnown: booking.guestKnown ?? Boolean(booking.guest && booking.guest !== 'Unknown'),
      guestCount: String(booking.guestCount ?? ''),
      presenterName: booking.presenterName ?? '',
      presenterPhone: booking.presenterPhone ?? '',
      broadcastType: normalizeProductionType(booking.broadcastType) || 'Program and News',
      equipment: booking.equipment ?? '',
      notes: booking.notes ?? '',
    })
    setMessage('')
    setEditingBooking(booking)
  }
  function validateBookingStep() {
    const currentSection = bookingFormRef.current?.querySelector<HTMLElement>('.form-section:not([hidden])')
    const invalidField = currentSection?.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(':invalid')
    if (invalidField) {
      invalidField.reportValidity()
      return false
    }
    return true
  }
  function advanceBookingStep() {
    if (!validateBookingStep()) return
    setBookingFormStep((step) => Math.min(step + 1, 4))
  }
  function handleBookingFormSubmit(event: FormEvent) {
    event.preventDefault()
    if (!editingBooking && !canCreateBookings) {
      setShowNew(false)
      setMessage('You do not have permission to create booking requests.')
      return
    }
    if (!explicitBookingSubmitRef.current) return
    explicitBookingSubmitRef.current = false
    if (!(editingBooking && isStudioAdminUser) && (bookingFormStep !== 4 || !validateBookingStep())) return
    if (editingBooking) void submitBookingReschedule(event)
    else void submitBooking(event)
  }
  async function submitBookingReschedule(event: FormEvent) {
    event.preventDefault()
    if (!editingBooking) return
    setMessage('')
    if (isStudioAdminUser && !rescheduleReason.trim()) {
      setMessage('Enter a reason for rescheduling.')
      return
    }
    try {
      const response = await fetch('/api/bookings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(isStudioAdminUser
          ? { action: 'reschedule', id: editingBooking.id, startTime: form.startTime, endTime: form.endTime, studio: form.studio, reason: rescheduleReason.trim() }
          : { ...form, action: 'edit', id: editingBooking.id }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        setMessage([data.message || 'Unable to reschedule booking.', conflictSuggestions(data)].filter(Boolean).join(' '))
        return
      }
      setBookings((items) => items.map((item) => item.id === editingBooking.id ? { ...item, ...data.booking } : item))
      setEditingBooking(null)
      setRescheduleReason('')
      setMessage('')
      const emailStatus = data.notification?.emailStatus
      const telegramStatus = data.notification?.telegramStatus
      showSuccess(isStudioAdminUser
        ? `Program rescheduled. Requester notifications — email: ${emailStatus ?? 'unknown'}, Telegram: ${telegramStatus ?? 'unknown'}.`
        : 'Booking details updated successfully.')
    } catch {
      setMessage('Unable to reach the server. Please try again.')
    }
  }
  async function openNotification(notification: Notification) {
    if (!notification.read) {
      const response = await fetch('/api/notifications', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: notification.id }) })
      if (!response.ok) { setMessage('Unable to mark this notification as read.'); return }
      setNotifications((items) => items.map((item) => item.id === notification.id ? { ...item, read: true } : item))
    }
    setHighlightedBookingId(notification.bookingId)
    setShowNotifications(false)
    setActive('Bookings')
    setMobileMenuOpen(false)
  }
  async function toggleTelegram() {
    setMessage('')
    const telegramWindow = telegram.linked ? null : window.open('', '_blank')
    const response = await fetch('/api/telegram', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: telegram.linked ? 'unlink' : 'link' }) }).catch(() => null)
    const data = await response?.json().catch(() => null)
    if (!response?.ok) { telegramWindow?.close(); return setMessage(data?.message || 'Unable to reach Telegram. Please try again.') }
    if (telegram.linked) { setTelegram({ ...telegram, linked: false }); return showSuccess('Telegram disconnected.') }
    if (telegramWindow) telegramWindow.location.href = data.url
    else window.location.href = data.url
    showSuccess('Tap Start in Telegram to finish connecting.')
  }

  async function logout() {
    try {
      const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout' }),
      })
      if (!response.ok) throw new Error('The server could not invalidate your session.')
      setMessage('')
    } catch {
      setMessage('Signed out on this device, but the server could not invalidate your session. Please try again.')
    } finally {
      setUser(null)
      setBookings([])
      setGuests([])
      setMaintenance([])
      setNotifications([])
      setSystemLogs([])
      setRegisteredUsers([])
      setRoles(appRoles.map((role) => ({ key: role.value, name: role.label, permissions: [...role.permissions] as AccessPermission[], functionalities: [...role.functionalities] as FunctionalityPermission[], bookingColumns: [...role.bookingColumns] as BookingColumn[], managementPermissions: [...role.managementPermissions] as ManagementPermission[], builtIn: true })))
      setNewRoleName('')
      setNewRolePermissions([])
      setNewRoleManagementPermissions([])
      setNewRoleFunctionalities([])
      setNewRoleBookingColumns([...allBookingColumns])
      setEditingRole(null)
      setSelectedBooking(null)
      setSelectedCalendarDate(null)
      setEditingBooking(null)
      setEditingUser(null)
      setViewingUser(null)
      setShowNew(false)
      setShowUsers(false)
      setShowNotifications(false)
      setShowPassword(false)
      setCaptchaToken('')
      setCaptchaResetKey((k) => k + 1)
      setShowForgot(false)
      setForgotCaptchaToken('')
      setForgotCaptchaResetKey((k) => k + 1)
      setActive('Overview')
      setMobileMenuOpen(false)
      setBookingRefreshError('')
      setReportData(null)
      setReportError('')
      setSessionCountdown(null)
    }
  }
  logoutRef.current = logout

  useEffect(() => {
    if (!user) {
      setSessionCountdown(null)
      return
    }
    lastActivityRef.current = Date.now()
    const activityEvents: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'focus']
    const resetActivity = () => { lastActivityRef.current = Date.now() }
    activityEvents.forEach((event) => window.addEventListener(event, resetActivity, { passive: true }))
    const interval = window.setInterval(() => {
      const remaining = SESSION_TIMEOUT_MS - (Date.now() - lastActivityRef.current)
      if (remaining <= 0) {
        window.clearInterval(interval)
        void logoutRef.current().then(() => {
          setSessionCountdown(null)
          setMessage(t('Your session ended after 30 minutes of inactivity.'))
        })
        return
      }
      setSessionCountdown(remaining <= SESSION_WARNING_MS ? Math.ceil(remaining / 1000) : null)
    }, 1000)
    return () => {
      activityEvents.forEach((event) => window.removeEventListener(event, resetActivity))
      window.clearInterval(interval)
    }
  }, [user, t])

  if (!user && (authChecking || authSubmitting)) return <main className="auth-shell" aria-busy="true">
    <div className="auth-brand-lockup"><img className="auth-logo-image" src="/ena-logo.png" alt="ENA Reliable News Source" /></div>
    <h1 className="auth-title">{t("Studio Booking System")}</h1>
    <div className="auth-card auth-progress" role="status" aria-live="polite">
      <span className="auth-progress-spinner" aria-hidden="true" />
      <p>{t(authSubmitting ? 'Logging in...' : 'Checking your session...')}</p>
    </div>
  </main>

  if (!user) return <>
    <main className="auth-shell">
      <div className="auth-brand-lockup"><img className="auth-logo-image" src="/ena-logo.png" alt="ENA Reliable News Source" /></div>
      <h1 className="auth-title">{t("Studio Booking System")}</h1>
      <p className="auth-subtitle">{t("Sign in to continue")}</p>
      <div className="auth-card">
        <div className="auth-language-row"><button type="button" className="language-toggle" aria-label={t(language === 'en' ? 'Switch to Amharic' : 'Switch to English')} title={t('Change language')} onClick={() => setLanguage(language === 'en' ? 'am' : 'en')}><Globe size={16} /><span>{language === 'en' ? 'አማ' : 'EN'}</span></button></div>
        {authConfig.googleEnabled && <>
          <button type="button" className="google-button" onClick={() => { setAuthSubmitting(true); window.location.href = '/api/auth/google' }}><span className="google-mark" aria-hidden="true">G</span>{t('Sign in with Google')}</button>
          <div className="auth-divider"><span>{t("or")}</span></div>
        </>}
        <form onSubmit={submitAuth} className="auth-form">
          <label>{t("Username or email")}<input required autoComplete="username" placeholder={t("Enter username or email")} value={auth.username} onChange={(event) => setAuth({ ...auth, username: event.target.value })} /></label>
          <label>{t("Password")}<div className="password-field"><input required type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder={t("Enter your password")} value={auth.password} onChange={(event) => setAuth({ ...auth, password: event.target.value })} /><button type="button" className="password-toggle" aria-label={t(showPassword ? 'Hide password' : 'Show password')} onClick={() => setShowPassword((value) => !value)}>{showPassword ? <EyeOff size={20} /> : <Eye size={20} />}</button></div></label>
          <button type="button" className="auth-forgot-link" onClick={() => { setMessage(''); setShowForgot(true) }}>{t("Forgot password?")}</button>
          {authConfig.turnstileEnabled && <TurnstileWidget key={`login-${captchaResetKey}`} siteKey={authConfig.turnstileSiteKey} onToken={setCaptchaToken} />}
          {message && <div className="form-message" role="status">{message}</div>}
          <button className="primary-button" type="submit">{t("Login")}</button>
        </form>
        <p className="auth-footer">© 2026 ENA. All rights reserved.</p>
      </div>
      {toast && <div className="action-toast" role="status" aria-live="polite"><span className="action-toast-icon"><Check size={18} /></span><p>{toast.text}</p><button type="button" className="action-toast-close" aria-label={t("Dismiss message")} onClick={() => setToast(null)}><X size={15} /></button></div>}
    </main>
    {showForgot && <Modal title={t('Forgot password')} eyebrow={t('ACCOUNT RECOVERY')} onClose={() => { setShowForgot(false); setMessage(''); setForgotCaptchaToken('') }}><form className="booking-form" onSubmit={submitForgotPassword}><p className="muted-copy">{t('Enter the email address on your studio account. We will send a reset link if the account exists.')}</p><label>{t('Email address')}<input required type="email" autoComplete="email" value={forgotEmail} onChange={(event) => setForgotEmail(event.target.value)} /></label>{authConfig.turnstileEnabled && <TurnstileWidget key={`forgot-${forgotCaptchaResetKey}`} siteKey={authConfig.turnstileSiteKey} onToken={setForgotCaptchaToken} />}{message && <div className="form-message" role="status">{message}</div>}<div className="modal-actions"><button type="button" className="ghost-button" onClick={() => { setShowForgot(false); setMessage(''); setForgotCaptchaToken('') }}>{t('Cancel')}</button><button className="primary-button"><Mail size={16} /> {t('Send reset link')}</button></div></form></Modal>}
  </>

  const pending = bookings.filter((b) => b.status === 'Pending' && (canViewAllBookings(user.role, user.permissions) || b.requestedBy === user.username))
  const urgentPending = pending.filter((booking) => booking.priority === 'Urgent')
  const queueBookings = [...bookings].sort((left, right) => {
    return getBookingRequestTimestamp(left) - getBookingRequestTimestamp(right) || left.id.localeCompare(right.id)
  })
  const filteredQueue = queueBookings.filter((booking) =>
    (canViewAllBookings(user.role, user.permissions) || booking.requestedBy === user.username)
    && (priorityFilter === 'All' || booking.priority === priorityFilter)
    && (statusFilter === 'All' || booking.status === statusFilter)
    && (dateFilter === 'All' || booking.date === getRelativeDateKey(dateFilter === 'Yesterday' ? -1 : dateFilter === 'Tomorrow' ? 1 : 0)),
  )
  const calendarFirstDay = new Date(displayedMonth.getFullYear(), displayedMonth.getMonth(), 1).getDay()
  const staticNewsReservations = Array.from({ length: 42 }, (_, index) => {
    const date = new Date(displayedMonth.getFullYear(), displayedMonth.getMonth(), index - calendarFirstDay + 1)
    const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    return studioCNewsReservations(iso).map((reservation) => ({ id: reservation.id ?? '', title: reservation.title ?? 'Reserved news broadcast', date: reservation.date ?? iso, studio: reservation.studio ?? 'Studio C', startTime: reservation.startTime ?? '11:00', endTime: reservation.endTime ?? '12:30', department: 'News', priority: 'Standard', status: 'Maintenance', requestedBy: 'News' } satisfies Booking))
  }).flat()
  const calendarBookings = [...bookings, ...maintenance.map((item) => ({
    ...item, department: 'Operations', priority: 'Standard', status: 'Maintenance', requestedBy: 'Administrator',
  })), ...staticNewsReservations]
  const visibleCalendarBookings = calendarBookings.filter((booking) => !booking.id.startsWith('news-'))
  const conflictedPending = pending.flatMap((booking) => {
    const conflict = calendarBookings.find((other) =>
      other.id !== booking.id
      && other.date === booking.date
      && other.studio === booking.studio
      && (other.status === 'Pending' || other.status === 'Approved' || other.status === 'Maintenance')
      && (timeInMinutes(booking.startTime) ?? 0) < (timeInMinutes(other.endTime) ?? 0)
      && (timeInMinutes(booking.endTime) ?? 0) > (timeInMinutes(other.startTime) ?? 0),
    )
    return conflict ? [{ booking, conflict }] : []
  })
  const overviewBookings = canViewAllBookings(user.role, user.permissions) ? bookings : bookings.filter((booking) => booking.requestedBy === user.username)
  const overviewApproved = overviewBookings.filter((booking) => booking.status === 'Approved').length
  const overviewPending = overviewBookings.filter((booking) => booking.status === 'Pending').length
  const overviewRejected = overviewBookings.filter((booking) => booking.status === 'Rejected').length
  const reportBookings = reportData?.bookings ?? []
  const approved = reportBookings.filter((booking) => booking.status === 'Approved').length
  const reportPending = reportBookings.filter((booking) => booking.status === 'Pending').length
  const rejected = reportBookings.filter((booking) => booking.status === 'Rejected').length
  const reportMonthLabel = new Intl.DateTimeFormat(dateLocale(language), { month: 'long', year: 'numeric', timeZone: APP_TIME_ZONE }).format(dateOnlyInstant(`${reportMonth}-01`))
  const [reportYear, reportMonthNumber] = reportMonth.split('-').map(Number)
  const reportMonthEnd = `${reportMonth}-${String(new Date(reportYear, reportMonthNumber, 0).getDate()).padStart(2, '0')}`
  const reportStart = reportData?.start ?? (reportPeriod === 'monthly' ? `${reportMonth}-01` : reportDate)
  const reportEnd = reportData?.end ?? (reportPeriod === 'monthly' ? reportMonthEnd : reportDate)
  const formatReportDate = (iso: string) => new Intl.DateTimeFormat(dateLocale(language), { year: 'numeric', month: 'short', day: 'numeric', timeZone: APP_TIME_ZONE }).format(dateOnlyInstant(iso))
  const reportRangeLabel = reportStart === reportEnd
    ? formatReportDate(reportStart)
    : `${formatReportDate(reportStart)} - ${formatReportDate(reportEnd)}`
  const reportLabel = reportPeriod === 'monthly' ? reportMonthLabel : reportRangeLabel
  const reportKey = reportPeriod === 'monthly' ? reportMonth : `${reportStart}-to-${reportEnd}`
  const reportCounts = { approved, pending: reportPending, rejected }
  const visibleBookings = canViewAllBookings(user.role, user.permissions) ? bookings : bookings.filter((booking) => booking.requestedBy === user.username)
  function shiftReportMonth(offset: number) {
    const [year, month] = reportMonth.split('-').map(Number)
    const nextMonth = new Date(year, month - 1 + offset, 1)
    const nextKey = `${nextMonth.getFullYear()}-${String(nextMonth.getMonth() + 1).padStart(2, '0')}`
    setReportMonth(nextKey)
    setReportDate(`${nextKey}-01`)
  }
  function shiftReportPeriod(offset: number) {
    if (reportPeriod === 'monthly') return shiftReportMonth(offset)
    const next = new Date(`${reportDate}T00:00:00`)
    next.setDate(next.getDate() + offset * (reportPeriod === 'weekly' ? 7 : 1))
    const nextIso = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`
    setReportDate(nextIso)
    setReportMonth(nextIso.slice(0, 7))
  }
  async function downloadReportPdf() {
    if (!reportData) return setMessage(t('Loading report...'))
    try {
      const { downloadBookingReportPdf } = await import('@/lib/monthlyBookingReport')
      downloadBookingReportPdf({ periodLabel: reportLabel, periodKey: reportKey, bookings: reportBookings, counts: reportCounts })
      showSuccess('The report table was downloaded as a PDF.')
    } catch {
      setMessage('Unable to generate the report PDF. Please try again.')
    }
  }
  async function downloadReportExcel() {
    if (!reportData) return setMessage(t('Loading report...'))
    try {
      const { downloadBookingReportXlsx } = await import('@/lib/bookingReportExcel')
      downloadBookingReportXlsx({ periodLabel: reportLabel, periodKey: reportKey, bookings: reportBookings, counts: reportCounts })
      showSuccess('The report was downloaded as an Excel file.')
    } catch {
      setMessage('Unable to generate the Excel report. Please try again.')
    }
  }
  async function downloadReportCsv() {
    if (!reportData) return setMessage(t('Loading report...'))
    try {
      const { downloadBookingReportCsv } = await import('@/lib/bookingReportExcel')
      downloadBookingReportCsv({ periodLabel: reportLabel, periodKey: reportKey, bookings: reportBookings, counts: reportCounts })
      showSuccess(t('The report was downloaded as a CSV file.'))
    } catch {
      setMessage(t('Unable to generate the CSV report. Please try again.'))
    }
  }
  async function downloadReportExcelTable() {
    if (!reportData) return setMessage(t('Loading report...'))
    try {
      const { downloadBookingReportExcelTable } = await import('@/lib/bookingReportExcel')
      downloadBookingReportExcelTable({ periodLabel: reportLabel, periodKey: reportKey, bookings: reportBookings, counts: reportCounts })
      showSuccess(t('The report was downloaded as an Excel table.'))
    } catch {
      setMessage(t('Unable to generate the Excel table report. Please try again.'))
    }
  }
  const formatDate = (date: string) => new Intl.DateTimeFormat(dateLocale(language), { weekday: 'short', month: 'short', day: 'numeric', timeZone: APP_TIME_ZONE }).format(dateOnlyInstant(date))
  const formatTime = (time: string) => new Intl.DateTimeFormat(dateLocale(language), { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(new Date(`1970-01-01T${time}:00Z`))
  const bookingTableColumns = bookingColumns
    .filter((column) => visibleBookingColumns.includes(column.value))
    .map((column) => ({
      value: column.value,
      label: t(column.label),
      render: (booking: Booking) => {
        switch (column.value) {
          case 'date': return <><strong>{formatDate(booking.date)}</strong><small className="booking-studio">{booking.studio || t('Studio not specified')}</small></>
          case 'time': return <>{formatTime(booking.startTime)}{' - '}{formatTime(booking.endTime)}</>
          case 'title': return <strong>{booking.title}</strong>
          case 'requester': return <><strong>{booking.requesterName || booking.requestedBy}</strong><small className="booking-table-secondary">{booking.phoneNumber || ''}</small></>
          case 'department': return <>{booking.department}</>
          case 'priority': return <span className={'priority-badge ' + booking.priority.toLowerCase()}>{t(booking.priority)}</span>
          case 'urgencyReason': return <>{booking.urgencyReason || '?'}</>
          case 'guests': return <>{booking.guest || (booking.guestKnown === false ? t('Unknown') : '?')}<small className="booking-table-secondary">{booking.guestCount === undefined ? '' : `${t('Guests:')} ${booking.guestCount}`}</small></>
          case 'presenter': return <>{booking.presenterName || '?'}<small className="booking-table-secondary">{booking.presenterPhone || ''}</small></>
          case 'broadcastType': return <>{normalizeProductionType(booking.broadcastType) || '?'}</>
          case 'createdAt': return <>{formatCreatedAt(booking.createdAt)}</>
          case 'status': return <span className={'status-badge ' + booking.status.toLowerCase()}>{t(booking.status)}</span>
          default: return null
        }
      },
    }))
  const firstDayOfMonth = calendarFirstDay
  const calendarDates = Array.from({ length: 42 }, (_, index) => {
    const date = new Date(displayedMonth.getFullYear(), displayedMonth.getMonth(), index - firstDayOfMonth + 1)
    const iso = String(date.getFullYear()) + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0')
    return { date, iso, bookings: visibleCalendarBookings.filter((booking) => booking.date === iso) }
  })
  const displayedMonthLabel = new Intl.DateTimeFormat(dateLocale(language), { month: 'long', year: 'numeric', timeZone: APP_TIME_ZONE }).format(displayedMonth)
  const todayIso = getTodayIso()
  const todayActivityDate = dateOnlyInstant(todayIso)
  const dailyActivity = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(todayActivityDate)
    date.setUTCDate(date.getUTCDate() - 6 + index)
    const iso = date.toISOString().slice(0, 10)
    return {
      iso,
      label: new Intl.DateTimeFormat(dateLocale(language), { weekday: 'short', timeZone: APP_TIME_ZONE }).format(date),
      pending: overviewBookings.filter((booking) => booking.status === 'Pending' && getLocalDateKey(booking.createdAt ?? `${booking.date}T00:00:00`) === iso).length,
      approved: overviewBookings.filter((booking) => booking.status === 'Approved' && getLocalDateKey(booking.reviewedAt) === iso).length,
      rejected: overviewBookings.filter((booking) => booking.status === 'Rejected' && getLocalDateKey(booking.reviewedAt) === iso).length,
    }
  })
  const todayActivity = dailyActivity[dailyActivity.length - 1]
  const maxDailyActivity = Math.max(1, ...dailyActivity.flatMap((day) => [day.pending, day.approved, day.rejected]))
  const selectedDayBookings = selectedCalendarDate ? visibleCalendarBookings.filter((booking) => booking.date === selectedCalendarDate) : []
  const selectedDateLabel = selectedCalendarDate ? new Intl.DateTimeFormat(dateLocale(language), { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: APP_TIME_ZONE }).format(dateOnlyInstant(selectedCalendarDate)) : ''
  const reviewDate = form.date ? dateOnlyInstant(form.date) : null
  const reviewDateLabel = reviewDate && !Number.isNaN(reviewDate.getTime())
    ? new Intl.DateTimeFormat(dateLocale(language), { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: APP_TIME_ZONE }).format(reviewDate)
    : ''
  const reviewTimeLabel = form.startTime && form.endTime ? `${formatTime(form.startTime)} – ${formatTime(form.endTime)}` : ''
  const reviewDayPeriods = bookingLocalPeriods(form.startTime, form.endTime)
  return <main className="app-shell"><aside className="sidebar"><div className="brand"><img className="sidebar-logo" src="/ena-logo.png" alt="ENA Reliable News Source" /><div className="brand-copy"><strong>ENA</strong><span>{t("RELIABLE NEWS SERVICE")}</span></div></div><button type="button" className="mobile-menu-toggle" aria-label={t(mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu')} aria-expanded={mobileMenuOpen} aria-controls="mobile-sidebar-menu" onClick={() => setMobileMenuOpen((open) => !open)}><Menu size={22} /></button><div className="workspace-switcher"><div className="workspace-icon">S</div><div><strong>{t("Shared Studio")}</strong><span>{t("Operations workspace")}</span></div></div><div id="mobile-sidebar-menu" className={`mobile-navigation ${mobileMenuOpen ? 'mobile-navigation-open' : ''}`}><nav className="side-nav">{workspaceNav.length > 0 && <p className="nav-label">{t("Workspace")}</p>}{workspaceNav.map(([label, Icon]) => <button key={label} onClick={() => { setActive(label); setMobileMenuOpen(false) }} className={`nav-item ${active === label ? 'active' : ''}`}><Icon size={18} /><span>{t(label)}</span></button>)}{isManagementAdminUser && <><p className="nav-label nav-label-spaced">{t("Manage")}</p><button className={`nav-item ${active === 'User Management' ? 'active' : ''}`} onClick={() => { setActive('User Management'); setMobileMenuOpen(false) }}><Users size={18} /><span>{t("User Management")}</span></button><button className={`nav-item ${active === 'Roles' ? 'active' : ''}`} onClick={() => { setActive('Roles'); setMobileMenuOpen(false) }}><ShieldCheck size={18} /><span>{t("Roles")}</span></button><button className={`nav-item ${active === 'Departments' ? 'active' : ''}`} onClick={() => { setActive('Departments'); setMobileMenuOpen(false) }}><LayoutDashboard size={18} /><span>{t("Departments")}</span></button><button className={`nav-item ${active === 'Languages' ? 'active' : ''}`} onClick={() => { setActive('Languages'); setMobileMenuOpen(false) }}><Languages size={18} /><span>{t("Languages")}</span></button><button className={`nav-item ${active === 'System Log' ? 'active' : ''}`} onClick={() => { setActive('System Log'); setMobileMenuOpen(false) }}><ScrollText size={18} /><span>{t("System Log")}</span></button></>}<button className="nav-item" onClick={logout}><LogOut size={18} /><span>{t("Sign out")}</span></button></nav><div className="sidebar-bottom"><div className="help-card"><ShieldCheck size={18} /><div><strong>{t("Protected workspace")}</strong><span>{t('Signed in as')} {t(user.roleLabel ?? appRoleLabel(user.role, roles))}</span></div></div><div className="profile"><div className="avatar">{user.name.slice(0, 2).toUpperCase()}</div><div><strong>{user.name}</strong><span>{t(user.roleLabel ?? appRoleLabel(user.role, roles))}</span></div></div><button className="profile-action" onClick={() => { setMessage(''); setShowPassword(true); setMobileMenuOpen(false) }}>{t("Change password")}</button>{telegram.configured && <button className="profile-action telegram-action" onClick={() => { setMobileMenuOpen(false); toggleTelegram() }}>{t(telegram.linked ? 'Disconnect Telegram' : 'Connect Telegram')}</button>}</div></div></aside><section className="content-area"><header className="topbar"><div className="breadcrumbs"><span>{t("Workspace")}</span><span>/</span><strong>{t(active)}</strong></div><div className="top-actions"><button type="button" className="language-toggle" aria-label={t(language === 'en' ? 'Switch to Amharic' : 'Switch to English')} title={t('Change language')} onClick={() => setLanguage(language === 'en' ? 'am' : 'en')}><Globe size={17} /><span>{language === 'en' ? 'አማ' : 'EN'}</span></button><div className="notification-menu-wrap"><button className="icon-button notification-trigger" aria-label={t("Notifications")} aria-expanded={showNotifications} onClick={() => setShowNotifications((open) => !open)}><Bell size={19} />{notifications.some((item) => !item.read) && <span className="notification-count">{notifications.filter((item) => !item.read).length}</span>}</button>{showNotifications && <div className="notification-dropdown" role="region" aria-label={t("Notifications")}><strong>{t("Notifications")}</strong>{notifications.length ? notifications.map((notification) => <button key={notification.id} className={`notification-item ${notification.read ? '' : 'unread'}`} onClick={() => openNotification(notification)}><span>{notification.title}</span><small>{notification.message}</small></button>) : <p>{t("No notifications yet.")}</p>}</div>}</div><div className="top-avatar">{user.name.slice(0, 2).toUpperCase()}</div></div></header>{toast && <div className="action-toast" role="status" aria-live="polite"><span className="action-toast-icon"><Check size={18} /></span><p>{toast.text}</p><button type="button" className="action-toast-close" aria-label={t("Dismiss message")} onClick={() => setToast(null)}><X size={15} /></button></div>}{bookingRefreshError && <div className="data-refresh-alert" role="alert"><AlertTriangle size={17} /><span>{bookingRefreshError}</span></div>}{active === 'System Log' && isManagementAdminUser && <section className="user-management-view"><div className="section-heading"><div><p className="eyebrow">{t("AUDIT HISTORY")}</p><h2>{t("System Log")}</h2><p className="muted-copy">{t("Recent booking and studio activity.")}</p></div><span className="count-pill">Latest {systemLogs.length}</span></div><div className="user-table-wrap"><table className="user-table"><thead><tr><th>{t("Time")}</th><th>{t("Actor")}</th><th>{t("Action")}</th><th>{t("Booking ID")}</th><th>{t("Details")}</th></tr></thead><tbody>{systemLogs.length ? systemLogs.map((log) => <tr key={log.id}><td>{formatCreatedAt(log.at)}</td><td>{log.actor || 'System'}</td><td>{log.action}</td><td>{log.bookingId || '?'}</td><td>{log.changedFields?.join(', ') || log.priority || (log.details ? JSON.stringify(log.details) : '?')}</td></tr>) : <tr><td colSpan={5}>{t("No audit events have been recorded.")}</td></tr>}</tbody></table></div></section>}{active === 'User Management' && isManagementAdminUser && <section className="user-management-view"><div className="section-heading"><div><p className="eyebrow">{t("ADMINISTRATION")}</p><h2>{t("User Management")}</h2><p className="muted-copy">{t("View all registered studio users and their access roles.")}</p></div><button className="primary-button compact-button" onClick={() => { setMessage(''); setNewUserRole('viewer'); setNewUserDepartment(''); setShowUsers(true) }}><Plus size={16} /> {t("Add User")}</button></div><div className="user-table-wrap"><table className="user-table"><thead><tr><th>{t("Full Name")}</th><th>{t("Email Address")}</th><th>{t("Role")}</th><th>{t("Status")}</th><th>{t("Username")}</th><th>{t("Actions")}</th></tr></thead><tbody>{registeredUsers.length ? registeredUsers.map((registeredUser) => <tr key={registeredUser.username}><td><strong>{registeredUser.name}</strong></td><td>{registeredUser.email || '—'}</td><td><span className="role-badge">{t(registeredUser.roleLabel ?? appRoleLabel(registeredUser.role, roles))}</span></td><td><span className="status-badge confirmed">{t(registeredUser.status)}</span></td><td>{registeredUser.username}</td><td><div className="user-actions"><button className="table-icon-button" aria-label={`View ${registeredUser.name}`} title={t("View user details")} onClick={() => setViewingUser(registeredUser)}><Eye size={15} /></button>{!(!isSuperAdminUser && isSuperAdmin(registeredUser.role)) && <><button className="table-icon-button" aria-label={`Edit ${registeredUser.name}`} onClick={() => setEditingUser(registeredUser)}><Pencil size={15} /></button><button className="table-icon-button warning" aria-label={`Reset password for ${registeredUser.name}`} title={t("Reset password")} onClick={() => { setResetTarget(registeredUser); setResetPassword('') }}><KeyRound size={15} /></button><button className="table-icon-button danger" aria-label={`Delete ${registeredUser.name}`} onClick={() => deleteRegisteredUser(registeredUser.username)}><Trash2 size={15} /></button></>}</div></td></tr>) : <tr><td colSpan={6}>{t("No registered users found.")}</td></tr>}</tbody></table></div></section>}{active === 'Roles' && isManagementAdminUser && <section className="user-management-view role-management-view"><div className="section-heading"><div><p className="eyebrow">{t("ADMINISTRATION")}</p><h2>{t("Roles")}</h2><p className="muted-copy">{t("Add roles and choose dashboard access, functionality, and visible Bookings columns.")}</p></div></div><form className="role-add-form" onSubmit={addRole}><label>{t("Role name")}<input value={newRoleName} maxLength={40} onChange={(event) => setNewRoleName(event.target.value)} placeholder={t("e.g. News producer")} required /></label><PermissionPicker permissions={newRolePermissions} onChange={(permissions) => setNewRolePermissions(permissionsWithManagementOverview(permissions, newRoleManagementPermissions))} /><ManagementPicker permissions={newRoleManagementPermissions} onChange={(nextPermissions) => { setNewRoleManagementPermissions(nextPermissions); setNewRolePermissions((permissions) => permissionsWithManagementOverview(permissions, nextPermissions)) }} /><FunctionalityPicker functionalities={newRoleFunctionalities} onChange={setNewRoleFunctionalities} /><BookingColumnPicker columns={newRoleBookingColumns} onChange={setNewRoleBookingColumns} /><button type="submit" className="primary-button compact-button"><Plus size={16} /> {t("Add role")}</button></form>{message && <p className="department-form-message" role="status">{message}</p>}<div className="user-table-wrap"><table className="user-table role-table"><thead><tr><th>{t("Role")}</th><th>{t("Dashboard access")}</th><th>{t("Management access")}</th><th>{t("Functionality")}</th><th>{t("Bookings columns")}</th><th>{t("Type")}</th><th>{t("Actions")}</th></tr></thead><tbody>{roles.length ? roles.map((role) => <tr key={role.key}><td><strong>{t(role.name)}</strong></td><td><div className="access-chips">{role.permissions.length ? role.permissions.map((permission) => <span key={permission} className="access-chip">{t(dashboardPermissions.find((item) => item.value === permission)?.label ?? permission)}</span>) : <span className="muted-copy">{t("No dashboard access")}</span>}</div></td><td><div className="access-chips">{role.managementPermissions.length ? role.managementPermissions.map((permission) => <span key={permission} className="access-chip">{t(managementPermissions.find((item) => item.value === permission)?.label ?? permission)}</span>) : <span className="muted-copy">{t("None")}</span>}</div></td><td><div className="access-chips">{role.functionalities.length ? role.functionalities.map((permission) => <span key={permission} className="access-chip">{t(functionalityPermissions.find((item) => item.value === permission)?.label ?? permission)}</span>) : <span className="muted-copy">{t("None")}</span>}</div></td><td><div className="access-chips">{role.bookingColumns.length === bookingColumns.length ? <span className="access-chip">{t("All columns")}</span> : role.bookingColumns.length ? role.bookingColumns.map((column) => <span key={column} className="access-chip">{t(bookingColumns.find((item) => item.value === column)?.label ?? column)}</span>) : <span className="muted-copy">{t("None")}</span>}</div></td><td><span className="status-badge confirmed">{t(role.builtIn ? "Built-in" : "Custom")}</span></td><td><div className="user-actions">{(isSuperAdminUser || (role.key !== 'admin' && role.key !== 'operations_admin')) && <button type="button" className="table-icon-button" aria-label={`Edit ${role.name}`} title={t("Edit role")} onClick={() => setEditingRole({ ...role, permissions: [...role.permissions], functionalities: [...role.functionalities], bookingColumns: [...role.bookingColumns] })}><Pencil size={15} /></button>}{!role.builtIn && <button type="button" className="table-icon-button danger" aria-label={`Delete ${role.name}`} title={t("Delete role")} onClick={() => deleteRole(role)}><Trash2 size={15} /></button>}</div></td></tr>) : <tr><td colSpan={6}>{t("No roles are available.")}</td></tr>}</tbody></table></div></section>}{active === 'Guest List' && canViewGuests && <section className="user-management-view guest-list-view"><div className="section-heading"><div><p className="eyebrow">{t("GUEST DIRECTORY")}</p><h2>{t("Guest List")}</h2><p className="muted-copy">{t("Everyone invited to a studio booking, with counts and contacts.")}</p></div><div className="guest-list-heading-actions"><span className="count-pill">{guests.length} {t('total')}</span><button type="button" className="ghost-button compact-button" onClick={() => void refreshGuests()}><RefreshCw size={15} /> {t("Refresh")}</button></div></div><div className="user-table-wrap"><table className="user-table guest-table"><thead><tr><th>{t("Program")}</th><th>{t("Reserved day")}</th><th>{t("Guest name")}</th><th>{t("Number of guests")}</th><th>{t("Department")}</th><th>{t("Requester")}</th><th>{t("Status")}</th></tr></thead><tbody>{guests.length ? guests.map((guest) => <tr key={guest.id}><td><strong>{guest.title}</strong><small className="booking-table-secondary">{guest.studio}</small></td><td>{formatDate(guest.date)}<small className="booking-table-secondary">{formatTime(guest.startTime)}{' - '}{formatTime(guest.endTime)}</small></td><td>{guest.guest || '—'}{guest.presenterName && <small className="booking-table-secondary">{guest.presenterName}</small>}</td><td>{guest.guestCount === undefined ? '—' : guest.guestCount}</td><td>{guest.department || '—'}</td><td>{guest.requesterName || '—'}{guest.phoneNumber && <small className="booking-table-secondary">{guest.phoneNumber}</small>}</td><td><span className={'status-badge ' + guest.status.toLowerCase()}>{t(guest.status)}</span></td></tr>) : <tr><td colSpan={7}>{t("No guests have been recorded yet.")}</td></tr>}</tbody></table></div></section>}{active === 'Departments' && isManagementAdminUser && <section className="user-management-view department-management-view"><div className="section-heading"><div><p className="eyebrow">{t("ADMINISTRATION")}</p><h2>{t("Departments")}</h2><p className="muted-copy">{t("Add departments to the booking request form.")}</p></div></div><form className="department-add-form" onSubmit={addDepartment}><label htmlFor="new-department-name">{t("Department name")}<input id="new-department-name" value={newDepartment} maxLength={80} onChange={(event) => setNewDepartment(event.target.value)} placeholder={t("e.g. Afaan Oromo")} required /></label><button type="submit" className="primary-button compact-button"><Plus size={16} /> {t("Add department")}</button></form>{message && <p className="department-form-message" role="status">{message}</p>}<div className="user-table-wrap"><table className="user-table department-table"><thead><tr><th>{t("Department")}</th><th>{t("Actions")}</th></tr></thead><tbody>{departments.map((department) => <tr key={department}><td>{department}</td><td><button type="button" className="table-icon-button danger" aria-label={`Delete ${department}`} title={`Delete ${department}`} onClick={() => deleteDepartment(department)}><Trash2 size={15} /></button></td></tr>)}</tbody></table></div></section>}{active === 'Languages' && isManagementAdminUser && <section className="user-management-view department-management-view"><div className="section-heading"><div><p className="eyebrow">{t("ADMINISTRATION")}</p><h2>{t("Languages")}</h2><p className="muted-copy">{t("Add languages to the booking request form.")}</p></div></div><form className="department-add-form" onSubmit={addLanguage}><label htmlFor="new-language-name">{t("Language name")}<input id="new-language-name" value={newLanguage} maxLength={80} onChange={(event) => setNewLanguage(event.target.value)} placeholder={t("e.g. Afaan Oromo")} required /></label><button type="submit" className="primary-button compact-button"><Plus size={16} /> {t("Add language")}</button></form>{message && <p className="department-form-message" role="status">{message}</p>}<div className="user-table-wrap"><table className="user-table department-table"><thead><tr><th>{t("Language")}</th><th>{t("Actions")}</th></tr></thead><tbody>{languages.map((item) => <tr key={item}><td>{item}</td><td><button type="button" className="table-icon-button danger" aria-label={`Delete ${item}`} title={`Delete ${item}`} onClick={() => deleteLanguage(item)}><Trash2 size={15} /></button></td></tr>)}</tbody></table></div></section>}{active === 'Calendar' && canViewCalendarSection && <section className="calendar-view"><div className="section-heading"><div><p className="eyebrow">{t("SCHEDULE")}</p><h2>{t("Studio calendar")}</h2><p className="muted-copy">{t("Select any day to see reserved and free times.")}</p></div></div><div className="calendar-month-bar"><button type="button" className="calendar-month-button" aria-label={t("Previous month")} onClick={() => setDisplayedMonth((month) => new Date(month.getFullYear(), month.getMonth() - 1, 1))}><ChevronLeft size={18} /></button><h3 aria-live="polite">{displayedMonthLabel}</h3><button type="button" className="calendar-month-button" aria-label={t("Next month")} onClick={() => setDisplayedMonth((month) => new Date(month.getFullYear(), month.getMonth() + 1, 1))}><ChevronRight size={18} /></button><button type="button" className="calendar-today-button" onClick={() => { const [year, month] = getTodayIso().split('-').map(Number); setDisplayedMonth(new Date(year, month - 1, 1)) }}>{t("Today")}</button></div><div className="studio-color-legend" aria-label={t('Studio color key')}>{studioNames.map((studio) => <span key={studio}><i className={getStudioColorClass(studio)} />{studio}</span>)}</div><div className="calendar-grid"><div className="calendar-weekdays">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => <span key={day}>{day}</span>)}</div><div className="calendar-days">{calendarDates.map(({ date, iso, bookings: dayBookings }) => <button type="button" className={'calendar-day ' + (date.getMonth() !== displayedMonth.getMonth() ? 'outside-month' : '') + (iso === todayIso ? ' today' : '')} key={iso} aria-label={new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' }).format(date) + ', ' + dayBookings.length + ' bookings'} onClick={() => { setDisplayedMonth(new Date(date.getFullYear(), date.getMonth(), 1)); setSelectedCalendarDate(iso) }}><span className="calendar-day-number">{date.getDate()}</span>{dayBookings.slice(0, 2).map((booking) => <span className={'calendar-event ' + booking.status.toLowerCase() + ' ' + getStudioColorClass(booking.studio ?? '')} key={booking.id}><strong>{booking.title}</strong><small>{booking.startTime}-{booking.endTime}</small></span>)}{dayBookings.length > 2 && <span className="calendar-more-bookings">+{dayBookings.length - 2} more</span>}</button>)}</div></div></section>}{active === 'Bookings' && canViewBookings && <section className="schedule-view"><div className="section-heading"><div><p className="eyebrow">{t("RESERVATIONS")}</p><h2>{t("Reserved schedule")}</h2><p className="muted-copy">{t("Every request with its booked day and time.")}</p></div><div className="booking-section-actions"><span className="count-pill">{bookings.length} {t('total')}</span>{canCreateBookings && <button type="button" className="primary-button compact-button" onClick={startNewBooking}><Plus size={16} /> {t("New booking")}</button>}</div></div>{canViewAllBookings(user.role, user.permissions) && <div className="booking-filters"><label>{t("Priority")}<select value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value)}><option value="All">{t("All")}</option><option value="Standard">{t("Standard")}</option><option value="Urgent">{t("Urgent")}</option></select></label><label>{t("Status")}<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="All">{t("All")}</option><option value="Pending">{t("Pending")}</option><option value="Approved">{t("Approved")}</option><option value="Rejected">{t("Rejected")}</option></select></label><label>{t("Date")}<select value={dateFilter} onChange={(event) => setDateFilter(event.target.value)}><option value="All">{t("All")}</option><option value="Yesterday">{t("Yesterday")}</option><option value="Today">{t("Today")}</option><option value="Tomorrow">{t("Tomorrow")}</option></select></label></div>}{isStudioAdminUser && conflictedPending.length > 0 && <div className="booking-conflict-alert" role="alert"><AlertTriangle size={18} /><div><strong>{conflictedPending.length} booking conflict alert{conflictedPending.length === 1 ? '' : 's'}</strong><span>{conflictedPending.map(({ booking, conflict }) => `${booking.title} conflicts with ${conflict.title} (${conflict.studio}, ${conflict.startTime}?${conflict.endTime})`).join('; ')}</span></div></div>}<div className="booking-table-wrap"><table className="booking-table"><thead><tr>{bookingTableColumns.length ? bookingTableColumns.map((column) => <th key={column.value}>{column.label}</th>) : <th>{t("Bookings columns")}</th>}</tr></thead><tbody>{!bookingTableColumns.length ? <tr><td>{t("No booking columns are enabled for this role.")}</td></tr> : filteredQueue.length ? filteredQueue.map((booking) => <tr key={booking.id} id={'booking-' + booking.id} tabIndex={0} aria-label={'View details for ' + booking.title} onClick={() => setSelectedBooking(booking)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedBooking(booking) } }} className={'booking-selectable-row ' + (booking.priority === 'Urgent' ? 'urgent-booking-row ' : '') + (booking.id === highlightedBookingId ? 'highlighted-booking-row' : '')}>{bookingTableColumns.map((column) => <td key={column.value}>{column.render(booking)}</td>)}</tr>) : <tr><td colSpan={bookingTableColumns.length}>{t("No bookings match these filters.")}</td></tr>}</tbody></table></div></section>}{active === 'Reports' && canViewReportsSection && <section className="view-panel"><div className="section-heading"><div><p className="eyebrow">{t("WORKSPACE VIEW")}</p><h2>{t("Report")}</h2><p className="subheading">{t("Every booking scheduled for the selected period, across all users.")}</p></div></div>{active === 'Reports' && canViewReportsSection ? <div className="monthly-report"><div className="report-toolbar"><label className="report-period-label">{t('Report period')}<select value={reportPeriod} onChange={(event) => { const next = event.target.value as ReportPeriod; setReportPeriod(next); if (next === 'monthly') setReportMonth(reportDate.slice(0, 7)); else setReportDate(`${reportMonth}-01`) }}><option value="daily">{t('Daily')}</option><option value="weekly">{t('Weekly')}</option><option value="monthly">{t('Monthly')}</option></select></label>{reportPeriod === 'monthly' ? <div className="report-month-picker"><button type="button" className="icon-button" aria-label={t('Previous report period')} onClick={() => shiftReportPeriod(-1)}><ChevronLeft size={18} /></button><strong>{reportMonthLabel}</strong><button type="button" className="icon-button" aria-label={t('Next report period')} onClick={() => shiftReportPeriod(1)}><ChevronRight size={18} /></button><input type="month" aria-label={t('Report period')} value={reportMonth} onChange={(event) => { if (event.target.value) { setReportMonth(event.target.value); setReportDate(`${event.target.value}-01`) } }} /></div> : <div className="report-range-picker"><button type="button" className="icon-button" aria-label={t('Previous report period')} onClick={() => shiftReportPeriod(-1)}><ChevronLeft size={18} /></button><strong>{reportRangeLabel}</strong><button type="button" className="icon-button" aria-label={t('Next report period')} onClick={() => shiftReportPeriod(1)}><ChevronRight size={18} /></button><input type="date" aria-label={t('Report period')} value={reportDate} onChange={(event) => { if (event.target.value) { setReportDate(event.target.value); setReportMonth(event.target.value.slice(0, 7)) } }} /></div>}<div className="report-downloads"><button type="button" className="primary-button" onClick={downloadReportPdf}><Download size={17} />{t('Download PDF')}</button><button type="button" className="primary-button" onClick={downloadReportExcel}><Download size={17} />{t('Download Excel')}</button><button type="button" className="primary-button" onClick={downloadReportCsv}><Download size={17} />{t('Download CSV')}</button><button type="button" className="primary-button" onClick={downloadReportExcelTable}><Download size={17} />{t('Download Excel table')}</button></div></div>{reportLoading && <p className="subheading">{t('Loading report...')}</p>}{reportError && <div className="form-message dashboard-message" role="status">{reportError}</div>}<div className="report-grid"><Metric label={t("Approved")} value={String(approved)} icon={Check} tone="green" caption={t('Selected period')} /><Metric label={t("Pending")} value={String(reportPending)} icon={Clock3} tone="amber" caption={t('Selected period')} /><Metric label={t("Rejected")} value={String(rejected)} icon={X} tone="red" caption={t('Selected period')} /></div><div className="monthly-request-list"><table className="report-booking-table"><caption className="visually-hidden">All bookings for {reportLabel}</caption><thead><tr><th>{t("Reserved day / studio")}</th><th>{t("Reserved time")}</th><th>{t("Program")}</th><th>{t("Requester")}</th><th>{t("Department")}</th><th>{t("Priority")}</th><th>{t("Urgency reason")}</th><th>{t("Director/Chief Editor / contact")}</th><th>{t("Guest details")}</th><th>{t("Interviewer / contact")}</th><th>{t("Production type")}</th><th>{t("Request created")}</th><th>{t("Status")}</th><th>{t("Approved by")}</th><th>{t("Reviewed at")}</th></tr></thead><tbody>{reportBookings.length ? reportBookings.map((booking) => <tr key={booking.id}><td><strong>{formatDate(booking.date)}</strong><small>{booking.studio || 'Studio not specified'}</small></td><td>{formatTime(booking.startTime)}{' - '}{formatTime(booking.endTime)}</td><td><strong>{booking.title}</strong></td><td><strong>{booking.requesterName || booking.requestedBy}</strong><small>{booking.requestedBy}</small><small>{booking.phoneNumber || ''}</small><small>{booking.requesterEmail || ''}</small></td><td>{booking.department}</td><td><span className={'priority-badge ' + booking.priority.toLowerCase()}>{t(booking.priority)}</span></td><td>{booking.urgencyReason || '?'}</td><td>{booking.responsiblePerson || '?'}<small>{booking.responsibleEmail || ''}</small><small>{booking.phoneNumber || ''}</small></td><td>{booking.guest || (booking.guestKnown === false ? 'Unknown' : '?')}<small>{booking.guestCount === undefined ? '' : 'Guests: ' + booking.guestCount}</small></td><td>{booking.presenterName || '?'}<small>{booking.presenterPhone || ''}</small></td><td>{booking.broadcastType || '?'}</td><td>{formatCreatedAt(booking.createdAt)}</td><td><span className={'status-badge ' + booking.status.toLowerCase()}>{t(booking.status)}</span></td><td>{booking.reviewedByName || booking.reviewedBy || '?'}</td><td>{booking.reviewedAt ? formatCreatedAt(booking.reviewedAt) : '?'}</td></tr>) : <tr><td colSpan={16}>{t('No bookings recorded for this period.')} {reportLabel}</td></tr>}</tbody></table></div></div> : <div className="schedule-list">{visibleBookings.length ? visibleBookings.map((booking) => <article className="schedule-item" key={`${active}-${booking.id}`}><div><strong>{booking.title}</strong><span>{booking.department} · {formatDate(booking.date)} · {formatTime(booking.startTime)}–{formatTime(booking.endTime)}</span></div><span className={`status-pill ${booking.status.toLowerCase()}`}>{t(booking.status)}</span></article>) : <p className="empty-state">{t("No reservations found.")}</p>}</div>}</section>}<div className="page-content">{message && <div className="form-message dashboard-message" role="status">{message}</div>}<div className="page-heading"><div><p className="eyebrow">{new Intl.DateTimeFormat(dateLocale(language), { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(new Date()).toUpperCase()}</p><h1>{active === 'Overview' ? `${t(new Date().getHours() < 12 ? 'Good morning' : new Date().getHours() < 18 ? 'Good afternoon' : 'Good evening')}, ${user.name.split(' ')[0]}` : t(active)}<span className="heading-dot">.</span></h1><p className="subheading">{t(isStudioAdminUser ? 'Review requests and manage studio availability.' : 'View your studio bookings and schedule.')}</p></div></div>{isStudioAdminUser && urgentPending.length > 0 && <div className="urgent-dashboard-alert" role="alert"><div><AlertTriangle size={20} /><strong>{urgentPending.length} {t('urgent request')}{urgentPending.length === 1 ? '' : 's'} {t('need priority review')}</strong><span>{t("Urgent requests still require manager approval.")}</span></div><button type="button" onClick={() => { setPriorityFilter('Urgent'); setStatusFilter('Pending'); setDateFilter('All'); setActive('Bookings') }}>{t("Review urgent requests")}</button></div>}{active === 'Overview' && <div className="overview-status-grid"><Metric label={t("Approved")} value={String(overviewApproved)} icon={Check} tone="green" caption={t(canViewAllBookings(user.role, user.permissions) ? 'All requests' : 'Your requests')} /><Metric label={t("Pending")} value={String(overviewPending)} icon={Clock3} tone="amber" caption={t(canViewAllBookings(user.role, user.permissions) ? 'All requests' : 'Your requests')} /><Metric label={t("Rejected")} value={String(overviewRejected)} icon={X} tone="red" caption={t(canViewAllBookings(user.role, user.permissions) ? 'All requests' : 'Your requests')} /></div>}{active === 'Overview' && <section className="daily-activity-panel"><div className="panel-header"><div><h2>{t("Daily booking activity")}</h2><p>{t("Pending requests created each day; approved and rejected decisions recorded that day.")}</p></div></div><div className="daily-totals" aria-label={t("Today's booking activity")}><div><strong>{todayActivity.pending}</strong><span>{t("Pending requests today")}</span></div><div><strong>{todayActivity.approved}</strong><span>{t("Approved today")}</span></div><div><strong>{todayActivity.rejected}</strong><span>{t("Rejected today")}</span></div></div><div className="daily-chart-toolbar"><span className="count-pill">{t("Last 7 days")}</span></div><div className="daily-chart" role="list" aria-label={t("Booking activity during the last seven days")}>{dailyActivity.map((day) => <div className="daily-chart-day" role="listitem" aria-label={`${formatDate(day.iso)}: ${day.pending} pending, ${day.approved} approved, ${day.rejected} rejected`} key={day.iso}><div className="daily-chart-bars" aria-hidden="true"><span className="daily-bar pending" style={{ height: day.pending ? `${Math.max(4, day.pending / maxDailyActivity * 100)}%` : '0%' }} /><span className="daily-bar approved" style={{ height: day.approved ? `${Math.max(4, day.approved / maxDailyActivity * 100)}%` : '0%' }} /><span className="daily-bar rejected" style={{ height: day.rejected ? `${Math.max(4, day.rejected / maxDailyActivity * 100)}%` : '0%' }} /></div><span className="daily-chart-label">{day.label}</span></div>)}</div><div className="daily-chart-legend"><span><i className="pending" />{t("Pending")}</span><span><i className="approved" />{t("Approved")}</span><span><i className="rejected" />{t("Rejected")}</span></div></section>}{active === 'Overview' && user.role === 'department_head' && <section className="panel overview-requests-panel"><div className="panel-header"><div><h2>{t("Your recent bookings")}</h2><p>{t("Edit your pending requests before they are reviewed.")}</p></div><button type="button" className="ghost-button compact-button" onClick={() => setActive('Bookings')}>{t("All bookings")}</button></div><div className="booking-table-wrap"><table className="booking-table overview-requests-table"><thead><tr><th>{t("Program")}</th><th>{t('Reserved day')}</th><th>{t("Reserved time")}</th><th>{t("Studio")}</th><th>{t("Status")}</th></tr></thead><tbody>{overviewBookings.slice(0, 6).length ? overviewBookings.slice(0, 6).map((booking) => <tr key={booking.id} tabIndex={0} onClick={() => setSelectedBooking(booking)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedBooking(booking) } }}><td><strong>{booking.title}</strong></td><td>{formatDate(booking.date)}</td><td>{formatTime(booking.startTime)}{' - '}{formatTime(booking.endTime)}</td><td>{booking.studio || '?'}</td><td><span className={'status-badge ' + booking.status.toLowerCase()}>{t(booking.status)}</span></td></tr>) : <tr><td colSpan={5}>{t("No booking requests yet.")}</td></tr>}</tbody></table></div></section>}{active === 'Overview' && <div className={'dashboard-grid'}><section className="panel approval-panel"><div className="panel-header"><div><h2>{t("How it works")}</h2><p>{t("Simple, auditable studio access")}</p></div></div><div className="steps"><div><b>01</b><span>{t("Users sign in with credentials issued by an administrator.")}</span></div><div><b>02</b><span>{t("Users submit booking requests with date and time.")}</span></div><div><b>03</b><span>{t("Administrators approve or reject from the queue.")}</span></div></div></section></div>}</div></section>{viewingUser && <UserDetailsModal user={viewingUser} onClose={() => setViewingUser(null)} />}{editingUser && <Modal title={t("Edit registered user")} onClose={() => setEditingUser(null)}><form className="booking-form" onSubmit={(event) => { event.preventDefault(); updateRegisteredUser(editingUser) }}><label>{t("Full name")}<input required value={editingUser.name} onChange={(event) => setEditingUser({ ...editingUser, name: event.target.value })} /></label><label>{t("Email address")}<input required type="email" value={editingUser.email} onChange={(event) => setEditingUser({ ...editingUser, email: event.target.value })} /></label><label>{t("Role")}<select value={editingUser.role} onChange={(event) => setEditingUser({ ...editingUser, role: event.target.value })}>{!roles.some((role) => role.key === editingUser.role) && <option value={editingUser.role}>{appRoleLabel(editingUser.role, roles)}</option>}{selectableRoles.map((role) => <option key={role.key} value={role.key}>{t(role.name)}</option>)}</select></label>{editingUser.role === 'department_head' && <label>{t("Department")}<select required value={editingUser.department ?? ''} onChange={(event) => setEditingUser({ ...editingUser, department: event.target.value })}><option value="">{t("Select a department")}</option>{editingUser.department && !departments.includes(editingUser.department) && <option value={editingUser.department}>{editingUser.department}</option>}{departments.map((department) => <option key={department} value={department}>{department}</option>)}</select></label>}<label>{t("Phone number")}<input required type="tel" inputMode="tel" pattern={ETHIOPIAN_PHONE_PATTERN} title={t("Enter a valid Ethiopian phone number with country code +251, for example +251 91 234 5678")} placeholder="+251 91 234 5678" value={editingUser.phoneNumber ?? ''} onChange={(event) => setEditingUser({ ...editingUser, phoneNumber: event.target.value })} onBlur={(event) => { const normalized = normalizeEthiopianPhone(event.currentTarget.value); if (normalized) setEditingUser((current) => current ? { ...current, phoneNumber: normalized } : current) }} /></label><div className="modal-actions"><button type="button" className="ghost-button" onClick={() => setEditingUser(null)}>{t("Cancel")}</button><button className="primary-button">{t("Save changes")}</button></div></form></Modal>}{showPassword && <Modal title={t("Change your password")} onClose={() => setShowPassword(false)}><form onSubmit={changePassword} className="booking-form"><label>{t("New password")}<input required minLength={8} type="password" autoComplete="new-password" value={passwordForm.password} onChange={(e) => setPasswordForm({ ...passwordForm, password: e.target.value })} /></label><label>{t("Confirm new password")}<input required minLength={8} type="password" autoComplete="new-password" value={passwordForm.confirm} onChange={(e) => setPasswordForm({ ...passwordForm, confirm: e.target.value })} /></label>{message && <div className="form-message" role="status">{message}</div>}<div className="modal-actions"><button type="button" className="ghost-button" onClick={() => setShowPassword(false)}>{t("Cancel")}</button><button className="primary-button">{t("Update password")}</button></div></form></Modal>}{resetTarget && <Modal title={t("Reset password")} eyebrow={t("ADMINISTRATION")} onClose={() => { setResetTarget(null); setResetPassword('') }}><form onSubmit={resetUserPassword} className="booking-form"><p className="muted-copy">{t("Set a new temporary password for")} <strong>{resetTarget.name}</strong>. {t("Their current sessions will be signed out.")}</p><label>{t("Temporary password")}<input type="password" minLength={8} placeholder={t("Leave blank to generate one")} value={resetPassword} onChange={(event) => setResetPassword(event.target.value)} /></label>{message && <div className="form-message" role="status">{message}</div>}<div className="modal-actions"><button type="button" className="ghost-button" onClick={() => { setResetTarget(null); setResetPassword('') }}>{t("Cancel")}</button><button className="primary-button">{t("Reset password")}</button></div></form></Modal>}{editingRole && <Modal title={t("Edit role")} eyebrow={t("ADMINISTRATION")} onClose={() => setEditingRole(null)}><form className="booking-form" onSubmit={updateRole}><label>{t("Role name")}<input value={editingRole.name} disabled /></label><PermissionPicker permissions={editingRole.permissions} disabled={editingProtectedRole} onChange={(permissions) => setEditingRole({ ...editingRole, permissions: permissionsWithManagementOverview(permissions, editingRole.managementPermissions) })} /><ManagementPicker permissions={editingRole.managementPermissions} disabled={editingProtectedRole} onChange={(nextPermissions) => setEditingRole({ ...editingRole, managementPermissions: nextPermissions, permissions: permissionsWithManagementOverview(editingRole.permissions, nextPermissions) })} /><FunctionalityPicker functionalities={editingRole.functionalities} disabled={editingProtectedRole} onChange={(functionalities) => setEditingRole({ ...editingRole, functionalities })} /><BookingColumnPicker columns={editingRole.bookingColumns} disabled={editingProtectedRole} onChange={(bookingColumns) => setEditingRole({ ...editingRole, bookingColumns })} />{message && <div className="form-message" role="status">{message}</div>}<div className="modal-actions"><button type="button" className="ghost-button" onClick={() => setEditingRole(null)}>{editingProtectedRole ? t("Close") : t("Cancel")}</button>{!editingProtectedRole && <button className="primary-button">{t("Save changes")}</button>}</div></form></Modal>}{selectedCalendarDate && <Modal title={selectedDateLabel} eyebrow={t("DAILY AVAILABILITY")} className="calendar-availability-modal" onClose={() => setSelectedCalendarDate(null)}><div className="calendar-availability-content"><p className="availability-hours">{t("Times shown in studio local time across the full day (00:00-24:00). Pending and approved bookings reserve their time.")}</p><div className="studio-availability-grid">{studioNames.map((studio) => { const reservations = selectedDayBookings.filter((booking) => booking.studio === studio && (booking.status === 'Pending' || booking.status === 'Approved' || booking.status === 'Maintenance')).sort((left, right) => (timeInMinutes(left.startTime) ?? 0) - (timeInMinutes(right.startTime) ?? 0)); const rejectedBookings = selectedDayBookings.filter((booking) => booking.studio === studio && booking.status === 'Rejected'); const freePeriods = getFreePeriods(calendarBookings, selectedCalendarDate, studio); return <section className={'studio-availability ' + getStudioColorClass(studio)} key={studio}><div className="studio-availability-heading"><h3>{studio}</h3><span>{reservations.length ? reservations.length + ' reserved' : 'Available all day'}</span></div>{reservations.length ? <div className="availability-reservations">{reservations.map((booking) => <article className={'availability-reservation ' + booking.status.toLowerCase() + ' ' + getStudioColorClass(booking.studio ?? '')} key={booking.id}><strong>{booking.startTime}-{booking.endTime}</strong><span>{booking.title}</span><small>{booking.status}</small></article>)}</div> : <p className="availability-empty">{t("No active reservations.")}</p>}<div className="availability-free-times"><strong>{t("Free times")}</strong>{freePeriods.length ? <ul>{freePeriods.map((period) => <li key={period.start}>{timeFromMinutes(period.start)}-{timeFromMinutes(period.end)}</li>)}</ul> : <p>{t("No free time remains.")}</p>}</div>{rejectedBookings.length > 0 && <p className="availability-rejected">{t("Rejected requests do not reserve time.")}</p>}</section>})}</div></div></Modal>}{(editingBooking || (showNew && canCreateBookings)) && <Modal title={t(editingBooking ? (isStudioAdminUser ? 'Reschedule program' : 'Edit booking details') : 'Create a booking request')} onClose={() => { setShowNew(false); setEditingBooking(null); setRescheduleReason(''); setBookingFormStep(1) }}><form ref={bookingFormRef} noValidate onSubmit={handleBookingFormSubmit} className="booking-form">{editingBooking && isStudioAdminUser ? <div className="form-section studio-reschedule-fields"><p className="form-section-title">{t("Reschedule program")}</p><div className="form-row"><label>{t("Start time")}<input required type="time" value={form.startTime} onChange={(event) => setForm({ ...form, startTime: event.target.value })} /></label><label>{t("End time")}<input required type="time" value={form.endTime} onChange={(event) => setForm({ ...form, endTime: event.target.value })} /></label></div><label>{t("Studio")}<select required value={form.studio} onChange={(event) => setForm({ ...form, studio: event.target.value })}>{studioNames.map((studio) => <option key={studio}>{studio}</option>)}</select></label><label>{t("Reason for rescheduling")}<textarea required maxLength={1000} rows={3} value={rescheduleReason} onChange={(event) => setRescheduleReason(event.target.value)} placeholder={t("Explain why this program needs to be rescheduled")} /></label>{message && <div className="form-message" role="status">{message}</div>}<div className="booking-wizard-actions"><button type="button" className="wizard-cancel-button" onClick={() => { setShowNew(false); setEditingBooking(null); setRescheduleReason(''); setBookingFormStep(1) }}>{t("Cancel")}</button><button type="submit" className="wizard-submit-button" onClick={(event) => { if (event.detail > 0) explicitBookingSubmitRef.current = true }} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') explicitBookingSubmitRef.current = true }}>{t("Reschedule booking")} <Check size={16} /></button></div></div> : <><div className="booking-wizard-progress" aria-label={t('Booking request steps')}>{['General', 'Participants', 'Production', 'Review'].map((step, index) => <div key={step} className={`booking-wizard-step ${bookingFormStep === index + 1 ? 'active' : ''} ${bookingFormStep > index + 1 ? 'complete' : ''}`} aria-current={bookingFormStep === index + 1 ? 'step' : undefined}><span>{bookingFormStep > index + 1 ? <Check size={14} /> : index + 1}</span><strong>{t(step)}</strong></div>)}</div><div className="form-section" hidden={bookingFormStep !== 1}><p className="form-section-title">{t("1. General Information")} <span>{t("(Required)")}</span></p><label>{t("Program title")}<input required placeholder={t("Discussion on Current Affairs with Amdom Gebreselassie")} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label><label>{t("Language")}<select required value={form.language} onChange={(e) => setForm({ ...form, language: e.target.value })}>{languages.map((item) => <option key={item}>{item}</option>)}</select></label><div className="form-row"><label>{t("Date")}<EthiopianDatePicker required value={form.date} onChange={(iso) => setForm({ ...form, date: iso })} /></label><label>{t("Start time")}<input required type="time" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} /></label><label>{t("End time")}<input required type="time" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} /></label></div><div className="form-row"><label>{t("Studio")}<select required value={form.studio} onChange={(e) => setForm({ ...form, studio: e.target.value })}>{studioNames.map((studio) => <option key={studio}>{studio}</option>)}</select></label><label>{t("Department")}<select value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })}>{departments.map((department) => <option key={department}>{department}</option>)}</select></label></div><div className="form-row"><label>{t("Director/Chief Editor")}<input required readOnly value={form.responsiblePerson} /></label><label>{t("Director/Chief Editor email (optional)")}<input type="email" autoComplete="email" value={form.responsibleEmail} onChange={(e) => setForm({ ...form, responsibleEmail: e.target.value })} /></label><label>{t("Phone number")}<input required type="tel" autoComplete="tel" inputMode="tel" pattern={ETHIOPIAN_PHONE_PATTERN} title={t("Enter a valid Ethiopian phone number with country code +251, for example +251 91 234 5678")} placeholder="+251 91 234 5678" value={form.phoneNumber} onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })} onBlur={(e) => { const normalized = normalizeEthiopianPhone(e.target.value); if (normalized) setForm((current) => ({ ...current, phoneNumber: normalized })) }} /></label></div></div><div className="form-section" hidden={bookingFormStep !== 2}><p className="form-section-title">{t("2. Participants' Information")}</p><div className="form-row"><label>{t("Guest status")}<select value={form.guestKnown ? 'known' : 'unknown'} onChange={(e) => setForm({ ...form, guestKnown: e.target.value === 'known', guest: e.target.value === 'known' ? form.guest : 'Unknown' })}><option value="unknown">{t("Unknown")}</option><option value="known">{t("Known")}</option></select></label>{form.guestKnown && <label>{t("Guest name")}<input required placeholder={t("Enter guest name")} value={form.guest === 'Unknown' ? '' : form.guest} onChange={(e) => setForm({ ...form, guest: e.target.value })} /></label>}<label>{t("Number of guests")}<input required inputMode="numeric" pattern="(0|[1-9][0-9]*)" maxLength={6} title={t("Enter a whole number with no decimals or leading zeros")} placeholder={t("e.g. 12")} value={form.guestCount} onChange={(e) => setForm({ ...form, guestCount: sanitizeGuestCount(e.target.value) })} /></label></div><div className="form-row"><label>{t("Interviewer")}<input placeholder={t("Mebratu Hailu")} value={form.presenterName} onChange={(e) => setForm({ ...form, presenterName: e.target.value })} /></label><label>{t("Interviewer's phone number")}<input type="tel" inputMode="tel" pattern={ETHIOPIAN_PHONE_PATTERN} title={t("Enter a valid Ethiopian phone number with country code +251, for example +251 91 234 5678")} placeholder="+251 91 234 5678" value={form.presenterPhone} onChange={(e) => setForm({ ...form, presenterPhone: e.target.value })} onBlur={(e) => { const normalized = normalizeEthiopianPhone(e.target.value); if (normalized) setForm((current) => ({ ...current, presenterPhone: normalized })) }} /></label></div></div><div className="form-section" hidden={bookingFormStep !== 3}><p className="form-section-title">{t("3. Production and Technical Requirements")}</p><div className="form-row"><label>{t("Production type")}<select value={form.broadcastType} onChange={(e) => setForm({ ...form, broadcastType: e.target.value })}>{productionTypes.map((productionType) => <option key={productionType} value={productionType}>{t(productionType)}</option>)}</select></label><label>{t("Priority")}<select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}><option value="Standard">{t("Standard")}</option><option value="Urgent">{t("Urgent")}</option></select></label></div>{form.priority === 'Urgent' && <label className="urgent-reason-field">{t("Reason for Urgency")}<textarea required maxLength={1000} rows={3} placeholder={t("Explain why immediate studio access is needed")} value={form.urgencyReason} onChange={(e) => setForm({ ...form, urgencyReason: e.target.value })} /></label>}</div><div className="form-section booking-review-section" hidden={bookingFormStep !== 4}><p className="form-section-title">{t("4. Review your booking request")}</p><p className="muted-copy booking-review-hint">{t("Check the details below, then send the booking request.")}</p><dl className="booking-detail-grid booking-review-grid"><div><dt>{t("Program title")}</dt><dd>{form.title || '—'}</dd></div><div><dt>{t("Language")}</dt><dd>{form.language || '—'}</dd></div><div><dt>{t("Department")}</dt><dd>{form.department || '—'}</dd></div><div><dt>{t("Studio")}</dt><dd>{form.studio || '—'}</dd></div><div><dt>{t("Date")}</dt><dd>{reviewDateLabel || '—'}</dd></div><div><dt>{t("Time")}</dt><dd><span>{reviewTimeLabel || '—'}</span><BookingLocalPeriodBadges periods={reviewDayPeriods} /><small className="booking-review-tz">{t("Ethiopian time")}</small></dd></div><div><dt>{t("Priority")}</dt><dd>{t(form.priority)}</dd></div><div><dt>{t("Guest status")}</dt><dd>{form.guestKnown ? t("Known") : t("Unknown")}{form.guestCount ? ` · ${t('Guests:')} ${form.guestCount}` : ''}</dd></div>{form.guestKnown && <div><dt>{t("Guest name")}</dt><dd>{form.guest || '—'}</dd></div>}<div><dt>{t("Interviewer / contact")}</dt><dd>{[form.presenterName, form.presenterPhone].filter(Boolean).join(' · ') || '—'}</dd></div><div><dt>{t("Production type")}</dt><dd>{t(form.broadcastType)}</dd></div>{form.equipment && <div><dt>{t("Equipment")}</dt><dd>{form.equipment}</dd></div>}{form.priority === 'Urgent' && <div><dt>{t("Reason for Urgency")}</dt><dd>{form.urgencyReason || '—'}</dd></div>}{form.notes && <div><dt>{t("Notes")}</dt><dd>{form.notes}</dd></div>}</dl></div>{message && <div className="form-message" role="status">{message}</div>}<div className="booking-wizard-actions">{bookingFormStep > 1 ? <button type="button" className="wizard-back-button" onClick={() => setBookingFormStep((step) => step - 1)}><ChevronLeft size={16} /> {t("Back")}</button> : <span />}<div><button type="button" className="wizard-cancel-button" onClick={() => { setShowNew(false); setEditingBooking(null); setRescheduleReason(''); setBookingFormStep(1) }}>{t("Cancel")}</button>{bookingFormStep < 4 ? <button type="button" className="wizard-next-button" onClick={advanceBookingStep}>{t("Next")} <ChevronRight size={16} /></button> : <button type="submit" className="wizard-submit-button" onClick={(event) => { if (event.detail > 0) explicitBookingSubmitRef.current = true }} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') explicitBookingSubmitRef.current = true }}>{t(editingBooking && isStudioAdminUser ? 'Confirm reschedule' : editingBooking ? 'Save changes' : 'Send booking request')} <Check size={16} /></button>}</div></div></> }</form></Modal>}{showUsers && <Modal title={t("Register a team member")} onClose={() => setShowUsers(false)}><form onSubmit={async (e) => { e.preventDefault(); setMessage(''); const formElement = e.currentTarget; const data = new FormData(formElement); try { const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'register', name: data.get('name'), username: data.get('username'), email: data.get('email'), password: data.get('password'), role: data.get('role'), phoneNumber: data.get('phoneNumber'), department: data.get('department') }) }); const result = await response.json().catch(() => ({})); if (!response.ok) { setMessage(result.message ?? `Unable to create login (${response.status})`); return } const createdUsername = String(data.get('username')); formElement.reset(); setNewUserRole('viewer'); setNewUserDepartment(''); showSuccess(`Login created for ${createdUsername}. They can sign in now.`); void refreshRegisteredUsers() } catch { setMessage('Unable to reach the server. Please try again.') } }} className="booking-form"><label>{t("Full name")}<input name="name" required /></label><label>{t("Username")}<input name="username" required minLength={3} /></label><label>{t("Email address")}<input name="email" required type="email" autoComplete="email" /></label><label>{t("Role")}<select name="role" value={newUserRole} onChange={(e) => { const role = e.target.value; setNewUserRole(role); if (role !== 'department_head') setNewUserDepartment('') }}>{selectableRoles.map((role) => <option key={role.key} value={role.key}>{t(role.name)}</option>)}</select></label><label>{t("Phone number")}<input name="phoneNumber" required type="tel" inputMode="tel" pattern={ETHIOPIAN_PHONE_PATTERN} title={t("Enter a valid Ethiopian phone number with country code +251, for example +251 91 234 5678")} placeholder="+251 91 234 5678" onBlur={(event) => { const normalized = normalizeEthiopianPhone(event.currentTarget.value); if (normalized) event.currentTarget.value = normalized }} /></label>{newUserRole === 'department_head' && <label>{t("Department")}<select name="department" required value={newUserDepartment} onChange={(e) => setNewUserDepartment(e.target.value)}><option value="">{t("Select a department")}</option>{departments.map((department) => <option key={department} value={department}>{department}</option>)}</select></label>}<label>{t("Temporary password")}<input name="password" required minLength={8} type="password" /></label>{message && <div className="form-message" role="status">{message}</div>}<div className="modal-actions"><button type="button" className="ghost-button" onClick={() => setShowUsers(false)}>{t("Cancel")}</button><button className="primary-button">{t("Create login")}</button></div></form></Modal>  }{selectedBooking && <BookingDetailsModal booking={selectedBooking} canReview={isStudioAdminUser} canEdit={isStudioAdminUser || (user.role === 'department_head' && selectedBooking.requestedBy === user.username && selectedBooking.status === 'Pending')} isStudioAdmin={isStudioAdminUser} onClose={() => setSelectedBooking(null)} onEdit={() => { setSelectedBooking(null); editBooking(selectedBooking) }} onReview={(status) => { void review(selectedBooking.id, status) }} />}{sessionCountdown !== null && user && <div className="modal-backdrop"><div className="booking-modal session-timeout-modal" role="alertdialog" aria-modal="true" aria-labelledby="session-timeout-title"><div className="modal-top"><h2 id="session-timeout-title">{t('Session expiring')}</h2></div><p>{t('You will be signed out in')} <strong>{sessionCountdown}s</strong>. {t('Stay signed in to continue working.')}</p><div className="modal-actions"><button type="button" className="secondary-button" onClick={() => { void logoutRef.current(); setSessionCountdown(null) }}>{t('Sign out now')}</button><button type="button" className="primary-button" onClick={() => { lastActivityRef.current = Date.now(); setSessionCountdown(null) }}>{t('Stay signed in')}</button></div></div></div>}</main>
}

function UserDetailsModal({ user, onClose }: { user: RegisteredUser; onClose: () => void }) {
  const { t } = useLanguage()
  const details = [
    { label: t('Full name'), value: user.name },
    { label: t('Username'), value: user.username },
    { label: t('Email address'), value: user.email },
    { label: t('Role'), value: t(user.roleLabel ?? appRoleLabel(user.role)) },
    { label: t('Department'), value: user.department },
    { label: t('Phone number'), value: user.phoneNumber },
    { label: t('Status'), value: t(user.status) },
  ].filter((detail) => detail.value)

  return <Modal title={user.name} eyebrow={t("USER DETAILS")} onClose={onClose}>
    <dl className="user-detail-list">{details.map(({ label, value }) => <div key={label}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>)}</dl>
    <div className="modal-actions">
      <button type="button" className="primary-button" onClick={onClose}>{t("Close")}</button>
    </div>
  </Modal>
}

function BookingDetailsModal({ booking, canReview, canEdit, isStudioAdmin, onClose, onEdit, onReview }: { booking: Booking; canReview: boolean; canEdit: boolean; isStudioAdmin: boolean; onClose: () => void; onEdit: () => void; onReview: (status: 'Approved' | 'Rejected') => void }) {
  const { language, t } = useLanguage()
  const date = dateOnlyInstant(booking.date)
  const requesterRole = booking.requesterRoleLabel || booking.requesterRole
  const details: { label: string; value: string }[] = [
    { label: t('Booking ID'), value: booking.id },
    { label: t('Program'), value: booking.title },
    { label: t('Department'), value: booking.department },
    { label: t('Language'), value: booking.language || '' },
    { label: t('Studio'), value: booking.studio || '' },
    { label: t('Date'), value: Number.isNaN(date.getTime()) ? booking.date : new Intl.DateTimeFormat(dateLocale(language), { dateStyle: 'full', timeZone: APP_TIME_ZONE }).format(date) },
    { label: t('Time'), value: `${booking.startTime}–${booking.endTime}` },
    { label: t('Status'), value: t(booking.status) },
    { label: t('Priority'), value: t(booking.priority) },
    { label: t('Urgency reason'), value: booking.urgencyReason || '' },
    { label: t('Requester'), value: booking.requesterName || booking.requestedBy },
    { label: t('Username'), value: booking.requestedBy },
    { label: t('Requester role'), value: requesterRole && !/unknown/i.test(requesterRole) ? t(requesterRole) : '' },
    { label: t(booking.status === 'Approved' ? 'Approved by' : 'Reviewed by'), value: booking.reviewedByName || booking.reviewedBy || '' },
    { label: t('Reviewed'), value: formatCreatedAt(booking.reviewedAt) },
    { label: t('Director/Chief Editor'), value: booking.responsiblePerson || '' },
    { label: t('Director/Chief Editor email'), value: booking.responsibleEmail || '' },
    { label: t('Phone number'), value: booking.phoneNumber || '' },
    { label: t('Guest'), value: booking.guest || (booking.guestKnown === undefined ? '' : t(booking.guestKnown ? 'Yes' : 'No')) },
    { label: t('Guest count'), value: booking.guestCount === undefined ? '' : String(booking.guestCount) },
    { label: t('Interviewer'), value: booking.presenterName || '' },
    { label: t('Interviewer phone'), value: booking.presenterPhone || '' },
    { label: t('Production type'), value: t(normalizeProductionType(booking.broadcastType)) },
    { label: t('Equipment'), value: booking.equipment || '' },
    { label: t('Notes'), value: booking.notes || '' },
    { label: t('Request created'), value: formatCreatedAt(booking.createdAt) },
  ].filter(({ value }) => value)

  return <Modal title={booking.title} onClose={onClose} className="booking-details-modal" eyebrow={t("BOOKING DETAILS")}>
    <dl className="booking-detail-grid">{details.map(({ label, value }) => <div key={label} className={label === 'Phone number' ? 'booking-phone-detail' : undefined}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <div className="booking-detail-actions">
      {(canReview || canEdit) && <>
        {canEdit && <button type="button" className="booking-action-button booking-action-reschedule" onClick={onEdit}><Pencil size={15} /> {t(isStudioAdmin ? "Reschedule booking" : "Edit booking details")}</button>}
        {canReview && booking.phoneNumber && <a className="booking-action-button booking-action-call" href={`tel:${booking.phoneNumber.replace(/[^\d+*#,;]/g, '')}`}><PhoneCall size={15} /> {t("Call requester")}</a>}
        {canReview && booking.status === 'Pending' && <>
          <button type="button" className="booking-action-button booking-action-approve" onClick={() => onReview('Approved')}><Check size={15} /> {t("Approve booking")}</button>
          <button type="button" className="booking-action-button booking-action-reject" onClick={() => onReview('Rejected')}><X size={15} /> {t("Reject booking")}</button>
        </>}
      </>}
      <button type="button" className="booking-action-button booking-action-close" onClick={onClose}>{t("Close")}</button>
    </div>
  </Modal>
}

function PermissionPicker({ permissions, onChange, disabled }: { permissions: AccessPermission[]; onChange: (permissions: AccessPermission[]) => void; disabled?: boolean }) {
  const { t } = useLanguage()
  return <fieldset className="permission-fieldset"><legend>{t("Dashboard access")}</legend><div className="permission-grid">{dashboardPermissions.map((permission) => <label key={permission.value} className="permission-option"><input type="checkbox" checked={permissions.includes(permission.value)} disabled={disabled} onChange={(event) => onChange(event.target.checked ? [...new Set([...permissions, permission.value])] : permissions.filter((item) => item !== permission.value))} /><span>{t(permission.label)}</span></label>)}</div></fieldset>
}

function ManagementPicker({ permissions, onChange, disabled }: { permissions: ManagementPermission[]; onChange: (permissions: ManagementPermission[]) => void; disabled?: boolean }) {
  const { t } = useLanguage()
  return <fieldset className="permission-fieldset"><legend>{t("Management access")}</legend><div className="permission-grid">{managementPermissions.map((permission) => <label key={permission.value} className="permission-option"><input type="checkbox" checked={permissions.includes(permission.value)} disabled={disabled} onChange={(event) => onChange(event.target.checked ? [...new Set([...permissions, permission.value])] : permissions.filter((item) => item !== permission.value))} /><span>{t(permission.label)}</span></label>)}</div></fieldset>
}

function FunctionalityPicker({ functionalities, onChange, disabled }: { functionalities: FunctionalityPermission[]; onChange: (functionalities: FunctionalityPermission[]) => void; disabled?: boolean }) {
  const { t } = useLanguage()
  return <fieldset className="permission-fieldset"><legend>{t("Functionality")}</legend><div className="permission-grid">{functionalityPermissions.map((permission) => <label key={permission.value} className="permission-option"><input type="checkbox" checked={functionalities.includes(permission.value)} disabled={disabled} onChange={(event) => onChange(event.target.checked ? [...new Set([...functionalities, permission.value])] : functionalities.filter((item) => item !== permission.value))} /><span>{t(permission.label)}</span></label>)}</div></fieldset>
}

function BookingColumnPicker({ columns, onChange, disabled }: { columns: BookingColumn[]; onChange: (columns: BookingColumn[]) => void; disabled?: boolean }) {
  const { t } = useLanguage()
  const allSelected = columns.length === bookingColumns.length
  return <fieldset className="permission-fieldset"><legend>{t("Bookings columns")}</legend><div className="permission-grid"><label className="permission-option"><input type="checkbox" checked={allSelected} disabled={disabled} onChange={(event) => onChange(event.target.checked ? [...allBookingColumns] : [])} /><span>{t("All columns")}</span></label>{bookingColumns.map((column) => <label key={column.value} className="permission-option"><input type="checkbox" checked={columns.includes(column.value)} disabled={disabled} onChange={(event) => onChange(event.target.checked ? [...new Set([...columns, column.value])] : columns.filter((item) => item !== column.value))} /><span>{t(column.label)}</span></label>)}</div></fieldset>
}

function Metric({ label, value, icon: Icon, tone, caption = 'Live workspace data' }: { label: string; value: string; icon: React.ElementType; tone: string; caption?: string }) { return <div className="metric-card"><div className={`metric-icon ${tone}`}><Icon size={18} /></div><div className="metric-copy"><span>{label}</span><strong>{value}</strong><small>{caption}</small></div></div> }
function Modal({ title, onClose, children, className = '', eyebrow = 'SECURE ACTION' }: { title: string; onClose: () => void; children: React.ReactNode; className?: string; eyebrow?: string }) { const { t } = useLanguage(); return <div className="modal-backdrop" onClick={onClose}><div className={`booking-modal ${className}`} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}><div className="modal-top"><div><p className="eyebrow">{t(eyebrow)}</p><h2>{title}</h2></div><button className="icon-button" onClick={onClose} aria-label={t("Close")}><X size={18} /></button></div>{children}</div></div> }

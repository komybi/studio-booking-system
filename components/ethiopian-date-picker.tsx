'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import {
  ETHIOPIAN_MONTH_NAMES,
  ETHIOPIAN_MONTH_NAMES_AMHARIC,
  ethiopianMonthLength,
  ethiopianToGregorianIso,
  formatEthiopianDate,
  getTodayIso,
  gregorianIsoToEthiopian,
} from '@/lib/ethiopicCalendar'
import { useLanguage } from '@/lib/i18n'

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

type EthiopianDatePickerProps = {
  value: string
  onChange: (iso: string) => void
  name?: string
  required?: boolean
}

function initialView(value: string) {
  const date = gregorianIsoToEthiopian(value || getTodayIso())
  return date ? { year: date.year, month: date.month } : { year: 2019, month: 1 }
}

export default function EthiopianDatePicker({ value, onChange, name = 'date', required = false }: EthiopianDatePickerProps) {
  const { language, t } = useLanguage()
  const [open, setOpen] = useState(false)
  const [todayIso, setTodayIso] = useState('')
  const [view, setView] = useState(() => initialView(value))
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const iso = getTodayIso()
    setTodayIso(iso)
    if (!value) setView(initialView(iso))
  }, [value])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const days = useMemo(() => {
    const firstIso = ethiopianToGregorianIso(view.year, view.month, 1)
    const leadingBlanks = firstIso ? new Date(`${firstIso}T12:00:00Z`).getUTCDay() : 0
    const length = ethiopianMonthLength(view.year, view.month)
    return [
      ...Array.from({ length: leadingBlanks }, () => null),
      ...Array.from({ length }, (_, index) => index + 1),
    ] as (number | null)[]
  }, [view])

  const minIso = value && todayIso && value < todayIso ? value : todayIso
  const minEthiopian = minIso ? gregorianIsoToEthiopian(minIso) : null
  const viewIndex = view.year * 13 + view.month - 1
  const minIndex = minEthiopian ? minEthiopian.year * 13 + minEthiopian.month - 1 : Number.NEGATIVE_INFINITY
  const canGoPrevious = viewIndex > minIndex
  const monthNames = language === 'am' ? ETHIOPIAN_MONTH_NAMES_AMHARIC : ETHIOPIAN_MONTH_NAMES

  function shiftMonth(delta: number) {
    setView((current) => {
      const index = current.year * 13 + current.month - 1 + delta
      const year = Math.floor(index / 13)
      if (year < 1) return current
      return { year, month: (index % 13) + 1 }
    })
  }

  function goToToday() {
    const today = gregorianIsoToEthiopian(todayIso || getTodayIso())
    if (today) setView({ year: today.year, month: today.month })
  }

  function selectDay(day: number) {
    const iso = ethiopianToGregorianIso(view.year, view.month, day)
    if (!iso || (todayIso && iso < todayIso && iso !== value)) return
    onChange(iso)
    setOpen(false)
  }

  return (
    <div className="eth-date-field" ref={rootRef}>
      <div className="eth-date-control">
        <CalendarDays size={14} aria-hidden="true" />
        <input
          required={required}
          readOnly
          name={`${name}-display`}
          value={value ? formatEthiopianDate(value, { language }) : ''}
          placeholder={t('Select Ethiopian date')}
          aria-label={t('Booking date in the Ethiopian calendar')}
          onClick={() => setOpen((current) => !current)}
        />
      </div>
      <input type="hidden" name={name} value={value} />

      {open && (
        <div className="eth-date-popover" role="dialog" aria-label={t('Choose a date in the Ethiopian calendar')}>
          <div className="eth-date-header">
            <button type="button" className="eth-date-nav" aria-label={t('Previous Ethiopian month')} disabled={!canGoPrevious} onClick={() => shiftMonth(-1)}>
              <ChevronLeft size={16} />
            </button>
            <div className="eth-date-title">
              <strong>{monthNames[view.month - 1]} {view.year}</strong>
              <span>{t('Ethiopian calendar')}</span>
            </div>
            <button type="button" className="eth-date-nav" aria-label={t('Next Ethiopian month')} onClick={() => shiftMonth(1)}>
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="eth-date-weekdays">
            {WEEKDAYS.map((weekday) => <span key={weekday}>{t(weekday).slice(0, 1)}</span>)}
          </div>
          <div className="eth-date-grid">
            {days.map((day, index) => {
              if (day === null) return <span className="eth-date-blank" key={`blank-${index}`} />
              const iso = ethiopianToGregorianIso(view.year, view.month, day)
              const isPast = Boolean(todayIso && iso && iso < todayIso)
              const disabled = !iso || (isPast && iso !== value)
              return (
                <button
                  type="button"
                  key={day}
                  className={`eth-date-day${iso === value ? ' selected' : ''}${iso === todayIso ? ' today' : ''}`}
                  disabled={disabled}
                  aria-label={iso ? `${day} ${monthNames[view.month - 1]} ${view.year}` : undefined}
                  onClick={() => selectDay(day)}
                >
                  {day}
                </button>
              )
            })}
          </div>

          <div className="eth-date-footer">
            <button type="button" className="eth-date-today" onClick={goToToday}>{t('Today')}</button>
            <span>{value ? `${t('Gregorian:')} ${value}` : t('Past dates are not available')}</span>
          </div>
        </div>
      )}
    </div>
  )
}

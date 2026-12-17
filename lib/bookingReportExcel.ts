/**
 * Minimal, dependency-free .xlsx writer for booking reports.
 * Generates a standard OOXML workbook with inline string cells.
 */

import { normalizeProductionType } from '@/lib/productionTypes'
import { APP_TIME_ZONE } from '@/lib/ethiopicCalendar'

type ReportBooking = {
  id: string
  title: string
  department: string
  language?: string
  date: string
  startTime: string
  endTime: string
  studio?: string
  priority: string
  urgencyReason?: string
  status: string
  requestedBy: string
  requesterName?: string
  requesterEmail?: string
  phoneNumber?: string
  responsiblePerson?: string
  responsibleEmail?: string
  guest?: string
  guestCount?: number
  presenterName?: string
  presenterPhone?: string
  broadcastType?: string
  equipment?: string
  notes?: string
  createdAt?: string | Date
  reviewedBy?: string
  reviewedByName?: string
  reviewedAt?: string | Date
}

export type BookingReportData = {
  periodLabel: string
  periodKey: string
  bookings: ReportBooking[]
  counts: { approved: number; pending: number; rejected: number }
}

const columns: { label: string; value: (booking: ReportBooking) => string | number }[] = [
  { label: 'Program', value: (booking) => booking.title },
  { label: 'Requester', value: (booking) => booking.requesterName || booking.requestedBy },
  { label: 'Username', value: (booking) => booking.requestedBy },
  { label: 'Email', value: (booking) => booking.requesterEmail || '' },
  { label: 'Department', value: (booking) => booking.department },
  { label: 'Language', value: (booking) => booking.language || '' },
  { label: 'Studio', value: (booking) => booking.studio || '' },
  { label: 'Date', value: (booking) => booking.date },
  { label: 'Start time', value: (booking) => booking.startTime },
  { label: 'End time', value: (booking) => booking.endTime },
  { label: 'Priority', value: (booking) => booking.priority },
  { label: 'Urgency reason', value: (booking) => booking.urgencyReason || '' },
  { label: 'Director/Chief Editor', value: (booking) => booking.responsiblePerson || '' },
  { label: 'Director/Chief Editor email', value: (booking) => booking.responsibleEmail || '' },
  { label: 'Phone', value: (booking) => booking.phoneNumber || '' },
  { label: 'Guest', value: (booking) => booking.guest || '' },
  { label: 'Guest count', value: (booking) => booking.guestCount ?? '' },
  { label: 'Interviewer', value: (booking) => booking.presenterName || '' },
  { label: 'Interviewer phone', value: (booking) => booking.presenterPhone || '' },
  { label: 'Production type', value: (booking) => normalizeProductionType(booking.broadcastType) },
  { label: 'Equipment', value: (booking) => booking.equipment || '' },
  { label: 'Notes', value: (booking) => booking.notes || '' },
  { label: 'Status', value: (booking) => booking.status },
  { label: 'Approved by', value: (booking) => booking.reviewedByName || booking.reviewedBy || '' },
  { label: 'Reviewed at', value: (booking) => (booking.reviewedAt ? new Date(booking.reviewedAt).toLocaleString(undefined, { timeZone: APP_TIME_ZONE }) : '') },
  { label: 'Request created', value: (booking) => (booking.createdAt ? new Date(booking.createdAt).toLocaleString(undefined, { timeZone: APP_TIME_ZONE }) : '') },
]

function xmlEscape(value: string) {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function columnName(index: number) {
  let name = ''
  let value = index + 1
  while (value > 0) {
    const remainder = (value - 1) % 26
    name = String.fromCharCode(65 + remainder) + name
    value = Math.floor((value - 1) / 26)
  }
  return name
}

function cell(reference: string, value: string | number) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `<c r="${reference}"><v>${value}</v></c>`
  }
  return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(String(value))}</t></is></c>`
}

function sheetXml(data: BookingReportData) {
  const rows: string[] = []
  const addRow = (index: number, values: (string | number)[]) => {
    const cells = values.map((value, columnIndex) => cell(`${columnName(columnIndex)}${index}`, value)).join('')
    rows.push(`<row r="${index}">${cells}</row>`)
  }

  addRow(1, ['Studio Booking System'])
  addRow(2, [`${data.periodLabel} report`])
  addRow(3, ['Approved', data.counts.approved, 'Pending', data.counts.pending, 'Rejected', data.counts.rejected, 'Total', data.bookings.length])
  addRow(4, [])
  addRow(5, columns.map((column) => column.label))
  data.bookings.forEach((booking, index) => addRow(index + 6, columns.map((column) => column.value(booking))))
  if (!data.bookings.length) addRow(6, ['No bookings recorded for this period.'])

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows.join('')}</sheetData></worksheet>`
}

const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`

const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`

const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Bookings" sheetId="1" r:id="rId1"/></sheets></workbook>`

const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`

const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`

const crcTable = (() => {
  const table = new Uint32Array(256)
  for (let index = 0; index < 256; index += 1) {
    let value = index
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    table[index] = value >>> 0
  }
  return table
})()

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function zip(entries: { name: string; content: string }[]) {
  const localParts: Uint8Array[] = []
  const centralParts: Uint8Array[] = []
  const encoder = new TextEncoder()
  const now = new Date()
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2)
  const dosDate = ((Math.max(1980, now.getFullYear()) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()
  let offset = 0

  for (const entry of entries) {
    const name = encoder.encode(entry.name)
    const data = encoder.encode(entry.content)
    const checksum = crc32(data)

    const local = new Uint8Array(30 + name.length)
    const localView = new DataView(local.buffer)
    localView.setUint32(0, 0x04034b50, true)
    localView.setUint16(4, 20, true)
    localView.setUint16(6, 0x0800, true)
    localView.setUint16(8, 0, true)
    localView.setUint16(10, dosTime, true)
    localView.setUint16(12, dosDate, true)
    localView.setUint32(14, checksum, true)
    localView.setUint32(18, data.length, true)
    localView.setUint32(22, data.length, true)
    localView.setUint16(26, name.length, true)
    localView.setUint16(28, 0, true)
    local.set(name, 30)
    localParts.push(local, data)

    const central = new Uint8Array(46 + name.length)
    const centralView = new DataView(central.buffer)
    centralView.setUint32(0, 0x02014b50, true)
    centralView.setUint16(4, 20, true)
    centralView.setUint16(6, 20, true)
    centralView.setUint16(8, 0x0800, true)
    centralView.setUint16(10, 0, true)
    centralView.setUint16(12, dosTime, true)
    centralView.setUint16(14, dosDate, true)
    centralView.setUint32(16, checksum, true)
    centralView.setUint32(20, data.length, true)
    centralView.setUint32(24, data.length, true)
    centralView.setUint16(28, name.length, true)
    centralView.setUint16(30, 0, true)
    centralView.setUint16(32, 0, true)
    centralView.setUint16(34, 0, true)
    centralView.setUint16(36, 0, true)
    centralView.setUint32(38, 0, true)
    centralView.setUint32(42, offset, true)
    central.set(name, 46)
    centralParts.push(central)
    offset += local.length + data.length
  }

  const centralSize = centralParts.reduce((total, part) => total + part.length, 0)
  const end = new Uint8Array(22)
  const endView = new DataView(end.buffer)
  endView.setUint32(0, 0x06054b50, true)
  endView.setUint16(4, 0, true)
  endView.setUint16(6, 0, true)
  endView.setUint16(8, entries.length, true)
  endView.setUint16(10, entries.length, true)
  endView.setUint32(12, centralSize, true)
  endView.setUint32(16, offset, true)
  endView.setUint16(20, 0, true)

  return new Blob([...localParts, ...centralParts, end], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
}

export function buildBookingReportWorkbook(data: BookingReportData) {
  return zip([
    { name: '[Content_Types].xml', content: contentTypesXml },
    { name: '_rels/.rels', content: rootRelsXml },
    { name: 'xl/workbook.xml', content: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', content: workbookRelsXml },
    { name: 'xl/styles.xml', content: stylesXml },
    { name: 'xl/worksheets/sheet1.xml', content: sheetXml(data) },
  ])
}

export function buildBookingReportCsv(data: BookingReportData) {
  const escape = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`
  const rows = [
    // Excel only honours the regional list separator unless this hint is present.
    'sep=,',
    columns.map((column) => escape(column.label)).join(','),
    ...data.bookings.map((booking) => columns.map((column) => escape(column.value(booking))).join(',')),
  ]
  return `\uFEFF${rows.join('\r\n')}`
}

/** Excel opens this directly as a formatted table, even where CSV file associations are broken. */
export function buildBookingReportExcelTable(data: BookingReportData) {
  const escape = (value: string | number) => String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
  const headers = columns.map((column) => `<th>${escape(column.label)}</th>`).join('')
  const rows = data.bookings.map((booking) =>
    `<tr>${columns.map((column) => `<td>${escape(column.value(booking))}</td>`).join('')}</tr>`,
  ).join('')
  const empty = '<tr><td colspan="' + columns.length + '">No bookings recorded for this period.</td></tr>'
  return `\uFEFF<!DOCTYPE html><html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"><title>${escape(data.periodLabel)} report</title><style>table{border-collapse:collapse;width:100%}th,td{border:1px solid #767676;padding:6px 8px;text-align:left;vertical-align:top}th{background:#e8eef5;font-weight:bold}td{mso-number-format:'\\@'}</style></head><body><table><thead><tr>${headers}</tr></thead><tbody>${rows || empty}</tbody></table></body></html>`
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.style.display = 'none'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  // Revoking immediately can cancel the download in some browsers, leaving a
  // broken file that Windows may try to open with a media app.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

function reportFileKey(periodKey: string) {
  return periodKey.replace(/[^a-zA-Z0-9-_]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') || 'report'
}

export function downloadBookingReportXlsx(data: BookingReportData) {
  triggerDownload(
    buildBookingReportWorkbook(data),
    `studio-bookings-${reportFileKey(data.periodKey)}.xlsx`,
  )
}

export function downloadBookingReportCsv(data: BookingReportData) {
  triggerDownload(
    new Blob([buildBookingReportCsv(data)], { type: 'text/csv;charset=utf-8' }),
    `studio-bookings-${reportFileKey(data.periodKey)}.csv`,
  )
}

export function downloadBookingReportExcelTable(data: BookingReportData) {
  triggerDownload(
    new Blob([buildBookingReportExcelTable(data)], { type: 'application/vnd.ms-excel;charset=utf-8' }),
    `studio-bookings-${reportFileKey(data.periodKey)}.xls`,
  )
}

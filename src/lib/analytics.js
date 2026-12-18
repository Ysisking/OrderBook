// =====================================================================
// Perhitungan laporan (murni, tanpa efek samping) — dipakai Beranda,
// Dashboard, dan Data Analyst. Semua input adalah array baris Supabase.
// =====================================================================
import { addDays, addMonths, eachDayOfInterval, endOfMonth, startOfMonth, format } from 'date-fns'
import { id as localeId } from 'date-fns/locale'
import { daysUntil, monthKey, dateKey, toDate, normalizePhone, titleCase } from './format'
import { ACTIVE_STATUSES } from './constants'

export const isDone = (o) => o.status === 'selesai'
export const isActive = (o) => ACTIVE_STATUSES.includes(o.status)
export const sumPrice = (list) => list.reduce((s, o) => s + (Number(o.price) || 0), 0)

/**
 * Tanggal selesai yang diakui untuk laporan: done_date (bisa diatur pengguna, mis. untuk order lama),
 * kalau kosong pakai tanggal status diubah menjadi Sudah Selesai (completed_at).
 */
export const doneDateOf = (o) => (o.done_date ? o.done_date : o.completed_at ? dateKey(o.completed_at) : null)

/** Pendapatan diakui pada tanggal selesai (doneDateOf). */
export const completedIn = (orders, period) =>
  orders.filter((o) => isDone(o) && doneDateOf(o) && (period === 'all' || doneDateOf(o).slice(0, 7) === period))

/** Tanggal transaksi order (kolom order_date); fallback ke tanggal dibuat untuk data lama. */
export const orderDateOf = (o) => o.order_date || dateKey(o.created_at)
/** Urutan kronologis order: tanggal transaksi, lalu waktu dibuat. */
export const orderTimeKey = (o) => `${orderDateOf(o)}|${o.created_at}`

export const createdIn = (orders, period) =>
  orders.filter((o) => period === 'all' || orderDateOf(o).slice(0, 7) === period)

export const completedOn = (orders, day) => orders.filter((o) => isDone(o) && doneDateOf(o) === day)
export const createdOn = (orders, day) => orders.filter((o) => orderDateOf(o) === day)

export function deadlineState(order, warnDays = 3) {
  if (isDone(order)) return 'done'
  const n = daysUntil(order.deadline)
  if (n === null) return 'ok'
  if (n < 0) return 'overdue'
  if (n <= warnDays) return 'soon'
  return 'ok'
}

export const customerKey = (row) => normalizePhone(row.phone) || `nama:${(row.customer_name || '').trim().toLowerCase()}`

/** Daftar pelanggan unik dari order (dikenali dari nomor HP yang dinormalisasi). */
export function customersFromOrders(orders) {
  const map = new Map()
  const sorted = [...orders].sort((a, b) => orderTimeKey(a).localeCompare(orderTimeKey(b)))
  for (const o of sorted) {
    const key = customerKey(o)
    if (!key || key === 'nama:') continue
    const c = map.get(key) || { key, name: '', phone: o.phone, orders: 0, completed: 0, spent: 0, lastOrder: null }
    if (o.customer_name?.trim()) c.name = o.customer_name.trim()
    c.phone = o.phone || c.phone
    c.orders += 1
    if (isDone(o)) {
      c.completed += 1
      c.spent += Number(o.price) || 0
    }
    c.lastOrder = orderDateOf(o)
    map.set(key, c)
  }
  return [...map.values()]
}

export const repeatCustomers = (orders, min = 2) =>
  customersFromOrders(orders)
    .filter((c) => c.orders >= min)
    .sort((a, b) => b.orders - a.orders || b.spent - a.spent)

/**
 * Kepuasan pelanggan = rata-rata rating ulasan (1–5).
 * Skor loyalitas (1–10) dari Performa Pelanggan dipakai sebagai pembanding & tie-break.
 */
export function satisfactionRanking(testimonials, reviews, customers = []) {
  const names = new Map(customers.map((c) => [c.key, c.name]))
  const map = new Map()
  const get = (row) => {
    const key = customerKey(row)
    if (!map.has(key)) {
      map.set(key, { key, name: row.customer_name?.trim() || names.get(key) || '', phone: row.phone, ratingSum: 0, ratingN: 0, loyaltySum: 0, loyaltyN: 0 })
    }
    const e = map.get(key)
    if (!e.name && row.customer_name?.trim()) e.name = row.customer_name.trim()
    return e
  }
  for (const t of testimonials) {
    const e = get(t)
    e.ratingSum += t.rating
    e.ratingN += 1
  }
  for (const r of reviews) {
    const e = get(r)
    e.loyaltySum += r.loyalty_score
    e.loyaltyN += 1
  }
  return [...map.values()]
    .map((e) => ({
      ...e,
      rating: e.ratingN ? e.ratingSum / e.ratingN : null,
      loyalty: e.loyaltyN ? e.loyaltySum / e.loyaltyN : null,
    }))
    .filter((e) => e.rating !== null || e.loyalty !== null)
    .sort(
      (a, b) =>
        (b.rating ?? 0) - (a.rating ?? 0) ||
        (b.loyalty ?? 0) - (a.loyalty ?? 0) ||
        b.ratingN + b.loyaltyN - (a.ratingN + a.loyaltyN),
    )
}

export function regionCounts(orders) {
  const map = new Map()
  for (const o of orders) {
    const r = titleCase(o.region || '') || 'Tanpa Region'
    map.set(r, (map.get(r) || 0) + 1)
  }
  return [...map.entries()].map(([region, count]) => ({ region, count })).sort((a, b) => b.count - a.count)
}

export function countByLevel(orders, levels) {
  const counts = Object.fromEntries(levels.map((l) => [l.value, 0]))
  let other = 0
  for (const o of orders) {
    if (o.level in counts) counts[o.level] += 1
    else other += 1
  }
  const rows = levels.map((l) => ({ level: l.label, value: l.value, count: counts[l.value] }))
  if (other) rows.push({ level: 'Lainnya', value: '_other', count: other })
  return rows
}

export function sentimentCounts(testimonials) {
  const c = { positif: 0, netral: 0, negatif: 0 }
  for (const t of testimonials) c[t.sentiment] = (c[t.sentiment] || 0) + 1
  return c
}

export const testimonialsIn = (list, period) =>
  list.filter((t) => period === 'all' || monthKey(t.review_date) === period)

/** Seri bulanan untuk N bulan terakhir (pendapatan & jumlah order selesai). */
export function monthlySeries(orders, months = 12, end = new Date()) {
  const rows = []
  for (let i = months - 1; i >= 0; i--) {
    const m = addMonths(startOfMonth(end), -i)
    const key = monthKey(m)
    const done = completedIn(orders, key)
    rows.push({
      key,
      label: format(m, 'MMM yy', { locale: localeId }),
      income: sumPrice(done),
      completed: done.length,
      incoming: createdIn(orders, key).length,
    })
  }
  return rows
}

/** Seri harian untuk satu bulan (yyyy-MM). */
export function dailySeries(orders, period = monthKey()) {
  const start = toDate(period + '-01')
  const days = eachDayOfInterval({ start, end: endOfMonth(start) })
  const today = dateKey()
  return days
    .filter((d) => dateKey(d) <= today || monthKey(d) !== monthKey())
    .map((d) => {
      const key = dateKey(d)
      const done = completedOn(orders, key)
      return { key, label: format(d, 'd'), income: sumPrice(done), completed: done.length, incoming: createdOn(orders, key).length }
    })
}

/**
 * Peta kendali I-MR (Individuals – Moving Range) untuk pendapatan harian.
 *
 * Data dasar (baseline) = pendapatan per hari selama `window` hari LENGKAP terakhir (tidak termasuk
 * hari ini yang masih berjalan), dimulai paling awal dari hari pertama ada data order.
 *   GT  = rata-rata x̄
 *   MR̃  = median |x_i − x_(i−1)|      (median rentang bergerak)
 *   σ̂   = MR̃ / 0,954                (cadangan bila MR̃ = 0: MR̄ / 1,128)
 *   BKA = x̄ + 3σ̂ ;  BKB = max(0, x̄ − 3σ̂)
 * Batas direvisi: hari yang keluar batas dikeluarkan dari data dasar lalu batas dihitung ulang,
 * supaya satu-dua hari ekstrem tidak melebarkan batas dan menyembunyikan hari ekstrem lain.
 * Nilai di atas BKA = jauh lebih tinggi dari biasanya, di bawah BKB = jauh lebih rendah.
 */
export function controlLimits(orders, { today = dateKey(), window = 30, minPoints = 7 } = {}) {
  const firstDay = firstDataDay(orders)
  if (!firstDay) return { ok: false, reason: 'Belum ada data order.' }
  const end = addDays(toDate(today), -1)
  let start = addDays(end, -(window - 1))
  if (toDate(firstDay) > start) start = toDate(firstDay)
  if (start > end) return { ok: false, reason: 'Butuh minimal 1 hari penuh data sebelum hari ini.' }
  const days = eachDayOfInterval({ start, end })
  const values = days.map((d) => sumPrice(completedOn(orders, dateKey(d))))
  return { ...imrLimits(values, { minPoints, unit: 'hari' }), from: dateKey(start), to: dateKey(end), unit: 'hari' }
}

/**
 * Peta kendali I-MR untuk pendapatan BULANAN: data dasar = `window` bulan penuh terakhir
 * (bulan berjalan tidak ikut), dimulai paling awal dari bulan pertama ada data order.
 */
export function monthlyControlLimits(orders, { today = dateKey(), window = 12, minPoints = 5 } = {}) {
  const firstDay = firstDataDay(orders)
  if (!firstDay) return { ok: false, reason: 'Belum ada data order.' }
  const endM = addMonths(startOfMonth(toDate(today)), -1)
  let startM = addMonths(endM, -(window - 1))
  const firstM = startOfMonth(toDate(firstDay))
  if (firstM > startM) startM = firstM
  if (startM > endM) return { ok: false, n: 0, reason: `Batas kendali bulanan butuh minimal ${minPoints} bulan penuh data (belum ada bulan yang selesai).` }
  const keys = []
  for (let m = startM; m <= endM; m = addMonths(m, 1)) keys.push(monthKey(m))
  const values = keys.map((k) => sumPrice(completedIn(orders, k)))
  return { ...imrLimits(values, { minPoints, unit: 'bulan' }), from: keys[0], to: keys[keys.length - 1], unit: 'bulan' }
}

/** Hari pertama ada data (tanggal transaksi atau tanggal selesai paling awal). */
function firstDataDay(orders) {
  return orders.reduce((min, o) => {
    const d = [orderDateOf(o), doneDateOf(o)].filter(Boolean).sort()[0]
    return d && (!min || d < min) ? d : min
  }, null)
}

/**
 * Inti perhitungan I-MR (murni). Batas kendali revisi (praktik SPC Fase I): titik di luar batas
 * dianggap punya penyebab khusus, dikeluarkan dari data dasar, lalu batas dihitung ulang —
 * maksimal 5 putaran, sisa data ≥ minPoints.
 */
export function imrLimits(values, { minPoints = 7, unit = 'hari' } = {}) {
  const n = values.length
  if (n < minPoints) return { ok: false, n, reason: `Batas kendali butuh minimal ${minPoints} ${unit} penuh data (baru ${n} ${unit}).` }
  // σ̂ dari MEDIAN rentang bergerak (Wheeler): σ̂ = MR̃ / 0,954. Median tidak ikut membengkak oleh
  // satu-dua lonjakan, sehingga hari/bulan ekstrem tetap tertangkap meski datanya sedikit.
  // Bila median 0 (mis. banyak nilai kembar berurutan), pakai rata-rata rentang bergerak: σ̂ = MR̄ / 1,128.
  const stats = (xs) => {
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length
    const mrs = xs.slice(1).map((v, i) => Math.abs(v - xs[i]))
    const mrBar = mrs.reduce((a, b) => a + b, 0) / mrs.length
    const sorted = [...mrs].sort((a, b) => a - b)
    const mid = sorted.length >> 1
    const mrMedian = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
    const useMedian = mrMedian > 0
    const sigma = useMedian ? mrMedian / 0.954 : mrBar / 1.128
    return { mean, mrBar, mrMedian, method: useMedian ? 'median' : 'mean', sigma, ucl: mean + 3 * sigma, rawLcl: mean - 3 * sigma }
  }
  let kept = values
  let st = stats(kept)
  for (let round = 0; round < 5 && st.sigma > 0; round++) {
    const next = kept.filter((v) => v <= st.ucl && v >= st.rawLcl)
    if (next.length === kept.length || next.length < minPoints) break
    const nextSt = stats(next)
    if (!(nextSt.sigma > 0)) break // revisi yang menghapus seluruh variasi tidak dipakai
    kept = next
    st = nextSt
  }
  if (!(st.sigma > 0)) return { ok: false, n, mean: st.mean, reason: `Pendapatan per ${unit} belum bervariasi, batas kendali belum bisa dihitung.` }
  return {
    ok: true,
    n,
    used: kept.length,
    excluded: n - kept.length,
    mean: st.mean,
    mrBar: st.mrBar,
    mrMedian: st.mrMedian,
    method: st.method,
    sigma: st.sigma,
    ucl: st.ucl,
    lcl: Math.max(0, st.rawLcl),
    lclClipped: st.rawLcl <= 0,
  }
}

/** Zona tiap titik terhadap batas kendali: 'above' | 'below' | 'within'. */
export function controlZone(value, limits) {
  if (!limits?.ok) return 'within'
  if (value > limits.ucl) return 'above'
  if (!limits.lclClipped && value < limits.lcl) return 'below'
  return 'within'
}

/** Apakah order selesai masih boleh dipulihkan ke On Progress. */
export function restoreInfo(order, settings) {
  const windowDays = settings?.restore_window_days ?? 30
  const done = toDate(order.completed_at)
  if (!done) return { allowed: true, daysLeft: windowDays, override: false }
  const age = (Date.now() - done.getTime()) / 86400000
  const daysLeft = Math.ceil(windowDays - age)
  const withinWindow = age <= windowDays
  return {
    allowed: withinWindow || Boolean(settings?.allow_restore_after_window),
    daysLeft: Math.max(0, daysLeft),
    override: !withinWindow && Boolean(settings?.allow_restore_after_window),
  }
}

export const pctChange = (now, before) => {
  if (!before) return now ? null : 0
  return ((now - before) / before) * 100
}

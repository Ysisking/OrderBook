import { useMemo } from 'react'
import { CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ArrowDownRight, ArrowUpRight, Info } from 'lucide-react'
import { useSeries } from './charts'
import { clsx } from './ui'
import { controlLimits, controlZone, dailySeries, monthlyControlLimits, monthlySeries } from '@/lib/analytics'
import { dateKey, formatCompactRp, formatDate, formatMonth, formatRupiah, monthKey } from '@/lib/format'

// Warna status (bukan warna seri): hijau = jauh di atas rata-rata, merah = jauh di bawah.
const ZONE = {
  above: { color: '#0ca30c', label: 'Jauh di atas rata-rata', icon: ArrowUpRight },
  below: { color: '#d03b3b', label: 'Jauh di bawah rata-rata', icon: ArrowDownRight },
  within: { label: 'Wajar (dalam batas)' },
}

function Dot({ cx, cy, payload, line, surface }) {
  if (cx == null || cy == null) return null
  const z = payload.zone
  const r = z === 'within' ? 3 : 5
  const fill = z === 'within' ? line : ZONE[z].color
  return <circle cx={cx} cy={cy} r={r} fill={fill} stroke={surface} strokeWidth={2} />
}

function TooltipCard({ active, payload, limits, monthly }) {
  if (!active || !payload?.length) return null
  const p = payload[0].payload
  const z = ZONE[p.zone]
  const diff = limits?.ok ? p.income - limits.mean : null
  return (
    <div className="rounded-lg border border-line bg-white px-3 py-2 text-xs shadow-pop dark:border-white/10 dark:bg-surface-raised">
      <p className="mb-1 font-bold">
        {monthly ? formatMonth(p.key + '-01') : formatDate(p.key, 'EEEE, d MMM')}
        {p.running && <span className="faint font-normal"> · {monthly ? 'bulan ini' : 'hari ini'} (berjalan)</span>}
      </p>
      <p className="num text-sm font-bold">{formatRupiah(p.income)}</p>
      <p className="muted">{p.completed} order selesai</p>
      {limits?.ok && (
        <p className="mt-1 flex items-center gap-1 font-semibold">
          <span className="h-2 w-2 rounded-full" style={{ background: z.color || 'transparent', border: z.color ? 0 : '1.5px solid #8a8984' }} />
          {z.icon && <z.icon className="h-3.5 w-3.5" style={{ color: z.color }} />}
          <span>{z.label}</span>
          <span className="faint num font-normal">
            ({diff >= 0 ? '+' : '−'}
            {formatRupiah(Math.abs(diff))} dari rata-rata)
          </span>
        </p>
      )}
    </div>
  )
}

/**
 * Pendapatan sebagai peta kendali I-MR.
 *  - variant "daily"  : hari-hari bulan berjalan; batas dari 30 hari penuh terakhir.
 *  - variant "monthly": 12 bulan terakhir; batas dari 12 bulan penuh terakhir (min. 5 bulan).
 * Periode yang masih berjalan (hari/bulan ini) tidak pernah ditandai "di bawah batas".
 * Rumus ada di controlLimits / monthlyControlLimits (lib/analytics.js).
 */
export default function IncomeControlChart({ orders, variant = 'daily' }) {
  const { colors, dark, surface } = useSeries()
  const line = colors[0]
  const monthly = variant === 'monthly'
  const current = monthly ? monthKey() : dateKey()
  const unit = monthly ? 'bulan' : 'hari'

  const { data, limits, out } = useMemo(() => {
    const limits = monthly ? monthlyControlLimits(orders) : controlLimits(orders)
    const rows = monthly ? monthlySeries(orders, 12) : dailySeries(orders, monthKey())
    const data = rows.map((d) => {
      const z = controlZone(d.income, limits)
      return { ...d, running: d.key === current, zone: d.key === current && z === 'below' ? 'within' : z }
    })
    return {
      data,
      limits,
      out: { above: data.filter((d) => d.zone === 'above'), below: data.filter((d) => d.zone === 'below') },
    }
  }, [orders, current, monthly])

  const max = Math.max(...data.map((d) => d.income), limits.ok ? limits.ucl : 0)
  const ref = dark ? '#9a9993' : '#8a8984'
  // Di layar sempit label garis saling bertumpuk; kartu angka di bawah grafik sudah menjelaskannya.
  const compact = typeof window !== 'undefined' && window.innerWidth < 640
  const lineLabel = (text, color) => (compact ? undefined : { value: text, position: 'insideTopRight', fill: color, fontSize: 11, fontWeight: 700 })

  return (
    <div>
      <div className="h-64 px-2 pt-4">
        <ResponsiveContainer>
          <LineChart data={data} margin={{ left: 0, right: 12, top: 8, bottom: 0 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={8} />
            <YAxis tickFormatter={formatCompactRp} tickLine={false} axisLine={false} width={64} domain={[0, Math.ceil(max * 1.12) || 1]} />
            {limits.ok && (
              <>
                <ReferenceArea y1={limits.lcl} y2={limits.ucl} fill={line} fillOpacity={dark ? 0.07 : 0.05} ifOverflow="extendDomain" />
                <ReferenceLine y={limits.ucl} stroke="#0ca30c" strokeDasharray="5 4" label={lineLabel('BKA', ref)} />
                <ReferenceLine y={limits.mean} stroke={ref} strokeDasharray="2 3" label={lineLabel('Rata-rata', ref)} />
                {!limits.lclClipped && <ReferenceLine y={limits.lcl} stroke="#d03b3b" strokeDasharray="5 4" label={lineLabel('BKB', ref)} />}
              </>
            )}
            <Tooltip cursor={{ stroke: ref, strokeDasharray: '3 3' }} content={(p) => <TooltipCard {...p} limits={limits} monthly={monthly} />} />
            <Line
              type="linear"
              dataKey="income"
              stroke={line}
              strokeWidth={2}
              dot={({ key, ...p }) => <Dot key={key} {...p} line={line} surface={surface} />}
              activeDot={{ r: 5, stroke: surface, strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="space-y-2 border-t hairline px-4 pb-4 pt-3 text-xs sm:px-5">
        {limits.ok ? (
          <>
            <div className="grid grid-cols-3 gap-2">
              <Stat label="Batas atas (BKA)" value={formatRupiah(limits.ucl)} color="#0ca30c" />
              <Stat label={monthly ? 'Rata-rata bulanan' : 'Rata-rata harian'} value={formatRupiah(limits.mean)} />
              <Stat label="Batas bawah (BKB)" value={formatRupiah(limits.lcl)} color="#d03b3b" />
            </div>
            <p className="muted flex flex-wrap gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#0ca30c]" /> Di atas BKA: <b className="num text-ink dark:text-white">{out.above.length} {unit}</b>
                {out.above.length > 0 && <span className="faint">({out.above.map((d) => d.label).join(', ')})</span>}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#d03b3b]" /> Di bawah BKB: <b className="num text-ink dark:text-white">{out.below.length} {unit}</b>
                {out.below.length > 0 && <span className="faint">({out.below.map((d) => d.label).join(', ')})</span>}
              </span>
            </p>
            <p className="faint flex gap-1.5">
              <Info className="mt-px h-3.5 w-3.5 shrink-0" />
              <span>
                Peta kendali I-MR dari {limits.n} {unit} penuh (
                {monthly ? `${formatMonth(limits.from + '-01')}–${formatMonth(limits.to + '-01')}` : `${formatDate(limits.from, 'd MMM')}–${formatDate(limits.to, 'd MMM')}`}): batas =
                rata-rata ± 3σ, {limits.method === 'median' ? 'σ = median rentang bergerak ÷ 0,954' : 'σ = rata-rata rentang bergerak ÷ 1,128'}
                {limits.excluded > 0 && `; direvisi tanpa ${limits.excluded} ${unit} ekstrem supaya tidak melebarkan batas`}. Titik di dalam pita = wajar.
                {limits.lclClipped && ` BKB terhitung negatif sehingga dibulatkan ke Rp 0: variasi per ${unit} besar, jadi ${unit} yang sepi masih tergolong wajar.`}
              </span>
            </p>
          </>
        ) : (
          <p className="faint flex gap-1.5">
            <Info className="mt-px h-3.5 w-3.5 shrink-0" />
            <span>
              Garis batas atas/bawah muncul otomatis setelah datanya cukup. {limits.reason}
            </span>
          </p>
        )}
      </div>
    </div>
  )
}

function Stat({ label, value, color, dashed = true }) {
  return (
    <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 dark:bg-white/5">
      <p className="faint flex items-center gap-1.5 text-[11px]">
        <span className="w-3 border-t-2" style={{ borderColor: color || '#8a8984', borderStyle: dashed ? 'dashed' : 'solid' }} />
        {label}
      </p>
      <p className="num truncate text-[13px] font-bold">{value}</p>
    </div>
  )
}

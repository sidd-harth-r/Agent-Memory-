import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { DailyPoint, DateRange, LifecycleStatus, MemoryType } from '../../types';
import { STATUS_META, TYPE_META } from '../../utils/vocab';
import { formatDate, formatMs } from '../../utils/format';
import { AXIS, ChartTooltip, GRID, Legend } from '../common/ChartBits';

export function sliceRange(series: DailyPoint[], range: DateRange): DailyPoint[] {
  const n = range === '7d' ? 7 : range === '14d' ? 14 : range === '30d' ? 30 : series.length;
  return series.slice(-n);
}

export const RANGE_OPTIONS: { value: DateRange; label: string }[] = [
  { value: '7d', label: '7D' },
  { value: '14d', label: '14D' },
  { value: '30d', label: '30D' },
  { value: 'all', label: 'All' },
];

const dateTick = (d: string) => formatDate(`${d}T12:00:00Z`);

export function GrowthChart({ data, height = 240 }: { data: DailyPoint[]; height?: number }) {
  return (
    <div>
      <Legend items={[{ label: 'Total memories', color: '#B9C1D9' }, { label: 'Active', color: '#3CCB86' }, { label: 'Superseded', color: '#E0463C', dashed: true }]} />
      <div style={{ height }} className="mt-3">
        <ResponsiveContainer>
          <AreaChart data={data} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
            <defs>
              <linearGradient id="gTotal" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#B9C1D9" stopOpacity={0.16} />
                <stop offset="100%" stopColor="#B9C1D9" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid {...GRID} />
            <XAxis dataKey="date" tickFormatter={dateTick} {...AXIS} tickLine={false} minTickGap={28} />
            <YAxis {...AXIS} tickLine={false} axisLine={false} allowDecimals={false} />
            <Tooltip content={<ChartTooltip labelFormat={(l) => dateTick(String(l))} />} cursor={{ stroke: '#33477E' }} />
            <Area isAnimationActive={false} type="monotone" dataKey="total" name="Total memories" stroke="#B9C1D9" strokeWidth={2} fill="url(#gTotal)" activeDot={{ r: 4, stroke: '#0B1230', strokeWidth: 2 }} />
            <Area isAnimationActive={false} type="monotone" dataKey="active" name="Active" stroke="#3CCB86" strokeWidth={2} fill="transparent" activeDot={{ r: 4, stroke: '#0B1230', strokeWidth: 2 }} />
            <Area isAnimationActive={false} type="stepAfter" dataKey="superseded" name="Superseded" stroke="#E0463C" strokeWidth={2} strokeDasharray="5 4" fill="transparent" activeDot={{ r: 4, stroke: '#0B1230', strokeWidth: 2 }} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function RetrievalChart({ data, height = 240 }: { data: DailyPoint[]; height?: number }) {
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 6, right: 8, left: -18, bottom: 0 }} barCategoryGap={2}>
          <CartesianGrid {...GRID} />
          <XAxis dataKey="date" tickFormatter={dateTick} {...AXIS} tickLine={false} minTickGap={28} />
          <YAxis {...AXIS} tickLine={false} axisLine={false} allowDecimals={false} />
          <Tooltip content={<ChartTooltip labelFormat={(l) => dateTick(String(l))} />} cursor={{ fill: '#1B2A58' }} />
          <Bar isAnimationActive={false} dataKey="retrievals" name="Retrievals" fill="#3B7FF0" radius={[4, 4, 0, 0]} maxBarSize={22} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function LatencyChart({ data, height = 240 }: { data: DailyPoint[]; height?: number }) {
  return (
    <div>
      <Legend
        items={[
          { label: 'Adaptive p50', color: '#3B7FF0' },
          { label: 'Adaptive p95', color: '#9085E9' },
          { label: 'Vector-only p50', color: '#8C98BA', dashed: true },
        ]}
      />
      <div style={{ height }} className="mt-3">
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 6, right: 8, left: -10, bottom: 0 }}>
            <CartesianGrid {...GRID} />
            <XAxis dataKey="date" tickFormatter={dateTick} {...AXIS} tickLine={false} minTickGap={28} />
            <YAxis {...AXIS} tickLine={false} axisLine={false} unit=" ms" width={60} />
            <Tooltip content={<ChartTooltip format={(v) => formatMs(Number(v))} labelFormat={(l) => dateTick(String(l))} />} cursor={{ stroke: '#33477E' }} />
            <Line isAnimationActive={false} type="monotone" dataKey="latencyP50" name="Adaptive p50" stroke="#3B7FF0" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
            <Line isAnimationActive={false} type="monotone" dataKey="latencyP95" name="Adaptive p95" stroke="#9085E9" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
            <Line isAnimationActive={false} type="monotone" dataKey="baselineLatency" name="Vector-only p50" stroke="#8C98BA" strokeWidth={2} strokeDasharray="5 4" dot={false} activeDot={{ r: 4 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function IngestionChart({ data, height = 220 }: { data: DailyPoint[]; height?: number }) {
  return (
    <div>
      <Legend items={[{ label: 'Persisted (Ingestion line)', color: '#E0463C' }, { label: 'Duplicates caught', color: '#9085E9' }, { label: 'Consolidated / decayed (Lifecycle line)', color: '#C98500' }]} />
      <div style={{ height }} className="mt-3">
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 6, right: 8, left: -18, bottom: 0 }} barCategoryGap={2}>
            <CartesianGrid {...GRID} />
            <XAxis dataKey="date" tickFormatter={dateTick} {...AXIS} tickLine={false} minTickGap={28} />
            <YAxis {...AXIS} tickLine={false} axisLine={false} allowDecimals={false} />
            <Tooltip content={<ChartTooltip labelFormat={(l) => dateTick(String(l))} />} cursor={{ fill: '#1B2A58' }} />
            <Bar isAnimationActive={false} dataKey="created" name="Persisted" stackId="a" fill="#E0463C" stroke="#121D42" strokeWidth={2} maxBarSize={22} />
            <Bar isAnimationActive={false} dataKey="duplicates" name="Duplicates caught" stackId="a" fill="#9085E9" stroke="#121D42" strokeWidth={2} maxBarSize={22} />
            <Bar isAnimationActive={false} dataKey="consolidations" name="Consolidated / decayed" stackId="a" fill="#C98500" stroke="#121D42" strokeWidth={2} radius={[4, 4, 0, 0]} maxBarSize={22} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

/** Horizontal labelled bars: categories read left-to-right with direct value labels. */
export function CategoryBars({ rows, unit = 'memories' }: { rows: { key: string; label: string; color: string; value: number; hollow?: boolean }[]; unit?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="flex flex-col gap-2.5">
      {rows.map((r) => (
        <li key={r.key} className="group grid grid-cols-[112px_1fr_36px] items-center gap-3 text-sm" title={`${r.label}: ${r.value} ${unit}`}>
          <span className="flex items-center gap-2 truncate text-ink-2">
            <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={r.hollow ? { border: `2px solid ${r.color}` } : { background: r.color }} />
            {r.label}
          </span>
          <span className="relative h-3 rounded-[2px] bg-enamel-750">
            <span
              className="absolute inset-y-0 left-0 rounded-r-[4px] transition-[width] duration-500 group-hover:brightness-125"
              style={{ width: `${(r.value / max) * 100}%`, background: r.hollow ? `repeating-linear-gradient(45deg, ${r.color} 0 3px, transparent 3px 6px)` : r.color, minWidth: r.value ? 4 : 0 }}
            />
          </span>
          <span className="text-right font-mono text-xs tnum text-porcelain">{r.value}</span>
        </li>
      ))}
    </ul>
  );
}

export function TypeBars({ data }: { data: { type: MemoryType; count: number }[] }) {
  return <CategoryBars rows={data.map((d) => ({ key: d.type, label: TYPE_META[d.type].label, color: TYPE_META[d.type].color, value: d.count }))} />;
}

export function StatusBars({ data }: { data: { status: LifecycleStatus; count: number }[] }) {
  return (
    <CategoryBars
      rows={data.map((d) => ({ key: d.status, label: STATUS_META[d.status].label, color: STATUS_META[d.status].color, value: d.count, hollow: STATUS_META[d.status].hollow }))}
    />
  );
}

export function Histogram({ data, color = '#C9702A', height = 200, name = 'Memories' }: { data: { bin: string; count: number }[]; color?: string; height?: number; name?: string }) {
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 6, right: 8, left: -22, bottom: 0 }} barCategoryGap={2}>
          <CartesianGrid {...GRID} />
          <XAxis dataKey="bin" {...AXIS} tickLine={false} />
          <YAxis {...AXIS} tickLine={false} axisLine={false} allowDecimals={false} />
          <Tooltip content={<ChartTooltip />} cursor={{ fill: '#1B2A58' }} />
          <Bar isAnimationActive={false} dataKey="count" name={name} radius={[4, 4, 0, 0]}>
            {data.map((_, i) => (
              <Cell key={i} fill={color} fillOpacity={0.45 + (i / Math.max(1, data.length - 1)) * 0.55} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

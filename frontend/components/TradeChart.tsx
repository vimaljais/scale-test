'use client';

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export type OHLCVPoint = {
  time: number; // epoch ms
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

type Props = {
  symbol: string;
  timeRange: string;
  data: OHLCVPoint[];
};

function formatTime(epochMs: number, timeRange: string): string {
  const d = new Date(epochMs);
  if (timeRange === '10m' || timeRange === '1h') {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: timeRange === '10m' ? '2-digit' : undefined });
  }
  if (timeRange === '4h') {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function formatPrice(v: number) {
  return `$${v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatVolume(v: number) {
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(1)}K`;
  return v.toFixed(2);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function PriceTooltip({ active, payload, label, timeRange }: any) {
  if (!active || !payload?.length) return null;
  const d = payload[0]?.payload as OHLCVPoint;
  return (
    <div className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs shadow-xl">
      <p className="mb-1 font-medium text-zinc-300">{formatTime(label as number, timeRange as string)}</p>
      <p className="text-emerald-400">O: {formatPrice(d.open)}</p>
      <p className="text-blue-400">H: {formatPrice(d.high)}</p>
      <p className="text-red-400">L: {formatPrice(d.low)}</p>
      <p className="text-zinc-100 font-semibold">C: {formatPrice(d.close)}</p>
    </div>
  );
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function VolumeTooltip({ active, payload }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs shadow-xl">
      <p className="text-amber-400">Vol: {formatVolume(payload[0]?.value as number)}</p>
    </div>
  );
}

export function TradeChart({ symbol, timeRange, data }: Props) {
  if (!data.length) {
    return (
      <p className="py-2 text-xs text-zinc-500">No data returned for {symbol} ({timeRange}).</p>
    );
  }

  const prices = data.map((d) => d.close);
  const pMin = Math.min(...prices);
  const pMax = Math.max(...prices);
  const pad = (pMax - pMin) * 0.1 || 1;

  const isUp = data[data.length - 1].close >= data[0].open;
  const lineColor = isUp ? '#34d399' : '#f87171'; // emerald / red

  return (
    <div className="mt-3 space-y-1">
      <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
        {symbol} · {timeRange} · {data.length} candles
      </p>

      {/* ── Price chart ── */}
      <ResponsiveContainer width="100%" height={180}>
        <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
          <defs>
            <linearGradient id={`grad-${symbol}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={lineColor} stopOpacity={0.25} />
              <stop offset="95%" stopColor={lineColor} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
          <XAxis
            dataKey="time"
            tickFormatter={(v: number) => formatTime(v, timeRange)}
            tick={{ fontSize: 10, fill: '#71717a' }}
            axisLine={false}
            tickLine={false}
            minTickGap={40}
          />
          <YAxis
            domain={[pMin - pad, pMax + pad]}
            tickFormatter={(v: number) => `$${v.toLocaleString()}`}
            tick={{ fontSize: 10, fill: '#71717a' }}
            axisLine={false}
            tickLine={false}
            width={70}
          />
          <Tooltip content={<PriceTooltip timeRange={timeRange} />} />
          <Area
            type="monotone"
            dataKey="close"
            stroke={lineColor}
            strokeWidth={1.5}
            fill={`url(#grad-${symbol})`}
            dot={false}
            activeDot={{ r: 3, fill: lineColor }}
          />
        </AreaChart>
      </ResponsiveContainer>

      {/* ── Volume chart ── */}
      <ResponsiveContainer width="100%" height={70}>
        <BarChart data={data} margin={{ top: 0, right: 4, bottom: 0, left: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#27272a" vertical={false} />
          <XAxis dataKey="time" hide />
          <YAxis
            tickFormatter={formatVolume}
            tick={{ fontSize: 9, fill: '#71717a' }}
            axisLine={false}
            tickLine={false}
            width={40}
          />
          <Tooltip content={<VolumeTooltip />} />
          <Bar dataKey="volume" fill="#f59e0b" opacity={0.7} radius={[2, 2, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

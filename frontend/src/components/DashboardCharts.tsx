import {
  Area, AreaChart, CartesianGrid, Cell, Pie, PieChart,
  PolarAngleAxis, PolarGrid, Radar, RadarChart, ResponsiveContainer,
  Tooltip, XAxis, YAxis,
} from 'recharts'
import type { BaseTickContentProps } from 'recharts'
import type { MonthlyPerformance } from '../types/chess'

export function MonthlyPerformanceChart({ data }: { data: MonthlyPerformance[] }) {
  const displayData = data.map((item) => ({
    ...item,
    month: new Date(`${item.month}-01T00:00:00`).toLocaleDateString('en-US', {
      month: 'short', year: '2-digit',
    }),
  }))

  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={displayData} margin={{ top: 12, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid stroke="#1b3042" strokeDasharray="3 5" vertical={false} />
        <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: '#71879a', fontSize: 10 }} dy={10} />
        <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: '#71879a', fontSize: 10 }} />
        <Tooltip
          contentStyle={{ background: '#0b1a28', border: '1px solid #1d6688', borderRadius: 9, color: '#e9f5ff' }}
          formatter={(value, name) => [value, name === 'wins' ? 'Wins' : name === 'losses' ? 'Losses' : 'Draws']}
        />
        <Area type="monotone" dataKey="wins" name="Wins" stackId="1" stroke="#16bff5" fill="#16bff5" fillOpacity={0.35} />
        <Area type="monotone" dataKey="losses" name="Losses" stackId="1" stroke="#ff647c" fill="#ff647c" fillOpacity={0.30} />
        <Area type="monotone" dataKey="draws" name="Draws" stackId="1" stroke="#e8c76a" fill="#e8c76a" fillOpacity={0.45} />
      </AreaChart>
    </ResponsiveContainer>
  )
}

export function PlayerDnaRadarChart({ data }: { data: { skill: string; score: number }[] }) {
  const renderSkillLabel = ({ payload, x, y, cx }: BaseTickContentProps & {
    cx?: number | string;
  }) => {
    const label = String(payload?.value ?? '')
    const lines: Record<string, string[]> = {
      'Tactical Activity': ['Tactical', 'Activity'],
      'Opening Variety': ['Opening', 'Variety'],
      'Endgame Tendency': ['Endgame', 'Tendency'],
      'Positional Discipline': ['Positional', 'Discipline'],
    }
    const parts = lines[label] ?? [label]
    const tickX = Number(x)
    const tickY = Number(y)
    const centerX = cx === undefined ? undefined : Number(cx)
    const anchor = centerX === undefined || Math.abs(tickX - centerX) < 4
      ? 'middle'
      : tickX < centerX ? 'end' : 'start'

    return (
      <text x={tickX} y={tickY - ((parts.length - 1) * 8)} fill="#9bb0c1" fontSize={15} textAnchor={anchor}>
        <title>{label}</title>
        {parts.map((part, index) => (
          <tspan key={part} x={tickX} dy={index === 0 ? 0 : 17}>{part}</tspan>
        ))}
      </text>
    )
  }

  return (
    <ResponsiveContainer width="100%" height="100%">
      <RadarChart data={data} outerRadius="76%" margin={{ top: 12, right: 66, bottom: 12, left: 66 }}>
        <PolarGrid stroke="#284255" />
        <PolarAngleAxis dataKey="skill" tick={renderSkillLabel} />
        <Radar dataKey="score" stroke="#20c9f5" strokeWidth={2} fill="#159de7" fillOpacity={0.27} />
        <Tooltip
          formatter={(value) => [`${value}/100`, 'Score']}
          contentStyle={{ background: '#0b1a28', border: '1px solid #1d6688', borderRadius: 9, color: '#e9f5ff' }}
        />
      </RadarChart>
    </ResponsiveContainer>
  )
}

export interface OpeningChartEntry {
  name: string
  value: number
  games: number
  winRate: number
  color: string
}

export function OpeningDonutChart({ data }: { data: OpeningChartEntry[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="name" innerRadius="67%" outerRadius="90%" paddingAngle={3} stroke="none">
          {data.map((entry) => <Cell key={entry.name} fill={entry.color} />)}
        </Pie>
        <Tooltip
          formatter={(value) => [`${value} games`, 'Played']}
          contentStyle={{ background: '#0b1a28', border: '1px solid #1d6688', borderRadius: 9, color: '#e9f5ff' }}
        />
      </PieChart>
    </ResponsiveContainer>
  )
}

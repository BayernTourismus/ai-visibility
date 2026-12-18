'use client';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { percent } from '@/lib/domain';
import { type metricsFor, type visibilityHistory } from '@/lib/visibility';

export function VisibilityChart({
  data,
  visibilityMetrics,
}: {
  visibilityMetrics: ReturnType<typeof metricsFor>;
  data: ReturnType<typeof visibilityHistory>;
}) {
  return (
    <div
      className="chart-container"
      role="img"
      aria-label={data
        .map((d) =>
          [d.name, ...visibilityMetrics.map((m) => m.label + ' ' + percent(d[m.key]))].join(', '),
        )
        .join('. ')}
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ left: -22, right: 25, top: 16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 5" vertical={false} stroke="#d3ddf2" />
          <XAxis
            dataKey="name"
            axisLine={false}
            tickLine={false}
            tick={{ fontSize: 11, fill: '#526782' }}
            dy={10}
          />
          <YAxis
            domain={[0, 100]}
            ticks={[0, 25, 50, 75, 100]}
            tickFormatter={(v) => v + '%'}
            axisLine={false}
            tickLine={false}
            tick={{ fontSize: 10, fill: '#526782' }}
          />
          <Tooltip
            formatter={(v) => percent(Number(v))}
            contentStyle={{ borderRadius: 10, border: '1px solid #d3ddf2', fontSize: 12 }}
          />
          {visibilityMetrics.map(({ key, color, label }, i) => (
            <Line
              key={key}
              type="linear"
              dataKey={key}
              name={label}
              stroke={color}
              strokeWidth={2.5}
              strokeDasharray={[undefined, '8 4', '3 3'][i]}
              dot={{ r: 4, strokeWidth: 2, stroke: '#fff', fill: color }}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

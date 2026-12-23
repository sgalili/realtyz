import { useId, type ReactNode } from 'react';
/** Where a stage sits on the dial (0 cold, 1 hot); the pipeline stages are the hottest end. */
const STAGE_POSITION: Record<string, number> = {
  'לקוח קר': 0.1,
  'ליד פושר': 0.38,
  'לקוח חם': 0.62,
  'ליד רותח': 0.82,
  'בסיור נכסים': 0.74,
  'במשא ומתן': 0.9,
  'נסגר': 1,
};

const COLD = [59, 130, 246], MILD = [245, 158, 11], HOT = [239, 68, 68];
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(v + (b[i]! - v) * t));
/** Blue when cold, amber in the middle, red when hot. */
export function temperatureColor(position: number) {
  const p = Math.min(1, Math.max(0, position));
  const [r, g, b] = p < 0.5 ? mix(COLD, MILD, p / 0.5) : mix(MILD, HOT, (p - 0.5) / 0.5);
  return `rgb(${r}, ${g}, ${b})`;
}

export function stagePosition(stage: string, score: number) {
  return STAGE_POSITION[stage] ?? Math.min(1, Math.max(0, score / 100));
}

/**
 * A 180 degree dial: the arc runs cold (blue, left) to hot (red, right) and the needle points at the client's stage.
 * The needle and its hub take the colour of the spot they point to.
 */
export function TemperatureGauge({ stage, score, className }: { stage: string; score: number; className?: string }) {
  const position = stagePosition(stage, score);
  const color = temperatureColor(position);
  const angle = Math.PI * (1 - position);
  const cx = 20, cy = 20, needle = 13;
  const x = cx + needle * Math.cos(angle), y = cy - needle * Math.sin(angle);
  const id = 'temperature-gauge-arc';
  return <svg viewBox="0 0 40 24" role="img" aria-label={stage} className={className ?? 'h-6 w-10'}>
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor={temperatureColor(0)} />
        <stop offset="50%" stopColor={temperatureColor(0.5)} />
        <stop offset="100%" stopColor={temperatureColor(1)} />
      </linearGradient>
    </defs>
    <path d="M4 20 A16 16 0 0 1 36 20" fill="none" stroke={`url(#${id})`} strokeWidth="3.5" strokeLinecap="round" />
    <line x1={cx} y1={cy} x2={x.toFixed(2)} y2={y.toFixed(2)} stroke={color} strokeWidth="2.4" strokeLinecap="round" />
    <circle cx={cx} cy={cy} r="2.6" fill={color} />
  </svg>;
}

/**
 * The same dial as a 180 degree arc hugging the top half of the client's photo (cold blue on the left, hot red on the
 * right), with a small triangle outside the arc pointing in at the client's spot.
 */
export function TemperatureRing({ stage, score, size = 44, children }: { stage: string; score: number; size?: number; children: ReactNode }) {
  const gradient = `temperature-ring-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const position = stagePosition(stage, score);
  const color = temperatureColor(position);
  const stroke = 3, gap = 3;
  const r = size / 2 + gap + stroke / 2;
  const tip = r + stroke / 2 + 1, base = tip + 6;
  const box = Math.ceil((base + 2) * 2);
  const c = box / 2;
  const angle = Math.PI * (1 - position);
  const spread = 4 / base;
  const at = (radius: number, a: number) => `${(c + radius * Math.cos(a)).toFixed(2)},${(c - radius * Math.sin(a)).toFixed(2)}`;
  return <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
    <svg aria-hidden="true" width={box} height={box} viewBox={`0 0 ${box} ${box}`} className="pointer-events-none absolute overflow-visible" style={{ left: size / 2 - c, top: size / 2 - c }}>
      <defs>
        <linearGradient id={gradient} gradientUnits="userSpaceOnUse" x1={c - r} y1="0" x2={c + r} y2="0">
          <stop offset="0%" stopColor={temperatureColor(0)} />
          <stop offset="50%" stopColor={temperatureColor(0.5)} />
          <stop offset="100%" stopColor={temperatureColor(1)} />
        </linearGradient>
      </defs>
      <path d={`M${c - r} ${c} A${r} ${r} 0 0 1 ${c + r} ${c}`} fill="none" stroke={`url(#${gradient})`} strokeWidth={stroke} strokeLinecap="round" />
      <polygon points={`${at(tip, angle)} ${at(base, angle + spread)} ${at(base, angle - spread)}`} fill={color} />
    </svg>
    {children}
  </span>;
}

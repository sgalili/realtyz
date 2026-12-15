/** Where a stage sits on the dial (0 cold, 1 hot); the pipeline stages are the hottest end. */
const STAGE_POSITION: Record<string, number> = {
  'ליד קר': 0.1,
  'ליד פושר': 0.38,
  'ליד חם': 0.62,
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

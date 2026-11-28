"use client";

import { formatBytes } from "@/lib/format";

interface SpeedometerGaugeProps {
  mbps: number;
  phase: "idle" | "ping" | "download" | "upload" | "done";
  progressPct: number;
  elapsedSecs?: number;
  bytesTransferred?: number;
}

const SCALE_STOPS = [0, 10, 25, 50, 100, 250, 500, 1000];
const START_ANGLE = -125;
const SWEEP_ANGLE = 250;
const RADIUS = 104;
const CX = 140;
const CY = 136;

/** Maps Mbps non-linearly across the 250° dial so both 10 Mbps and 500 Mbps read clearly. */
function mbpsToRatio(mbps: number): number {
  if (mbps <= 0) return 0;
  const max = SCALE_STOPS[SCALE_STOPS.length - 1];
  if (mbps >= max) return 1;

  for (let i = 0; i < SCALE_STOPS.length - 1; i++) {
    const low = SCALE_STOPS[i];
    const high = SCALE_STOPS[i + 1];
    if (mbps >= low && mbps <= high) {
      const segFrac = (mbps - low) / (high - low);
      return (i + segFrac) / (SCALE_STOPS.length - 1);
    }
  }
  return 1;
}

function polarToCartesian(angleDeg: number, r: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: CX + r * Math.cos(rad),
    y: CY + r * Math.sin(rad),
  };
}

function describeArc(startDeg: number, endDeg: number, r: number): string {
  const start = polarToCartesian(startDeg, r);
  const end = polarToCartesian(endDeg, r);
  const largeArc = endDeg - startDeg <= 180 ? "0" : "1";
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y}`;
}

function phaseStrokeClass(phase: SpeedometerGaugeProps["phase"]): string {
  switch (phase) {
    case "download":
      return "stroke-emerald-500";
    case "upload":
      return "stroke-violet-500";
    case "ping":
      return "stroke-sky-500";
    case "done":
      return "stroke-emerald-500";
    default:
      return "stroke-zinc-400";
  }
}

export function SpeedometerGauge({
  mbps,
  phase,
  progressPct,
  elapsedSecs = 0,
  bytesTransferred = 0,
}: SpeedometerGaugeProps) {
  const ratio = mbpsToRatio(mbps);
  const needleAngle = START_ANGLE + ratio * SWEEP_ANGLE;
  const arcPath = describeArc(START_ANGLE, START_ANGLE + SWEEP_ANGLE, RADIUS);
  const arcLength = (SWEEP_ANGLE / 360) * 2 * Math.PI * RADIUS;
  const dashOffset = arcLength * (1 - ratio);

  return (
    <div className="flex flex-col items-center justify-center py-2">
      <svg
        viewBox="0 0 280 230"
        className="w-full max-w-[300px] select-none overflow-visible"
        aria-label="Speedometer gauge"
      >
        <path
          d={arcPath}
          fill="none"
          strokeWidth="14"
          strokeLinecap="round"
          className="stroke-zinc-200 dark:stroke-zinc-800"
        />

        <path
          d={arcPath}
          fill="none"
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={arcLength}
          strokeDashoffset={dashOffset}
          className={`${phaseStrokeClass(phase)} transition-[stroke-dashoffset,stroke] duration-200 ease-out`}
        />

        {SCALE_STOPS.map((stop, idx) => {
          const stopAngle =
            START_ANGLE + (idx / (SCALE_STOPS.length - 1)) * SWEEP_ANGLE;
          const inner = polarToCartesian(stopAngle, RADIUS - 14);
          const outer = polarToCartesian(stopAngle, RADIUS - 21);
          const labelPos = polarToCartesian(stopAngle, RADIUS - 33);
          return (
            <g key={stop}>
              <line
                x1={inner.x}
                y1={inner.y}
                x2={outer.x}
                y2={outer.y}
                strokeWidth="1.5"
                className="stroke-zinc-400 dark:stroke-zinc-600"
              />
              <text
                x={labelPos.x}
                y={labelPos.y}
                textAnchor="middle"
                dominantBaseline="middle"
                className="fill-zinc-500 font-mono text-[9px] dark:fill-zinc-400"
              >
                {stop}
              </text>
            </g>
          );
        })}

        <g
          style={{
            transform: `rotate(${needleAngle}deg)`,
            transformOrigin: `${CX}px ${CY}px`,
          }}
          className="transition-transform duration-200 ease-out"
        >
          <polygon
            points={`${CX - 3},${CY} ${CX},${CY - (RADIUS - 22)} ${CX + 3},${CY}`}
            className="fill-zinc-900 dark:fill-zinc-100"
          />
          <circle
            cx={CX}
            cy={CY}
            r="7"
            className="fill-zinc-900 dark:fill-zinc-100"
          />
          <circle
            cx={CX}
            cy={CY}
            r="3"
            className="fill-white dark:fill-zinc-950"
          />
        </g>

        <text
          x={CX}
          y={CY + 44}
          textAnchor="middle"
          className="fill-zinc-900 font-mono text-[28px] font-bold tabular-nums dark:fill-zinc-50"
        >
          {mbps.toFixed(1)}
        </text>
        <text
          x={CX}
          y={CY + 63}
          textAnchor="middle"
          className="fill-zinc-500 font-mono text-[11px] uppercase tracking-wider dark:fill-zinc-400"
        >
          Mbps · {phase}
        </text>
      </svg>

      <div className="mt-1 flex items-center gap-4 font-mono text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
        <span>Progress: {progressPct}%</span>
        {elapsedSecs > 0 && <span>{elapsedSecs.toFixed(1)}s / 12s</span>}
        {bytesTransferred > 0 && <span>{formatBytes(bytesTransferred)}</span>}
      </div>
    </div>
  );
}

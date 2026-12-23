import Link from "next/link";
import { ChevronRight, Video } from "lucide-react";

const WAVES = [
  {
    d: "M-200 64 C-163.6 56 -136.4 56 -100 72 C-63.6 72 -36.4 72 0 56 C36.4 56 63.6 56 100 72 C136.4 72 163.6 72 200 56 C236.4 56 263.6 56 300 72 C336.4 72 363.6 72 400 56 C436.4 56 463.6 56 500 72 C536.4 72 563.6 72 600 56",
    stroke: "rgba(255, 143, 163, 0.55)",
    width: 1.25,
  },
  {
    d: "M-200 57 C-163.6 68 -136.4 68 -100 46 C-63.6 46 -36.4 46 0 68 C36.4 68 63.6 68 100 46 C136.4 46 163.6 46 200 68 C236.4 68 263.6 68 300 46 C336.4 46 363.6 46 400 68 C436.4 68 463.6 68 500 46 C536.4 46 563.6 46 600 68",
    stroke: "rgba(255, 194, 205, 0.4)",
    width: 1,
  },
  {
    d: "M-200 71 C-163.6 77 -136.4 77 -100 65 C-63.6 65 -36.4 65 0 77 C36.4 77 63.6 77 100 65 C136.4 65 163.6 65 200 77 C236.4 77 263.6 77 300 65 C336.4 65 363.6 65 400 77 C436.4 77 463.6 77 500 65 C536.4 65 563.6 65 600 77",
    stroke: "rgba(225, 29, 72, 0.9)",
    width: 1.5,
  },
  {
    d: "M-200 50 C-163.6 37 -136.4 37 -100 63 C-63.6 63 -36.4 63 0 37 C36.4 37 63.6 37 100 63 C136.4 63 163.6 63 200 37 C236.4 37 263.6 37 300 63 C336.4 63 363.6 63 400 37 C436.4 37 463.6 37 500 63 C536.4 63 563.6 63 600 37",
    stroke: "rgba(255, 247, 248, 0.18)",
    width: 1,
  },
] as const;

function RippleGroup({ tone }: { tone: "idle" | "burst" }) {
  return (
    <span aria-hidden="true" className={`studio-ripples studio-ripples--${tone}`}>
      <span className="studio-ripple" />
      <span className="studio-ripple" />
      <span className="studio-ripple" />
    </span>
  );
}

export function CreatorStudioCard({ href }: { href: string }) {
  return (
    <Link href={href} className="studio-card group" aria-label="Go Live — open Creator Studio">
      <svg
        aria-hidden="true"
        focusable="false"
        className="studio-wave-field"
        viewBox="0 0 200 80"
        preserveAspectRatio="none"
      >
        {WAVES.map((wave) => (
          <g key={wave.d} className="studio-wave">
            <path
              d={wave.d}
              fill="none"
              stroke={wave.stroke}
              strokeWidth={wave.width}
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </g>
        ))}
      </svg>

      <span aria-hidden="true" className="studio-card__sheen" />

      <span aria-hidden="true" className="studio-sonar">
        <RippleGroup tone="idle" />
        <RippleGroup tone="burst" />
      </span>

      <span className="relative z-10 flex items-center gap-2 px-2.5 py-3">
        <span className="relative inline-flex h-11 w-11 shrink-0 items-center justify-center">
          <span className="studio-card__core relative z-10 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-studio-ink text-studio-crimson shadow-[0_4px_14px_-4px_rgba(255,231,235,0.55)]">
            <Video className="h-5 w-5" strokeWidth={2.5} aria-hidden="true" />
          </span>
          <span aria-hidden="true" className="studio-live-dot absolute -right-1 -top-1 h-2 w-2 rounded-full bg-studio-ember ring-2 ring-studio-wine-deep" />
        </span>

        <span className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="whitespace-nowrap text-sm font-black uppercase italic leading-none tracking-tight text-studio-ink">
            Go Live
          </span>
          <span className="whitespace-nowrap text-[10px] font-semibold uppercase leading-none tracking-[0.09em] text-studio-ember">
            Creator Studio
          </span>
        </span>

        <ChevronRight
          aria-hidden="true"
          strokeWidth={2.5}
          className="h-3.5 w-3.5 shrink-0 text-studio-line/85 transition-transform duration-200 group-hover:translate-x-0.5 group-focus-visible:translate-x-0.5 motion-reduce:transform-none motion-reduce:transition-none"
        />
      </span>
    </Link>
  );
}

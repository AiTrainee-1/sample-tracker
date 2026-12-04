"use client";

import { useId } from "react";
import { cn } from "@/lib/format";
import { MONOGRAM_BOX, MONOGRAM_PATH, NAME_BOX, NAME_PATH, OVAL_PATH } from "./brand-paths";

/** The UKT oval monogram (vector, from the company letterhead). Hover sweeps a light across it. */
export function Monogram({ className, shine = true }: { className?: string; shine?: boolean }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const fill = `ukm-fill-${uid}`;
  const clip = `ukm-clip-${uid}`;
  const glare = `ukm-glare-${uid}`;
  return (
    <svg viewBox={`0 0 ${MONOGRAM_BOX.width} ${MONOGRAM_BOX.height}`} className={cn("h-auto overflow-visible", className)} aria-hidden>
      <defs>
        <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#6cc3ee" />
          <stop offset="1" stopColor="#47aae0" />
        </linearGradient>
        <clipPath id={clip}>
          <path d={OVAL_PATH} fillRule="evenodd" />
        </clipPath>
        <linearGradient id={glare} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.6" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={OVAL_PATH} fillRule="evenodd" fill={`url(#${fill})`} />
      <path d={MONOGRAM_PATH} fillRule="evenodd" fill="#fff" />
      {shine && (
        <g clipPath={`url(#${clip})`}>
          <rect
            x={-420}
            y={-60}
            width={420}
            height={MONOGRAM_BOX.height + 120}
            fill={`url(#${glare})`}
            style={{ transition: "transform 0.9s cubic-bezier(0.4, 0, 0.2, 1)" }}
            className="[transform:translateX(0)_skewX(-18deg)] group-hover/brand:[transform:translateX(2300px)_skewX(-18deg)]"
          />
        </g>
      )}
    </svg>
  );
}

/** The hand-lettered "U.K.Textiles" name. `tone="light"` for dark backgrounds. */
export function Wordmark({ className, tone = "brand" }: { className?: string; tone?: "brand" | "light" }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const fill = `ukw-${uid}`;
  return (
    <svg viewBox={`0 0 ${NAME_BOX.width} ${NAME_BOX.height}`} className={cn("block h-auto overflow-visible", className)} role="img" aria-label="U.K. Textiles">
      <defs>
        <linearGradient id={fill} x1="0" y1="0" x2="1" y2="0">
          {tone === "light" ? (
            <>
              <stop offset="0" stopColor="#8fd3f5" />
              <stop offset="1" stopColor="#e0f2fe" />
            </>
          ) : (
            <>
              <stop offset="0" stopColor="#1388c4" />
              <stop offset="1" stopColor="#2ba6e0" />
            </>
          )}
        </linearGradient>
      </defs>
      <path d={NAME_PATH} fillRule="evenodd" fill={`url(#${fill})`} />
    </svg>
  );
}

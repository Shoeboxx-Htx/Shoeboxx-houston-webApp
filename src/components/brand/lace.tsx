"use client";

import { useId } from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

/**
 * The signature flourish: a braided-shoelace line that draws itself on when it
 * scrolls into view, echoing the logotype. Used as a section divider. Two
 * phase-shifted waves cross like a lace over eyelets. Honors reduced motion.
 */
export function LaceDivider({ className }: { className?: string }) {
  const reduce = useReducedMotion();
  const id = useId().replace(/:/g, "");

  const waveA = "M0 16 C 75 4, 150 4, 225 16 S 375 28, 450 16 S 600 4, 675 16 S 825 28, 900 16 S 1050 4, 1125 16 S 1200 22, 1200 16";
  const waveB = "M0 16 C 75 28, 150 28, 225 16 S 375 4, 450 16 S 600 28, 675 16 S 825 4, 900 16 S 1050 28, 1125 16 S 1200 10, 1200 16";

  return (
    <div className={cn("w-full", className)} aria-hidden="true">
      <svg
        viewBox="0 0 1200 32"
        preserveAspectRatio="none"
        className="h-5 w-full"
        role="presentation"
      >
        <defs>
          <linearGradient id={`lace-${id}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="var(--gold-deep)" stopOpacity="0.2" />
            <stop offset="15%" stopColor="var(--gold)" />
            <stop offset="50%" stopColor="var(--gold-light)" />
            <stop offset="85%" stopColor="var(--gold)" />
            <stop offset="100%" stopColor="var(--gold-deep)" stopOpacity="0.2" />
          </linearGradient>
        </defs>
        {[waveA, waveB].map((d, i) => (
          <motion.path
            key={i}
            d={d}
            fill="none"
            stroke={`url(#lace-${id})`}
            strokeWidth="2"
            strokeLinecap="round"
            initial={reduce ? { pathLength: 1 } : { pathLength: 0 }}
            whileInView={{ pathLength: 1 }}
            viewport={{ once: true, amount: 0.6 }}
            transition={{ duration: 1.1, ease: "easeInOut", delay: i * 0.12 }}
          />
        ))}
      </svg>
    </div>
  );
}

/** A short lace underline that grows in — for active nav items / accents. */
export function LaceUnderline({ className }: { className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.span
      aria-hidden="true"
      className={cn("block h-[2px] w-full origin-left rounded-full bg-metallic", className)}
      initial={reduce ? { scaleX: 1 } : { scaleX: 0 }}
      animate={{ scaleX: 1 }}
      transition={{ duration: 0.35, ease: "easeOut" }}
    />
  );
}

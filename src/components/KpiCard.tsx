import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export interface KpiCardProps {
  /** Heading, one line (truncated with … when too long). */
  label: string;
  /** The number itself. */
  value: ReactNode;
  /** Small muted unit after the value, e.g. "รายการ". */
  unit?: string;
  /** One-line muted description; the line is kept even when empty so every card has the same height. */
  sub?: ReactNode;
  /** Right-hand slot: a KpiIcon, a small ring or a bar (max 84px wide). */
  visual?: ReactNode;
  /** Left accent border colour, e.g. "border-l-primary". */
  accentClass: string;
  /** Extra classes for the value, e.g. a text colour. */
  valueClassName?: string;
  className?: string;
}

/**
 * The one KPI summary card used across the system.
 * Fixed size: min-height 96px, 14×16px padding, 28px value, 36px icon.
 */
export function KpiCard({ label, value, unit, sub, visual, accentClass, valueClassName, className }: KpiCardProps) {
  return (
    <Card
      className={cn(
        "flex h-full min-h-[96px] min-w-0 items-center justify-between gap-2.5 border-l-4 px-4 py-3.5",
        accentClass,
        className
      )}
    >
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-foreground" title={label}>
          {label}
        </p>
        <p className={cn("mt-1.5 truncate text-[28px] font-bold leading-none tabular-nums text-foreground", valueClassName)}>
          {value}
          {unit && <span className="ml-1 text-xs font-semibold text-muted-foreground">{unit}</span>}
        </p>
        <p className="mt-1 min-h-[1rem] truncate text-xs text-muted-foreground">{sub}</p>
      </div>
      {visual && (
        <div aria-hidden="true" className="flex max-w-[84px] shrink-0 items-center justify-end">
          {visual}
        </div>
      )}
    </Card>
  );
}

/** 36×36 icon tile for KpiCard's visual slot. `className` sets the tone, e.g. "bg-primary/10 text-primary". */
export function KpiIcon({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("grid h-9 w-9 place-items-center rounded-lg [&_svg]:h-[18px] [&_svg]:w-[18px]", className)}>
      {children}
    </div>
  );
}

import { Status, STATUS_LABEL } from "@/lib/mockData";
import { cn } from "@/lib/utils";

const STYLES: Record<Status, string> = {
  open: "bg-slate-100 text-slate-800 border-slate-200",
  assess: "bg-indigo-100 text-indigo-800 border-indigo-200",
  waiting: "bg-amber-100 text-amber-800 border-amber-200",
  doing: "bg-blue-100 text-blue-800 border-blue-200",
  done: "bg-teal-100 text-teal-800 border-teal-200",
  qc1: "bg-violet-100 text-violet-800 border-violet-200",
  qc2: "bg-fuchsia-100 text-fuchsia-800 border-fuchsia-200",
  complete: "bg-green-100 text-green-800 border-green-200",
};

const DOT_STYLES: Record<Status, string> = {
  open: "bg-slate-500",
  assess: "bg-indigo-600",
  waiting: "bg-amber-600",
  doing: "bg-primary",
  done: "bg-teal-600",
  qc1: "bg-violet-500",
  qc2: "bg-fuchsia-500",
  complete: "bg-success",
};

export function StatusBadge({ status, className }: { status: Status; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-medium border",
        STYLES[status],
        className,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", DOT_STYLES[status])} />
      {STATUS_LABEL[status]}
    </span>
  );
}

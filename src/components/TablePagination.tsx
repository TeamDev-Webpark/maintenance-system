import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

import { TABLE_PAGE_SIZE } from "@/lib/tablePageSize";

export function useTablePagination<T>(items: readonly T[], resetKey = "") {
  const [selection, setSelection] = useState({ page: 1, resetKey });
  const totalPages = Math.max(1, Math.ceil(items.length / TABLE_PAGE_SIZE));
  const page = selection.resetKey === resetKey ? Math.min(selection.page, totalPages) : 1;
  if (selection.page !== page || selection.resetKey !== resetKey) {
    setSelection({ page, resetKey });
  }

  const start = (page - 1) * TABLE_PAGE_SIZE;
  const rows = items.slice(start, start + TABLE_PAGE_SIZE);
  return {
    rows,
    page,
    totalPages,
    start,
    total: items.length,
    setPage: (next: number) => setSelection({ page: Math.max(1, Math.min(next, totalPages)), resetKey }),
  };
}

export function TablePagination({ pagination }: { pagination: ReturnType<typeof useTablePagination> }) {
  const { page, totalPages, start, rows, total, setPage } = pagination;
  if (totalPages <= 1) return null;

  return (
    <div className="col-span-full flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2 text-sm">
      <span className="text-muted-foreground" aria-live="polite">แสดง {start + 1}–{start + rows.length} จาก {total} รายการ</span>
      <nav aria-label="แบ่งหน้าตาราง" className="flex items-center gap-2">
        <Button type="button" size="sm" variant="outline" aria-label="หน้าก่อนหน้า" disabled={page === 1} onClick={() => setPage(page - 1)}>
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </Button>
        <span className="tabular-nums">{page} / {totalPages}</span>
        <Button type="button" size="sm" variant="outline" aria-label="หน้าถัดไป" disabled={page === totalPages} onClick={() => setPage(page + 1)}>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </nav>
    </div>
  );
}

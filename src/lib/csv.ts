export function serializeCsv(rows: readonly (readonly (string | number | null | undefined)[])[]): string {
  return rows.map((row) => row.map((cell) => {
    if (cell == null) return "";
    if (typeof cell === "number") return Number.isFinite(cell) ? String(cell) : "";
    const text = /^[\s\u0000-\u001f]*[=+\-@＝＋－＠]/u.test(cell) || /^[\t\r\n]/.test(cell) ? `'${cell}` : cell;
    return `"${text.replace(/"/g, '""')}"`;
  }).join(",")).join("\r\n");
}

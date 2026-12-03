import ExcelJS from "exceljs";
import type { RowDataPacket } from "mysql2";
import { getSessionUserId } from "@/lib/auth";
import { pool } from "@/lib/db";
import { PLATFORMS } from "@/app/components/schedules/types";

interface Publication extends RowDataPacket {
  title: string;
  platform: string;
  scheduled_for: Date;
  is_uploaded: number;
  uploaded_at: Date | null;
}

function csvCell(value: string) {
  const literal = /^[\s\uFEFF]*[=+@\-＝＋＠－]|^[\t\r\n]/u.test(value) ? "'" + value : value;
  return '"' + literal.replaceAll('"', '""') + '"';
}

export async function GET(req: Request) {
  const user = await getSessionUserId();
  if (!user) return Response.json({ error: "Silakan masuk kembali." }, { status: 401 });
  const params = new URL(req.url).searchParams;
  const start = new Date(params.get("start") || "");
  const end = new Date(params.get("end") || "");
  const platform = params.get("platform") || "all";
  const format = params.get("format");
  let calendar: Intl.DateTimeFormat;
  try {
    calendar = new Intl.DateTimeFormat("sv-SE", { timeZone: params.get("zone") || "Asia/Jakarta",
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    if (!(start < end) || !["csv", "xlsx"].includes(format || "") ||
      !(["all", "Twitter", ...PLATFORMS].includes(platform))) throw new Error();
  } catch {
    return Response.json({ error: "Filter laporan tidak valid." }, { status: 400 });
  }

  try {
    const [records] = await pool.execute<Publication[]>(`
      SELECT s.title, sp.platform, s.scheduled_for, sp.is_uploaded, sp.uploaded_at
      FROM schedules s JOIN schedule_platforms sp ON sp.schedule_id = s.id
      WHERE s.user_id = ? AND s.scheduled_for >= ? AND s.scheduled_for < ?
      ${platform === "all" ? "" : "AND sp.platform = ?"}
      ORDER BY s.scheduled_for, s.id, sp.platform`,
      platform === "all" ? [user, start, end] : [user, start, end, platform]);
    if (!records.length) return Response.json({ error: "Tidak ada publikasi untuk filter ini." }, { status: 404 });
    const rows = [["Judul konten", "Platform", "Jadwal tayang", "Status publikasi", "Waktu ditandai diunggah"],
      ...records.map(row => [row.title, row.platform === "Twitter" ? "X" : row.platform,
        calendar.format(row.scheduled_for), row.is_uploaded ? "Sudah diunggah" : "Belum diunggah",
        row.uploaded_at ? calendar.format(row.uploaded_at) : ""])];
    const range = [start, new Date(end.getTime() - 1)].map(d => calendar.format(d).slice(0, 10)).join("_");
    const headers = { "Content-Disposition": `attachment; filename="publikasi_${range}.${format}"`, "Cache-Control": "private, no-store" };
    if (format === "csv") return new Response("\uFEFF" + rows.map(row => row.map(csvCell).join(",")).join("\r\n"), {
      headers: { ...headers, "Content-Type": "text/csv; charset=utf-8" },
    });
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Publikasi");
    sheet.addRows(rows);
    [42, 16, 24, 20, 26].forEach((width, i) => { sheet.getColumn(i + 1).width = width; });
    return new Response(new Uint8Array(await workbook.xlsx.writeBuffer()), { headers: {
      ...headers, "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    } });
  } catch {
    return Response.json({ error: "Laporan gagal dibuat. Silakan coba lagi." }, { status: 500 });
  }
}

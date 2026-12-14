import { redirect } from "next/navigation";

import { readSchedulePlatforms } from "@/lib/schedule-platforms";
import { publicationPhase, toDate } from "@/app/components/schedules/meta";
import { pool } from "@/lib/db";

import { getSessionUserId } from "@/lib/auth";

import DashboardPage, {
  type MonthBucket,
} from "@/app/components/schedules/DashboardPage";

import type { Platform } from "@/app/components/schedules/types";

interface ScheduleRow {
  id: string;
  title: string;
  status: string;
  scheduled_for: Date | string | null;
}

type ScheduleState = "done" | "overdue" | "pending" | "draft";

const PLATFORMS: Platform[] = ["Instagram", "TikTok", "Facebook"];

const emptyYear = (): MonthBucket[] =>
  Array.from({ length: 12 }, () => ({ done: 0, pending: 0, overdue: 0 }));

export default async function DashboardRoute() {
  // Ambil user dari session lokal
  const userId = await getSessionUserId();

  // Belum login → ke halaman login
  if (!userId) {
    redirect("/login");
  }

  // =========================================================
  // 1. Ambil schedules + platform milik user
  // =========================================================

  const [scheduleRows] = await pool.execute(
    `
    SELECT
      id,
      title,
      status,
      scheduled_for
    FROM schedules
    WHERE user_id = ?
    ORDER BY
      scheduled_for IS NULL ASC,
      scheduled_for ASC
    `,
    [userId],
  );

  const schedules = scheduleRows as ScheduleRow[];
  const platformList = await readSchedulePlatforms(userId);

  // =========================================================
  // 2. Kelompokkan platform per schedule + hitung per platform
  // =========================================================

  const platformsBySchedule = new Map<string, typeof platformList>();

  const platformStats = Object.fromEntries(
    PLATFORMS.map((p) => [p, { total: 0, uploaded: 0 }]),
  ) as Record<Platform, { total: number; uploaded: number }>;

  for (const row of platformList) {
    const list = platformsBySchedule.get(row.schedule_id) ?? [];
    list.push(row);
    platformsBySchedule.set(row.schedule_id, list);

    if (platformStats[row.platform]) {
      platformStats[row.platform].total++;
      if (row.is_uploaded) platformStats[row.platform].uploaded++;
    }
  }

  // =========================================================
  // 3. Klasifikasi tiap schedule (sumber kebenaran: checklist + waktu)
  // =========================================================

  const now = new Date();
  const currentYear = now.getFullYear();

  const stats = {
    totalKonten: schedules.length,
    terjadwal: 0,
    terlewat: 0,
    terbit: 0,
    draft: 0,
  };

  const monthlyByYear: Record<string, MonthBucket[]> = {};
  const yearSet = new Set<number>([currentYear]);

  const upcoming: {
    id: string;
    title: string;
    scheduled_for: string;
    schedule_platforms: { platform: Platform; is_uploaded: boolean }[];
    phase: string | null;
  }[] = [];

  for (const schedule of schedules) {
    const platforms = platformsBySchedule.get(schedule.id) ?? [];
    const when = toDate(schedule.scheduled_for);

    const allUploaded =
      schedule.status === "published" ||
      (platforms.length > 0 && platforms.every((p) => p.is_uploaded));

    const phase = when && publicationPhase(platforms, when, now);
    let state: ScheduleState;

    if (allUploaded) {
      state = "done";
    } else if (!when) {
      state = "draft"; // belum punya tanggal
    } else {
      state = when < now && !phase ? "overdue" : "pending";
    }

    // Statistik ringkas
    if (state === "done") stats.terbit++;
    else if (state === "overdue") stats.terlewat++;
    else if (state === "pending") stats.terjadwal++;
    else stats.draft++;

    // Aktivitas per bulan (semua tahun)
    if (when && state !== "draft") {
      const year = when.getFullYear();
      yearSet.add(year);

      const key = String(year);
      monthlyByYear[key] ??= emptyYear();
      monthlyByYear[key][when.getMonth()][state]++;
    }

    // Jadwal mendatang
    if (when && state === "pending") {
      upcoming.push({
        id: schedule.id,
        title: schedule.title,
        scheduled_for: when.toISOString(),
        phase,
        schedule_platforms: platforms.map(({ platform, is_uploaded }) => ({ platform, is_uploaded })),
      });
    }
  }

  for (const year of yearSet) {
    monthlyByYear[String(year)] ??= emptyYear();
  }

  const years = [...yearSet].sort((a, b) => a - b);

  const upcomingSchedules = upcoming.slice(0, 3);

  // =========================================================
  // 4. Tampilkan Dashboard
  // =========================================================

  return (
    <DashboardPage
      stats={stats}
      platformStats={platformStats}
      monthlyByYear={monthlyByYear}
      years={years}
      upcomingSchedules={upcomingSchedules}
    />
  );
}

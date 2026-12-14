import { redirect } from "next/navigation";

import { readSchedulePlatforms } from "@/lib/schedule-platforms";
import { pool } from "@/lib/db";

import { getSessionUser } from "@/lib/auth";

import SchedulePage from "./SchedulePage";

import type { Schedule, Template } from "@/app/components/schedules/types";

export default async function ScheduleRoute() {
  // =====================================================
  // 1. Ambil user dari session lokal
  // =====================================================

  const user = await getSessionUser();

  // Belum login → ke halaman login
  if (!user) {
    redirect("/login");
  }

  const userId = user.id;

  // =====================================================
  // 2. Ambil schedules dan templates dari MySQL
  // =====================================================

  const [scheduleRows, templateRows] = await Promise.all([
    pool.execute(
      `
        SELECT
          id,
          user_id,
          template_id,
          title,
          caption,
          image_url,
          status,
          scheduled_for,
          created_at,
          updated_at
        FROM schedules
        WHERE user_id = ?
        ORDER BY
          scheduled_for IS NULL ASC,
          scheduled_for ASC
        `,
      [userId],
    ),

    pool.execute(
      `
        SELECT
          id,
          user_id,
          name,
          content,
          platform,
          created_at,
          updated_at
        FROM templates
        WHERE user_id = ?
        ORDER BY name ASC
        `,
      [userId],
    ),
  ]);

  // =====================================================
  // 3. Ambil hasil query
  // =====================================================

  const schedulesData = scheduleRows[0] as Schedule[];
  const templatesData = templateRows[0] as Template[];
  const platforms = schedulesData.length ? await readSchedulePlatforms(userId) : [];
  const schedulesWithPlatforms = schedulesData.map(schedule => ({
    ...schedule,
    schedule_platforms: platforms.filter(platform => platform.schedule_id === schedule.id),
  }));

  // =====================================================
  // 6. Tampilkan SchedulePage
  // =====================================================

  return (
    <SchedulePage
      initialSchedules={schedulesWithPlatforms}
      initialTemplates={templatesData}
      userId={userId}
    />
  );
}

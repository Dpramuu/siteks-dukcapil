import { NextResponse, type NextRequest } from "next/server";

import { randomUUID } from "crypto";

import { jwtVerify } from "jose";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { readTikTok } from '@/lib/tiktok';
import { BufferError, getBufferTikTokChannel } from '@/lib/buffer-tiktok';
import { FacebookAccessError, getFacebookPageId } from "@/lib/facebook";
import { getInstagramAccountId } from "@/lib/instagram";
import { pool } from "@/lib/db";

import { getSessionUserId } from "@/lib/auth";

import type { Platform, ScheduleInsert } from "@/app/components/schedules/types";

const PLATFORMS = ["Instagram", "TikTok", "Facebook"] as const;

// Konversi ISO date menjadi format MySQL DATETIME
function toMySQLDateTime(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  const seconds = String(date.getSeconds()).padStart(2, "0");

  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}

// POST /api/schedules
export async function POST(request: NextRequest) {
  let connection: PoolConnection | undefined;
  try {
    // =====================================================
    // 1. Ambil user dari session lokal
    // =====================================================

    const userId = await getSessionUserId();

    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // =====================================================
    // 2. Ambil data dari request
    // =====================================================

    const body: ScheduleInsert = await request.json();

    // =====================================================
    // 3. Validasi data
    // =====================================================

    if (!body.title?.trim()) {
      return NextResponse.json({ error: "title wajib diisi" }, { status: 400 });
    }

    if (
      body.status !== undefined &&
      body.status !== "draft" &&
      body.status !== "scheduled" &&
      body.status !== "published"
    ) {
      return NextResponse.json(
        { error: "Status tidak valid" },
        { status: 400 },
      );
    }

    const imageUrl = body.image_url;
    if (imageUrl !== undefined && imageUrl !== null) {
      if (typeof imageUrl !== "string") {
        return NextResponse.json(
          { error: "image_url harus berupa string" },
          { status: 400 },
        );
      }
      if (imageUrl.length > 500) {
        return NextResponse.json(
          { error: "image_url maksimal 500 karakter" },
          { status: 400 },
        );
      }
    }

    // =====================================================
    // 4. Konversi scheduled_for ke format MySQL
    // =====================================================

    const scheduledFor = toMySQLDateTime(body.scheduled_for);

    // =====================================================
    // 5. Buat ID schedule
    // =====================================================

    const scheduleId = randomUUID();

    // =====================================================
    // 6. Insert schedule ke MySQL
    // =====================================================

    // =====================================================
    // 7. Insert platform yang dipilih
    // =====================================================

    let platformsToInsert: readonly Platform[] = PLATFORMS;

    if (body.platforms !== undefined) {
      if (!Array.isArray(body.platforms) || body.platforms.length === 0) {
        return NextResponse.json(
          { error: "Pilih minimal 1 platform tujuan upload" },
          { status: 400 },
        );
      }

      const filtered = body.platforms.filter((p): p is Platform =>
        (PLATFORMS as readonly string[]).includes(p),
      );

      if (filtered.length === 0) {
        return NextResponse.json(
          { error: "Platform yang dipilih tidak valid" },
          { status: 400 },
        );
      }

      platformsToInsert = Array.from(new Set(filtered));
    }

    if (body.tiktokMode !== undefined && (!['draft', 'buffer'].includes(body.tiktokMode) || !body.tiktokMediaRef))
      return NextResponse.json({ error: "Pilih cara publikasi TikTok dan unggah ulang video." }, { status: 400 });
    const accounts = new Map<Platform, string>();
    for (const platform of ["Instagram", "Facebook", "TikTok"] as const) {
      const reference = platform === "Instagram" ? body.instagramImageRef : platform === "Facebook" ? body.facebookMediaRef : body.tiktokMediaRef;
      if (reference === undefined) continue;
      if (!scheduledFor || body.status === "draft" || body.status === "published" || !platformsToInsert.includes(platform))
        return NextResponse.json({ error: `Pilih ${platform} dan tentukan waktu tayang.` }, { status: 400 });
      try {
        if (!process.env.AUTH_SECRET) throw new Error();
        const { payload } = await jwtVerify(reference, new TextEncoder().encode(process.env.AUTH_SECRET),
          { algorithms: ["HS256"], audience: platform === "TikTok" ? "schedule-video" : ["schedule-caption", "schedule-video"], subject: userId });
        if (!imageUrl || payload.url !== imageUrl) throw new Error();
      } catch {
        return NextResponse.json({ error: "Unggah kembali media untuk publikasi otomatis." }, { status: 400 });
      }
      try {
        if (platform === "TikTok") {
          if (body.tiktokMode === "buffer") {
            if ((body.caption?.trim().length ?? 0) > 2200)
              return NextResponse.json({ error: "Caption video TikTok maksimal 2.200 karakter." }, { status: 400 });
            const channel = await getBufferTikTokChannel();
            accounts.set(platform, 'buffer:' + channel.id);
            continue;
          }
          const session = await readTikTok(userId);
          if (typeof session.account !== "string" || session.scope !== "video.upload")
            return NextResponse.json({error:"Hubungkan kembali akun melalui menu Akun TikTok sebelum menjadwalkan."},{status:409});
          accounts.set(platform,session.account);
          continue;
        }
        accounts.set(platform, await (platform === "Instagram" ? getInstagramAccountId() : getFacebookPageId()));
      } catch (error) {
        if (error instanceof FacebookAccessError || error instanceof BufferError)
          return NextResponse.json({ error: error.message }, { status: 503 });
        return NextResponse.json({ error: `Akun ${platform} gagal diakses. Periksa koneksi dan access token server.` }, { status: 503 });
      }
    }
    connection = await pool.getConnection();
    await connection.beginTransaction();
    await connection.execute(
      `
      INSERT INTO schedules (
        id,
        user_id,
        template_id,
        title,
        caption,
        image_url,
        status,
        scheduled_for
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        scheduleId,
        userId,
        body.template_id ?? null,
        body.title.trim(),
        body.caption?.trim() || null,
        imageUrl ?? null,
        body.status ?? "scheduled",
        scheduledFor,
      ],
    );

    const deliveryStates = new Map<string, string>();
    for (const platform of platformsToInsert) {
      const platformId = randomUUID();
      await connection.execute(
        `
        INSERT INTO schedule_platforms (
          id,
          schedule_id,
          platform,
          is_uploaded,
          uploaded_at
        )
        VALUES (?, ?, ?, ?, ?)
        `,
        [platformId, scheduleId, platform, false, null],
      );
      const account = accounts.get(platform);
      if (account) {
        const state = platform === "TikTok" && body.tiktokMode !== "buffer" ? "draft_queued" : "queued";
        await connection.execute("INSERT INTO instagram_publications (platform_id, account_id, state) VALUES (?, ?, ?)", [platformId, account, state]);
        deliveryStates.set(platformId, state);
      }
    }
    await connection.commit();
    connection.release();
    connection = undefined;

    // =====================================================
    // 8. Ambil schedule yang baru dibuat
    // =====================================================

    const [schedules] = await pool.execute<RowDataPacket[]>(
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
      WHERE id = ?
        AND user_id = ?
      LIMIT 1
      `,
      [scheduleId, userId],
    );

    if (schedules.length === 0) {
      return NextResponse.json(
        {
          error: "Schedule gagal ditemukan setelah dibuat",
        },
        { status: 500 },
      );
    }

    const schedule = schedules[0];

    // =====================================================
    // 9. Ambil semua platform schedule
    // =====================================================

    const [platforms] = await pool.execute<RowDataPacket[]>(
      `
      SELECT
        id,
        schedule_id,
        platform,
        is_uploaded,
        uploaded_at,
        created_at,
        updated_at
      FROM schedule_platforms
      WHERE schedule_id = ?
      ORDER BY created_at ASC
      `,
      [scheduleId],
    );

    // =====================================================
    // 10. Gabungkan schedule + platform
    // =====================================================

    const full = {
      ...schedule,
      schedule_platforms: platforms.map(platform => ({
        ...platform,
        delivery_state: deliveryStates.get(platform.id) ?? null,
      })),
    };

    // =====================================================
    // 11. Return response
    // =====================================================

    return NextResponse.json(full, {
      status: 201,
    });
  } catch (error) {
    if (connection) {
      try { await connection.rollback(); } finally { connection.release(); }
    }
    if (error && typeof error === "object" && "code" in error && error.code === "ER_NO_SUCH_TABLE")
      return NextResponse.json({ error: "Tabel jadwal belum lengkap. Jalankan penyiapan database Instagram." }, { status: 503 });

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Terjadi kesalahan saat membuat schedule",
      },
      { status: 500 },
    );
  }
}

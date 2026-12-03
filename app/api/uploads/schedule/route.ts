import { randomUUID } from "node:crypto";
import { v2 as cloudinary } from "cloudinary";
import { SignJWT } from "jose";
import { getSessionUserId } from "@/lib/auth";

export async function POST(req: Request) {
  const user = await getSessionUserId();
  if (!user) return Response.json({ error: "Silakan masuk kembali." }, { status: 401 });
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET, AUTH_SECRET } = process.env;
  if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET || !AUTH_SECRET)
    return Response.json({ error: "Konfigurasi upload belum lengkap." }, { status: 503 });

  try {
    const file = (await req.formData()).get("file");
    const video = file instanceof File && file.type === "video/mp4";
    if (!(file instanceof File) || !["image/jpeg", "image/png", "image/webp", "video/mp4"].includes(file.type) || !file.size || file.size > 10 * 1024 * 1024)
      return Response.json({ error: "Gunakan JPG, PNG, WebP, atau MP4 hingga 10 MB." }, { status: 400 });

    cloudinary.config({ cloud_name: CLOUDINARY_CLOUD_NAME, api_key: CLOUDINARY_API_KEY, api_secret: CLOUDINARY_API_SECRET });
    const bytes = Buffer.from(await file.arrayBuffer());
    const url = await new Promise<string>((resolve, reject) => {
      cloudinary.uploader.upload_stream({
        public_id: `simanten/schedules/${randomUUID()}`,
        resource_type: video ? "video" : "image", allowed_formats: video ? ["mp4"] : ["jpg", "jpeg", "png", "webp"], overwrite: false,
      }, (error, result) => {
        if (error || !result) reject(new Error("Upload gagal"));
        else resolve(result.secure_url);
      }).end(bytes);
    });
    const imageRef = await new SignJWT({ url }).setProtectedHeader({ alg: "HS256" })
      .setAudience(video ? "schedule-video" : "schedule-caption").setSubject(user)
      .sign(new TextEncoder().encode(AUTH_SECRET));
    return Response.json({ success: true, url, imageRef });
  } catch {
    return Response.json({ error: "Media gagal diunggah. Silakan coba lagi." }, { status: 502 });
  }
}

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { mkdir, writeFile } from "fs/promises";
import { join } from "path";
import { randomUUID } from "crypto";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const runtime = "nodejs";

const MAX_FILE_SIZE = 15 * 1024 * 1024;
const FOLDER_PATTERN = /^[a-z0-9-]{1,40}$/;
const EXTENSIONS = {
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

const cleanEnv = (value) => (value || "").trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");

const getS3Config = () => {
  const accessKeyId = (process.env.AWS_ACCESS_KEY || "").trim();
  const secretAccessKey = (process.env.AWS_SECRET_KEY || "").trim();
  const endpoint = cleanEnv(process.env.NEXT_PUBLIC_AWS_ENDPOINT);
  const bucket = cleanEnv(process.env.NEXT_PUBLIC_AWS_BUCKET_NAME);

  if (!accessKeyId || !secretAccessKey || !endpoint || !bucket) return null;
  return { accessKeyId, secretAccessKey, endpoint, bucket };
};

let s3Client = null;
const getS3Client = ({ accessKeyId, secretAccessKey, endpoint }) => {
  if (!s3Client) {
    s3Client = new S3Client({
      region: process.env.AWS_REGION || "us-east-1",
      credentials: { accessKeyId, secretAccessKey },
      endpoint: `https://${endpoint}`,
      forcePathStyle: true,
      // AWS SDK 3.729+ adds CRC32 checksum headers to every upload by default.
      // S3-compatible storages such as ArvanCloud reject those requests, so
      // checksums are only sent when an operation explicitly requires them.
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
  }
  return s3Client;
};

const uploadToS3 = async (config, key, buffer, contentType) => {
  await getS3Client(config).send(
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: key,
      Body: buffer,
      ContentType: contentType,
      ContentLength: buffer.length,
    })
  );
  return `https://${config.endpoint}/${config.bucket}/${key}`;
};

const uploadToDisk = async (key, buffer) => {
  const parts = key.split("/");
  const dir = join(process.cwd(), "uploads", ...parts.slice(0, -1));
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, parts[parts.length - 1]), buffer);
  return `/api/uploads/${key}`;
};

export async function POST(request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get("token")?.value;
    if (!token) {
      return NextResponse.json({ error: "Unauthorized", message: "ابتدا وارد حساب خود شوید." }, { status: 401 });
    }

    const formData = await request.formData();
    const file = formData.get("file");

    if (!file || typeof file === "string") {
      return NextResponse.json({ error: "No file provided", message: "فایلی انتخاب نشده است." }, { status: 400 });
    }

    // Compressed blobs from browser-image-compression sometimes arrive with an
    // empty type; fall back to the extension of the original name.
    const originalName = String(formData.get("originalName") || file.name || "image");
    let contentType = (file.type || "").toLowerCase();
    if (!EXTENSIONS[contentType]) {
      const ext = originalName.toLowerCase().match(/\.(jpe?g|png|webp)$/)?.[1];
      contentType = ext ? (ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg") : contentType;
    }
    if (!EXTENSIONS[contentType]) {
      return NextResponse.json(
        { error: "Invalid file type", message: "فقط تصاویر JPG، PNG و WebP مجاز هستند." },
        { status: 400 }
      );
    }

    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "File too large", message: "حجم تصویر نباید بیشتر از ۱۵ مگابایت باشد." },
        { status: 413 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    // Keys use only ASCII characters: Persian file names caused signature
    // mismatches and broken URLs on some storages and in next/image.
    const rawFolder = String(formData.get("folder") || "").trim().toLowerCase();
    // بدون پوشه، مثل نسخه‌ی قبلی مستقیم در ریشه‌ی باکت ذخیره می‌شود
    const folder = FOLDER_PATTERN.test(rawFolder) ? rawFolder : "";
    const fileName = `${Date.now()}-${randomUUID().slice(0, 8)}${EXTENSIONS[contentType]}`;
    const key = folder ? `${folder}/${fileName}` : fileName;

    const s3Config = getS3Config();
    if (s3Config) {
      try {
        const url = await uploadToS3(s3Config, key, buffer, contentType);
        return NextResponse.json({ url });
      } catch (error) {
        console.error("S3 upload failed, saving on local disk instead:", error?.name, error?.message);
      }
    } else {
      console.warn("S3 storage is not configured (AWS_ACCESS_KEY, AWS_SECRET_KEY, NEXT_PUBLIC_AWS_ENDPOINT, NEXT_PUBLIC_AWS_BUCKET_NAME); saving upload on local disk.");
    }

    const url = await uploadToDisk(key, buffer);
    return NextResponse.json({ url });
  } catch (error) {
    console.error("Upload API error:", error);
    return NextResponse.json(
      { error: "Upload failed", message: "آپلود تصویر انجام نشد. دوباره تلاش کنید.", detail: error.message },
      { status: 500 }
    );
  }
}

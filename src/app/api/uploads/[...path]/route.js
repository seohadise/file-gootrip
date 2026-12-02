import { NextResponse } from "next/server";
import { readFile } from "fs/promises";
import { join, resolve, sep } from "path";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MIME_TYPES = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

const UPLOAD_ROOT = resolve(process.cwd(), "uploads");

export async function GET(_request, { params }) {
  try {
    const { path = [] } = await params;
    const filePath = resolve(join(UPLOAD_ROOT, ...path));

    if (!filePath.startsWith(UPLOAD_ROOT + sep)) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    const ext = filePath.match(/\.\w+$/)?.[0]?.toLowerCase() || "";
    const contentType = MIME_TYPES[ext];
    if (!contentType) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    const buffer = await readFile(filePath);

    return new NextResponse(buffer, {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }
}

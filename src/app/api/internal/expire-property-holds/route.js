import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

import connectDB from "@/config/db";
import { expirePropertyHolds } from "@/lib/property-booking-window";

export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ success: false }, { status: 503 });

  const expected = Buffer.from(`Bearer ${secret}`);
  const received = Buffer.from(request.headers.get("authorization") || "");
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
    return NextResponse.json({ success: false }, { status: 401 });
  }

  await connectDB();
  const expired = await expirePropertyHolds();
  return NextResponse.json({ success: true, expired }, { headers: { "Cache-Control": "no-store" } });
}

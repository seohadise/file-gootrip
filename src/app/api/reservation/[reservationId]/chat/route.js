import mongoose from "mongoose";
import { NextResponse } from "next/server";

import connectDB from "@/config/db";
import { getUser } from "@/lib/helpers";
import Reservation from "@/models/Reservation";

const CHAT_DURATION_MS = 30 * 60 * 1000;
const MESSAGE_LIMIT = 200;
const MAX_MESSAGE_LENGTH = 1000;
const OPEN_STATUSES = ["pending", "confirmed"];
const MESSAGE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const respond = (body, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

const notFound = () => respond({ message: "گفت‌وگوی رزرو پیدا نشد." }, 404);

const withParticipant = (handler) => async (request, { params }) => {
  try {
    await connectDB();

    const user = await getUser();
    if (!user) return respond({ message: "ابتدا وارد حساب خود شوید." }, 401);

    const { reservationId } = await params;
    if (!mongoose.isObjectIdOrHexString(reservationId)) return notFound();

    return await handler(request, user._id, {
      _id: reservationId,
      $or: [{ user: user._id }, { targetUser: user._id }],
    });
  } catch (error) {
    console.error("Reservation chat error:", error);
    return respond({ message: "ارتباط با گفت‌وگوی رزرو برقرار نشد." }, 500);
  }
};

export const GET = withParticipant(async (_request, userId, filter) => {
  const reservation = await Reservation.findOne(filter)
    .select("status createdAt holdExpiresAt chatMessages")
    .lean();

  if (!reservation) return notFound();

  const messages = reservation.chatMessages || [];
  const now = Date.now();
  const createdAt = reservation.createdAt?.getTime() ?? 0;
  const expiresAt = Math.min(createdAt + CHAT_DURATION_MS, reservation.holdExpiresAt?.getTime() ?? Infinity);
  const remainingMs = createdAt <= now ? Math.max(0, expiresAt - now) : 0;
  const canSend = remainingMs > 0 &&
    OPEN_STATUSES.includes(reservation.status) &&
    messages.length < MESSAGE_LIMIT;

  return respond({
    canSend,
    remainingMs,
    messages: messages.map(({ _id, sender, text, sentAt }) => ({
      id: _id.toString(),
      own: sender.equals(userId),
      text,
      sentAt,
    })),
  });
});

export const POST = withParticipant(async (request, userId, filter) => {
  const mediaType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (mediaType !== "application/json") {
    return respond({ message: "قالب پیام نامعتبر است." }, 415);
  }

  const body = await request.json().catch(() => null);
  const text = typeof body?.text === "string" ? body.text.trim() : "";

  if (!text || text.length > MAX_MESSAGE_LENGTH) {
    return respond({ message: "متن پیام باید بین ۱ تا ۱۰۰۰ نویسه باشد." }, 400);
  }

  const clientId = body?.clientId;
  if (typeof clientId !== "string" || !MESSAGE_ID_PATTERN.test(clientId)) {
    return respond({ message: "شناسهٔ پیام نامعتبر است." }, 400);
  }

  const identity = { sender: userId, clientId };
  const { modifiedCount } = await Reservation.updateOne(
    {
      ...filter,
      status: { $in: OPEN_STATUSES },
      chatMessages: { $not: { $elemMatch: identity } },
      [`chatMessages.${MESSAGE_LIMIT - 1}`]: { $exists: false },
      $expr: {
        $and: [
          { $gt: [{ $add: ["$createdAt", CHAT_DURATION_MS] }, "$$NOW"] },
          { $gt: [{ $ifNull: ["$holdExpiresAt", { $add: ["$createdAt", CHAT_DURATION_MS] }] }, "$$NOW"] },
          { $lte: ["$createdAt", "$$NOW"] },
        ],
      },
    },
    { $push: { chatMessages: { ...identity, text, sentAt: new Date() } } },
    { runValidators: true, timestamps: false },
  );

  if (modifiedCount) return respond({ success: true }, 201);
  if (await Reservation.exists({ ...filter, chatMessages: { $elemMatch: { ...identity, text } } })) {
    return respond({ success: true });
  }
  if (!(await Reservation.exists(filter))) return notFound();

  return respond({ message: "ارسال پیام در این گفت‌وگو بسته شده است." }, 409);
});

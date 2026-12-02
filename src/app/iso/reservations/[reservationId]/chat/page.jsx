import Link from "next/link";
import { notFound } from "next/navigation";
import mongoose from "mongoose";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import connectDB from "@/config/db";
import { getUser } from "@/lib/helpers";
import Reservation from "@/models/Reservation";
import User from "@/models/User";

export const metadata = { title: "گفت‌وگوی رزرو" };

const timestamp = new Intl.DateTimeFormat("fa-IR", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Tehran",
});

export default async function AdminReservationChat({ params }) {
  const { reservationId } = await params;
  if (!mongoose.isObjectIdOrHexString(reservationId)) notFound();

  await connectDB();
  const admin = await getUser();
  if (!admin?.isAdmin) notFound();

  const reservation = await Reservation.findById(reservationId)
    .select("user targetUser itemType chatMessages")
    .lean();

  if (!reservation) notFound();

  const participants = await User.find({
    _id: { $in: [reservation.user, reservation.targetUser].filter(Boolean) },
  }).select("fullName").lean();
  const names = new Map(participants.map(user => [String(user._id), user.fullName]));
  const messages = reservation.chatMessages || [];

  return (
    <section className="mx-auto w-full max-w-4xl space-y-4 sm:p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold sm:text-2xl">گفت‌وگوی رزرو</h1>
        <Button asChild variant="outline">
          <Link href="/iso/reservations">بازگشت به رزروها</Link>
        </Button>
      </div>
      <Card className="min-w-0">
        <CardHeader className="px-4 sm:px-6">
          <CardTitle className="text-start">پیام‌ها</CardTitle>
          <p className="text-sm text-muted-foreground">
            کد رزرو <bdi dir="ltr" className="break-all font-mono text-xs">{reservationId}</bdi>
          </p>
        </CardHeader>
        <CardContent className="px-4 sm:px-6">
          {messages.length === 0 ? (
            <p className="text-sm text-muted-foreground">هنوز پیامی ردوبدل نشده است.</p>
          ) : (
            <ol className="space-y-3">
              {messages.map(message => {
                const sender = String(message.sender);
                const guest = sender === String(reservation.user);
                const hostRole = reservation.itemType === "property" ? "میزبان" : "ارائه‌دهنده";
                const role = guest ? "مهمان" : sender === String(reservation.targetUser) ? hostRole : "فرستنده";
                const name = names.get(sender);
                return (
                  <li key={message._id.toString()} className="rounded-lg border bg-muted/30 px-3 py-3 sm:px-4">
                    <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-muted-foreground">
                      <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{name ? `${role} · ${name}` : role}</span>
                      <time dateTime={message.sentAt.toISOString()}>{timestamp.format(message.sentAt)}</time>
                    </div>
                    <p dir="auto" className="mt-2 whitespace-pre-wrap [overflow-wrap:anywhere] text-sm">{message.text}</p>
                  </li>
                );
              })}
            </ol>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

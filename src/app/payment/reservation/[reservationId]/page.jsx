import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import mongoose from "mongoose";

import { Button } from "@/components/ui/button";
import PropertyBookingWindow from "@/components/reservations/property-booking-window";
import connectDB from "@/config/db";
import { getUser } from "@/lib/helpers";
import Reservation from "@/models/Reservation";

export const metadata = { title: "پرداخت رزرو اقامتگاه" };

export default async function ReservationPaymentPage({ params }) {
  const { reservationId } = await params;
  if (!mongoose.isObjectIdOrHexString(reservationId)) notFound();

  await connectDB();
  const user = await getUser();
  if (!user) redirect("/auth");

  const reservation = await Reservation.findOne({
    _id: reservationId,
    user: user._id,
    itemType: "property",
    holdExpiresAt: { $type: "date" },
  }).select("amount status holdExpiresAt hostApprovedAt holdEndReason").lean();

  if (!reservation) notFound();

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-4 px-4 py-8 sm:px-6 md:py-14">
      <PropertyBookingWindow
        checkout
        initialTime={Date.now()}
        reservation={{ ...reservation, _id: reservation._id.toString() }}
      />
      <Button variant="outline" className="min-h-11 sm:self-center" asChild>
        <Link href={`/dashboard/user/orders/${reservationId}#reservation-chat`}>بازگشت به جزئیات و گفت‌وگو</Link>
      </Button>
    </main>
  );
}

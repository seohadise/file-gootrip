"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import axios from "axios";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

const digits = new Intl.NumberFormat("fa-IR", { minimumIntegerDigits: 2 });

export default function PropertyBookingWindow({ reservation, owner = false, checkout = false, initialTime, onChange }) {
  const router = useRouter();
  const [now, setNow] = useState(() => initialTime ?? Date.now());
  const endpoint = `/api/reservation/${reservation._id}`;
  const query = useQuery({
    queryKey: ["property-booking-window", reservation._id],
    queryFn: async ({ signal }) => {
      const { data } = await axios.get(endpoint, { signal });
      return data.data;
    },
    initialData: reservation,
    refetchInterval: (query) => query.state.data?.status === "pending" ? 4000 : false,
  });
  const booking = query.data;
  const remaining = Math.max(0, Math.ceil((new Date(booking.holdExpiresAt).getTime() - now) / 1000));
  const pending = booking.status === "pending";
  const open = pending && remaining > 0;
  const awaitingHost = !owner && open && !booking.hostApprovedAt;

  useEffect(() => {
    onChange?.(booking);
  }, [booking, onChange]);

  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [pending]);

  const action = useMutation({
    mutationFn: async (kind) => {
      if (kind === "wallet" || kind === "online") {
        const { data } = await axios.post("/api/payment/create", { holdReservationId: reservation._id, paymentMethod: kind });
        if (kind === "wallet") router.push(`/payment/success?paymentId=${data.paymentId}`);
        else window.location.assign(data.data.paymentUrl);
      } else if (kind === "cancelled") {
        await axios.post(`${endpoint}/cancel`);
      } else {
        await axios.post(`${endpoint}/status`, { status: kind });
      }
    },
    onSuccess: () => query.refetch(),
    onError: async (error) => {
      toast.error(error.response?.data?.message || "انجام درخواست ممکن نشد.");
      await query.refetch();
    },
  });

  let status = "در انتظار تأیید میزبان";
  if (booking.holdEndReason === "expired" || (pending && !open)) status = "مهلت پایان یافت و تاریخ‌ها آزاد شدند.";
  else if (booking.status === "cancelled") status = "درخواست لغو شد.";
  else if (booking.status === "rejected") status = "میزبان درخواست را رد کرد.";
  else if (!pending) status = "رزرو نهایی شد.";
  else if (booking.hostApprovedAt) status = owner
    ? "درخواست را تأیید کرده‌اید. در انتظار پرداخت مهمان."
    : "میزبان درخواست را تأیید کرد. در مهلت باقی‌مانده پرداخت کنید.";

  return (
    <Card className={checkout ? "min-w-0" : "mb-6 min-w-0"}>
      <CardHeader className="px-4 sm:px-6">
        {checkout ? (
          <h1 className="text-center font-semibold leading-relaxed">پرداخت رزرو اقامتگاه</h1>
        ) : (
          <CardTitle className="text-start leading-relaxed">
            {awaitingHost ? "درخواست رزرو شما برای میزبان ارسال شد!" : "وضعیت درخواست رزرو"}
          </CardTitle>
        )}
      </CardHeader>
      <CardContent className="space-y-3 px-4 sm:px-6">
        {!awaitingHost && <p role="status" className="text-sm leading-relaxed">{status}</p>}
        {open && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2 text-sm">
            <span>{awaitingHost ? "۳۰ دقیقه" : booking.hostApprovedAt ? "مهلت پرداخت" : "مهلت بررسی میزبان"}</span>
            <time dir="ltr" dateTime={`PT${remaining}S`} className="font-semibold tabular-nums">
              {digits.format(Math.floor(remaining / 60))}:{digits.format(remaining % 60)}
            </time>
          </div>
        )}
        {awaitingHost && (
          <CardDescription className="text-start leading-relaxed">
            میزبان در زمان مقرر درخواست شما را بررسی کرده و نتیجه از طریق پیامک به اطلاع شما خواهد رسید. پرداخت و رزرو نهایی پس از تایید میزبان امکان‌پذیر است.
          </CardDescription>
        )}
        {checkout && open && booking.hostApprovedAt && (
          <p className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm">
            <span>مبلغ قابل پرداخت</span>
            <strong>{booking.amount.toLocaleString("fa-IR")} تومان</strong>
          </p>
        )}
      </CardContent>
      {open && (
        <CardFooter className="flex-col items-stretch gap-2 px-4 sm:flex-row sm:flex-wrap sm:items-center sm:px-6 [&>[data-slot=button]]:min-h-11 sm:[&>[data-slot=button]]:min-h-9">
          {owner ? (
            <>
              {!booking.hostApprovedAt && (
                <Button disabled={action.isPending} onClick={() => action.mutate("confirmed")}>تأیید برای پرداخت</Button>
              )}
              <Button variant="destructive" disabled={action.isPending} onClick={() => action.mutate("rejected")}>رد درخواست</Button>
            </>
          ) : (
            <>
              {booking.hostApprovedAt && (checkout ? (
                <>
                  <Button disabled={action.isPending} onClick={() => action.mutate("online")}>پرداخت آنلاین</Button>
                  <Button variant="outline" disabled={action.isPending} onClick={() => action.mutate("wallet")}>پرداخت از کیف پول</Button>
                </>
              ) : (
                <Button asChild>
                  <Link href={`/payment/reservation/${reservation._id}`}>رفتن به صفحه پرداخت</Link>
                </Button>
              ))}
              {awaitingHost && !checkout && (
                <Button variant="outline" asChild>
                  <a href="#reservation-chat">گفت‌وگو با میزبان</a>
                </Button>
              )}
              <Button variant="outline" disabled={action.isPending} onClick={() => action.mutate("cancelled")}>لغو درخواست</Button>
            </>
          )}
        </CardFooter>
      )}
    </Card>
  );
}

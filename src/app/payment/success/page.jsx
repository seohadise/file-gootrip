"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { CheckCircle, ArrowLeft, Home, AlertTriangle } from "lucide-react";

function PaymentSuccessContent() {
  const searchParams = useSearchParams();
  const refId = searchParams.get("ref_id");
  const amount = searchParams.get("amount");
  const paymentId = searchParams.get("paymentId");
  const reservationParam = searchParams.get("reservationId");
  const warning = searchParams.get("warning");
  const [formattedAmount, setFormattedAmount] = useState("");
  const [paymentDetails, setPaymentDetails] = useState(null);
  const reservationId = paymentDetails?.reservationId || reservationParam;
  const reservationLink = /^[a-f0-9]{24}$/i.test(reservationId || "")
    ? `/dashboard/user/orders/${reservationId}#reservation-chat`
    : null;

  useEffect(() => {
    if (amount) {
      setFormattedAmount(Number(amount).toLocaleString("fa-IR"));
    }
  }, [amount]);

  // دریافت اطلاعات پرداخت اگر paymentId موجود باشد
  useEffect(() => {
    const fetchPaymentDetails = async () => {
      if (paymentId) {
        try {
          const response = await fetch(`/api/payment/${paymentId}`);
          if (response.ok) {
            const data = await response.json();
            if (data.success) {
              setPaymentDetails(data.data);
              if (!amount && data.data.amount) {
                setFormattedAmount(Number(data.data.amount).toLocaleString("fa-IR"));
              }
            }
          }
        } catch (error) {
          console.error("Error fetching payment details:", error);
        }
      }
    };

    fetchPaymentDetails();
  }, [paymentId, amount]);

  return (
    <div className="flex min-h-dvh items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-md shadow-lg border-green-100">
        <CardHeader className="border-b px-4 pb-6 text-center sm:px-6">
          <div className="mx-auto w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mb-4">
            <CheckCircle className="h-10 w-10 text-green-600" />
          </div>
          <CardTitle className="text-xl font-bold leading-relaxed text-green-700 sm:text-2xl">پرداخت موفقیت‌آمیز</CardTitle>
        </CardHeader>
        
        <CardContent className="space-y-4 px-4 sm:px-6">
          <div className="bg-green-50 p-4 rounded-lg">
            <p className="text-center text-green-800">
              {warning ? "پرداخت شما ثبت شد. جزئیات وضعیت را در پیام زیر بررسی کنید." : "پرداخت شما با موفقیت انجام شد و رزرو شما ثبت گردید."}
            </p>
          </div>

          {warning && (
            <div className="bg-yellow-50 border border-yellow-200 p-4 rounded-lg">
              <div className="flex items-center justify-center mb-2">
                <AlertTriangle className="h-5 w-5 text-yellow-600 mr-2" />
                <p className="text-center text-yellow-800">
                  {warning}
                </p>
              </div>
              <p className="text-center text-yellow-700 text-sm">
                لطفاً با پشتیبانی تماس بگیرید.
              </p>
            </div>
          )}
          
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
              <span className="text-gray-600">شناسه پرداخت:</span>
              <bdi dir="ltr" className="min-w-0 break-all text-sm font-bold">{refId || paymentDetails?.refId || "---"}</bdi>
            </div>

            {(formattedAmount || paymentDetails?.amount) && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
                <span className="text-gray-600">مبلغ پرداختی:</span>
                <span className="font-bold text-green-700">
                  {formattedAmount || Number(paymentDetails?.amount).toLocaleString("fa-IR")} تومان
                </span>
              </div>
            )}

            {reservationId && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
                <span className="text-gray-600">شناسه رزرو:</span>
                <bdi dir="ltr" className="min-w-0 break-all font-mono text-xs font-bold text-blue-700">{reservationId}</bdi>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
              <span className="text-gray-600">وضعیت:</span>
              <span className="font-bold text-green-700">پرداخت شده</span>
            </div>

            <div className="flex justify-between items-center pb-2">
              <span className="text-gray-600">تاریخ:</span>
              <span className="font-bold">{new Date().toLocaleDateString("fa-IR")}</span>
            </div>
          </div>
        </CardContent>
        
        <CardFooter className="grid grid-cols-1 gap-2 px-4 sm:grid-cols-2 sm:px-6">
          <Button variant="outline" className="min-h-11 w-full min-w-0 whitespace-normal text-center" asChild>
            <Link href={reservationLink || "/dashboard/user/orders"}>
              <ArrowLeft className="h-4 w-4" />
              {reservationLink ? "جزئیات رزرو و گفت‌وگو" : "رزروهای من"}
            </Link>
          </Button>
          
          <Button className="min-h-11 w-full min-w-0 whitespace-normal text-center" asChild>
            <Link href="/">
              <Home className="h-4 w-4" />
              صفحه اصلی
            </Link>
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}

export default function PaymentSuccessPage() {
  return (
    <Suspense fallback={<div className="flex min-h-dvh items-center justify-center bg-muted/30 p-4">در حال بارگذاری...</div>}>
      <PaymentSuccessContent />
    </Suspense>
  );
}

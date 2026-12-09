"use client";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

import Link from "next/link";
import { Calendar, MapPin, Users, Clock, Package, Utensils, Home, Hash, Check, X, MessageCircle } from "lucide-react";
import { formatReservationDate, formatDate, getItemTypeName, getReservationStatusText, getReservationStatusColor } from "@/lib/reservation-utils";
import { useState } from "react";
import { useRouter } from "next/navigation";
import axios from "axios";
import { toast } from "sonner";
import { GUEST_CONTACT_HIDDEN_TEXT } from "@/lib/guest-contact";

const getItemTypeIcon = (type) => {
  switch (type) {
    case "property":
      return <Home className="w-4 h-4" />;
    case "bus":
      return <Package className="w-4 h-4" />;
    case "food":
      return <Utensils className="w-4 h-4" />;
    default:
      return <Hash className="w-4 h-4" />;
  }
};

const formatAmount = (amount) => {
  if (amount === undefined || amount === null) return "0";
  return amount.toLocaleString("fa-IR");
};

const PropertyReservationDetails = ({ reservation }) => (
  <>
    <div className="flex items-center gap-2 text-sm">
      <MapPin className="w-4 h-4" />
      <span>
        {reservation.itemDetails?.name || reservation.item?.name || "نام ملک در دسترس نیست"}
      </span>
    </div>

    <div className="flex items-center gap-2 text-sm">
      <Calendar className="w-4 h-4" />
      <span>
        {formatReservationDate(reservation)}
      </span>
    </div>

    {reservation.guests && (
      <div className="flex items-center gap-2 text-sm">
        <Users className="w-4 h-4" />
        <span>
          {reservation.guests.adults || 0} بزرگسال و{" "}
          {reservation.guests.children || 0} کودک
        </span>
      </div>
    )}
  </>
);

const BusReservationDetails = ({ reservation }) => (
  <>
    <div className="flex items-center gap-2 text-sm">
      <Package className="w-4 h-4" />
      <span>
        {reservation.itemDetails?.name || reservation.item?.name || "اتوبوس"}
      </span>
    </div>

    {reservation.itemDetails?.from && reservation.itemDetails?.to && (
      <div className="flex items-center gap-2 text-sm">
        <MapPin className="w-4 h-4" />
        <span>
          مسیر: {reservation.itemDetails.from.city} به {reservation.itemDetails.to.city}
        </span>
      </div>
    )}

    <div className="flex items-center gap-2 text-sm">
      <Calendar className="w-4 h-4" />
      <span>
        {formatReservationDate(reservation)}
      </span>
    </div>
  </>
);

const FoodReservationDetails = ({ reservation }) => (
  <>
    <div className="flex items-center gap-2 text-sm">
      <Utensils className="w-4 h-4" />
      <span>
        {reservation.itemDetails?.name || reservation.item?.name || "غذا"}
      </span>
    </div>

    <div className="flex items-center gap-2 text-sm">
      <Calendar className="w-4 h-4" />
      <span>
        {formatReservationDate(reservation)}
      </span>
    </div>

    {reservation.quantity && (
      <div className="flex items-center gap-2 text-sm">
        <Hash className="w-4 h-4" />
        <span>
          تعداد: {reservation.quantity}
        </span>
      </div>
    )}
  </>
);

const DETAILS_PATHS = {
  property: "/dashboard/property-owners/properties/reservations",
  bus: "/dashboard/bus-owners/reservations",
  food: "/dashboard/food-owners/reservations",
};

const getDetailsPath = (reservation) =>
  `${DETAILS_PATHS[reservation.itemType] || DETAILS_PATHS.property}/${reservation._id}`;

// Property requests with a 30-minute window stay "pending" after the host approves
// (hostApprovedAt is set and the guest gets time to pay), so the badge and the
// buttons must be derived from those fields, not from status alone.
const getBookingState = (reservation) => {
  const { status, holdExpiresAt, hostApprovedAt, holdEndReason } = reservation;
  if (status === "cancelled" && holdEndReason === "expired") {
    return { text: "منقضی شده", color: getReservationStatusColor("expired"), canDecide: false };
  }
  if (status === "pending" && holdExpiresAt) {
    if (new Date(holdExpiresAt) <= new Date()) {
      return { text: "منقضی شده", color: getReservationStatusColor("expired"), canDecide: false };
    }
    if (hostApprovedAt) {
      return { text: "تایید شد - در انتظار پرداخت مهمان", color: getReservationStatusColor("confirmed"), canDecide: false, awaitingPayment: true };
    }
    return { text: "در انتظار تایید شما", color: getReservationStatusColor("pending"), canDecide: true };
  }
  if (status === "confirmed" && holdExpiresAt) {
    return { text: "پرداخت شده - رزرو قطعی", color: getReservationStatusColor("completed"), canDecide: false };
  }
  return { text: getReservationStatusText(status), color: getReservationStatusColor(status), canDecide: status === "pending" };
};

const formatTime = (value) =>
  new Date(value).toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tehran" });

const ReservationCard = ({ reservation }) => {
  const router = useRouter();
  const [statusLoading, setStatusLoading] = useState(false);

  // اگر رزرو وجود نداشت، کارت خالی نمایش داده شود
  if (!reservation) {
    return (
      <Card>
        <CardContent className="p-6 text-center text-muted-foreground">
          اطلاعات رزرو در دسترس نیست
        </CardContent>
      </Card>
    );
  }

  const bookingState = getBookingState(reservation);

  const handleStatusChange = async (newStatus) => {
    if (statusLoading) return;

    setStatusLoading(true);
    try {
      const response = await axios.post(`/api/reservation/${reservation._id}/status`, {
        status: newStatus,
      });

      if (response.data.success) {
        if (reservation.holdExpiresAt) {
          toast.success(newStatus === "confirmed"
            ? "درخواست تایید شد. مهمان پیامک دریافت می‌کند و ۳۰ دقیقه برای پرداخت فرصت دارد."
            : "درخواست رد شد و تاریخ‌ها دوباره آزاد شدند.");
        } else {
          toast.success(`وضعیت رزرو با موفقیت به ${newStatus === "confirmed" ? "تایید شده" : "رد شده"} تغییر کرد`);
        }
        // بروزرسانی صفحه
        router.refresh();
      } else {
        toast.error(response.data.message || "خطا در تغییر وضعیت رزرو");
      }
    } catch (error) {
      console.error("Error changing reservation status:", error);
      toast.error("خطا در تغییر وضعیت رزرو. لطفاً دوباره تلاش کنید.");
    } finally {
      setStatusLoading(false);
    }
  };

  const renderReservationDetails = () => {
    switch (reservation.itemType) {
      case "property":
        return <PropertyReservationDetails reservation={reservation} />;
      case "bus":
        return <BusReservationDetails reservation={reservation} />;
      case "food":
        return <FoodReservationDetails reservation={reservation} />;
      default:
        return (
          <div className="text-sm text-muted-foreground">
            جزئیات رزرو در دسترس نیست
          </div>
        );
    }
  };

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <div className="flex items-center gap-2">
          <h3 className="font-bold flex items-center gap-1">
            {getItemTypeIcon(reservation.itemType)}
            رزرو {getItemTypeName(reservation.itemType)}
          </h3>
          <Badge className={bookingState.color}>
            {bookingState.text}
          </Badge>
        </div>
        <span className="text-sm text-muted-foreground">
          {formatDate(reservation.createdAt)}
        </span>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="space-y-2">
          {renderReservationDetails()}
        </div>

        <div className="pt-4 border-t">
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">
              اطلاعات رزرو کننده:
            </span>
            <div className="text-sm text-right">
              <p>{reservation.user?.fullName || "نامشخص"}</p>
              <p className="text-muted-foreground">
                {reservation.guestContactHidden ? GUEST_CONTACT_HIDDEN_TEXT : reservation.user?.number || "نامشخص"}
              </p>
            </div>
          </div>
        </div>

        <div className="pt-4 border-t">
          <div className="flex items-center justify-between">
            <span className="font-medium">مبلغ کل:</span>
            <span className="font-bold text-green-600">
              {formatAmount(reservation.amount || reservation.totalPrice)} تومان
            </span>
          </div>
          {(reservation.basePrice || reservation.commissionAmount) && (
            <div className="mt-1 text-xs text-muted-foreground">
              <div className="flex justify-between">
                <span>قیمت پایه:</span>
                <span>{formatAmount(reservation.basePrice)} تومان</span>
              </div>
              <div className="flex justify-between">
                <span>کارمزد:</span>
                <span>{formatAmount(reservation.commissionAmount)} تومان</span>
              </div>
            </div>
          )}
        </div>

        <div className="pt-4 border-t flex flex-col gap-2">
          {reservation.chat?.count > 0 && (
            <p className="flex items-center gap-1 text-sm">
              <MessageCircle className="w-4 h-4 text-muted-foreground" />
              {reservation.chat.count.toLocaleString("fa-IR")} پیام
              {reservation.chat.lastFromGuest && (
                <Badge className="mr-1 bg-blue-100 text-blue-800 hover:bg-blue-100">پیام جدید از مهمان</Badge>
              )}
            </p>
          )}
          <Button asChild variant="outline" className="w-full">
            <Link href={`${getDetailsPath(reservation)}#reservation-chat`}>
              <MessageCircle className="w-4 h-4" />
              مشاهده جزئیات و گفت‌وگو با مهمان
            </Link>
          </Button>
        </div>

        {bookingState.awaitingPayment && (
          <div className="pt-4 border-t text-sm text-blue-700 bg-blue-50 rounded-md p-3 leading-relaxed">
            شما این درخواست را تایید کرده‌اید. مهمان تا ساعت {formatTime(reservation.holdExpiresAt)} فرصت پرداخت دارد؛ پس از پرداخت، رزرو قطعی می‌شود.
          </div>
        )}

        {/* دکمه‌های تایید/رد برای رزروهای در انتظار */}
        {bookingState.canDecide && (
          <div className="pt-4 border-t">
            <div className="flex gap-2">
              <Button
                className="flex-1 bg-green-500 hover:bg-green-600"
                onClick={() => handleStatusChange("confirmed")}
                disabled={statusLoading}
              >
                <Check className="w-4 h-4 mr-2" />
                {statusLoading ? "در حال پردازش..." : "تایید رزرو"}
              </Button>
              <Button
                variant="destructive"
                className="flex-1"
                onClick={() => handleStatusChange("rejected")}
                disabled={statusLoading}
              >
                <X className="w-4 h-4 mr-2" />
                {statusLoading ? "در حال پردازش..." : "رد رزرو"}
              </Button>
            </div>
          </div>
        )}

      </CardContent>
    </Card>
  );
};

export default ReservationCard;

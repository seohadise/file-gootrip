import Link from "next/link";
import { notFound } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import connectDB from "@/config/db";
import { getUser } from "@/lib/helpers";
import Reservation from "@/models/Reservation";
import Property from "@/models/Property";
import User from "@/models/User";

export const metadata = { title: "گفت‌وگوهای رزرو" };
export const dynamic = "force-dynamic";

const PAGE_SIZE = 30;

const timestamp = new Intl.DateTimeFormat("fa-IR", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Tehran",
});
const digits = new Intl.NumberFormat("fa-IR");

const STATUS_LABELS = {
  pending: "در انتظار",
  confirmed: "تایید شده",
  cancelled: "لغو شده",
  completed: "تکمیل شده",
  rejected: "رد شده",
};
const TYPE_LABELS = { property: "اقامتگاه", bus: "اتوبوس", food: "غذا" };

export default async function AdminChatsPage({ searchParams }) {
  await connectDB();
  const admin = await getUser();
  if (!admin?.isAdmin) notFound();

  const params = await searchParams;
  const page = Math.max(1, Number.parseInt(params?.page, 10) || 1);

  const match = { "chatMessages.0": { $exists: true } };
  const [total, rows] = await Promise.all([
    Reservation.countDocuments(match),
    Reservation.aggregate([
      { $match: match },
      {
        $project: {
          user: 1,
          targetUser: 1,
          itemType: 1,
          itemId: 1,
          status: 1,
          createdAt: 1,
          messageCount: { $size: "$chatMessages" },
          lastMessage: { $arrayElemAt: ["$chatMessages", -1] },
        },
      },
      { $sort: { "lastMessage.sentAt": -1 } },
      { $skip: (page - 1) * PAGE_SIZE },
      { $limit: PAGE_SIZE },
    ]),
  ]);

  const userIds = rows.flatMap((row) => [row.user, row.targetUser]).filter(Boolean);
  const propertyIds = rows.filter((row) => row.itemType === "property").map((row) => row.itemId);
  const [users, properties] = await Promise.all([
    User.find({ _id: { $in: userIds } }).select("fullName number").lean(),
    Property.find({ _id: { $in: propertyIds } }).select("name").lean(),
  ]);
  const userMap = new Map(users.map((u) => [String(u._id), u]));
  const propertyMap = new Map(properties.map((p) => [String(p._id), p.name]));
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <section className="mx-auto w-full max-w-5xl space-y-4 sm:p-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold sm:text-2xl">گفت‌وگوهای رزرو</h1>
          <p className="text-sm text-muted-foreground">
            همهٔ پیام‌های ردوبدل‌شده بین مهمان و میزبان؛ جدیدترین گفت‌وگو بالاتر است.
          </p>
        </div>
        <Badge variant="secondary">{digits.format(total)} گفت‌وگو</Badge>
      </div>

      {rows.length === 0 ? (
        <Card>
          <CardContent className="p-6 text-center text-sm text-muted-foreground">
            هنوز گفت‌وگویی ثبت نشده است.
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-3">
          {rows.map((row) => {
            const id = String(row._id);
            const guest = userMap.get(String(row.user));
            const host = userMap.get(String(row.targetUser));
            const lastFromGuest = String(row.lastMessage?.sender) === String(row.user);
            const itemName = row.itemType === "property" ? propertyMap.get(String(row.itemId)) : null;
            return (
              <li key={id}>
                <Card className="min-w-0">
                  <CardContent className="space-y-3 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="font-semibold [overflow-wrap:anywhere]">
                          {itemName || TYPE_LABELS[row.itemType] || "رزرو"}
                        </span>
                        <Badge variant="outline">{STATUS_LABELS[row.status] || row.status}</Badge>
                        <Badge variant="secondary">{digits.format(row.messageCount)} پیام</Badge>
                      </div>
                      {row.lastMessage?.sentAt && (
                        <time className="text-xs text-muted-foreground" dateTime={new Date(row.lastMessage.sentAt).toISOString()}>
                          {timestamp.format(row.lastMessage.sentAt)}
                        </time>
                      )}
                    </div>
                    <div className="grid gap-1 text-sm sm:grid-cols-2">
                      <span className="[overflow-wrap:anywhere]">
                        مهمان: {guest?.fullName || "بدون نام"}{" "}
                        {guest?.number && <bdi dir="ltr" className="text-muted-foreground">{guest.number}</bdi>}
                      </span>
                      <span className="[overflow-wrap:anywhere]">
                        میزبان: {host?.fullName || "بدون نام"}{" "}
                        {host?.number && <bdi dir="ltr" className="text-muted-foreground">{host.number}</bdi>}
                      </span>
                    </div>
                    {row.lastMessage?.text && (
                      <p dir="auto" className="line-clamp-2 rounded-md bg-muted/50 px-3 py-2 text-sm [overflow-wrap:anywhere]">
                        <span className="font-medium">{lastFromGuest ? "مهمان: " : "میزبان: "}</span>
                        {row.lastMessage.text}
                      </p>
                    )}
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/iso/reservations/${id}/chat`}>مشاهدهٔ کامل گفت‌وگو</Link>
                    </Button>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      {pages > 1 && (
        <nav className="flex items-center justify-center gap-2" aria-label="صفحه‌بندی">
          {page > 1 ? (
            <Button asChild variant="outline" size="sm">
              <Link href={`/iso/chats?page=${page - 1}`}>قبلی</Link>
            </Button>
          ) : (
            <Button variant="outline" size="sm" disabled>قبلی</Button>
          )}
          <span className="text-sm">
            صفحه {digits.format(page)} از {digits.format(pages)}
          </span>
          {page < pages ? (
            <Button asChild variant="outline" size="sm">
              <Link href={`/iso/chats?page=${page + 1}`}>بعدی</Link>
            </Button>
          ) : (
            <Button variant="outline" size="sm" disabled>بعدی</Button>
          )}
        </nav>
      )}
    </section>
  );
}

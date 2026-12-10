import mongoose from "mongoose";

import Reservation from "@/models/Reservation";
import Property from "@/models/Property";
import User from "@/models/User";
import Payment from "@/models/Payment";
import Commission from "@/models/Commission";
import Transaction from "@/models/Transaction";
import {
    sendAllReservationNotifications,
    sendAllCancellationNotifications,
    sendConfirmationNotification,
    sendReservationRejectedSMSToUser,
    sendReservationConfirmedSMSToUser,
    sendSMSByPattern,
    BOOKING_APPROVED_PAYMENT_PATTERN,
} from "@/lib/sms-service";

const HOST_REVIEW_MS = 30 * 60 * 1000;
const GUEST_PAYMENT_MS = 30 * 60 * 1000;

export class BookingError extends Error {
    constructor(message, status = 409) {
        super(message);
        this.status = status;
    }
}

export const activePropertyBooking = (now = new Date()) => ({
    $or: [
        { status: { $in: ["confirmed", "completed"] } },
        { status: "pending", holdExpiresAt: null },
        { status: "pending", holdExpiresAt: { $gt: now } },
    ],
});

const overlap = (checkInDate, checkOutDate) => ({
    checkInDate: { $lt: checkOutDate },
    checkOutDate: { $gt: checkInDate },
});

const stayDate = (date) => new Date(date).toISOString().slice(0, 10);

const requireCalendar = (property, checkInDate, checkOutDate) => {
    const first = stayDate(checkInDate);
    const last = stayDate(checkOutDate);
    const includesNight = (date) => date && stayDate(date) >= first && stayDate(date) < last;
    if (!property || property.status !== "approved" || property.isAvailable === false ||
        (property.availabilityStartDate && first < stayDate(property.availabilityStartDate)) ||
        (property.availabilityEndDate && last > stayDate(new Date(property.availabilityEndDate.getTime() + 86400000))) ||
        property.calendarSettings?.some(day => includesNight(day.date) && (day.blocked || day.available === false)) ||
        property.availableDates?.some(day => includesNight(day.date) && day.isReserved)) {
        throw new BookingError("تاریخ‌های انتخاب‌شده در دسترس نیستند.");
    }
};

// تراکنش MongoDB فقط روی replica set یا mongos کار می‌کند. روی MongoDB تک‌نود (standalone)
// بدون تراکنش اجرا می‌کنیم تا ثبت رزرو با «خطای داخلی سرور» متوقف نشود.
let transactionsSupported;
const supportsTransactions = async () => {
    if (transactionsSupported !== undefined) return transactionsSupported;
    try {
        const hello = await mongoose.connection.db.admin().command({ hello: 1 });
        transactionsSupported = Boolean(hello.setName || hello.msg === "isdbgrid");
    } catch {
        return false;
    }
    if (!transactionsSupported) {
        console.warn("MongoDB replica set not detected; property bookings run without transactions.");
    }
    return transactionsSupported;
};

const transact = async (work) => (await supportsTransactions())
    ? mongoose.connection.transaction(work, { writeConcern: { w: "majority" } })
    : work(undefined);

const lockProperty = (id, session) =>
    Property.findOneAndUpdate({ _id: id }, { $inc: { bookingRevision: 1 } }, { session, timestamps: false });

const notify = async (reservation, event) => {
    try {
        const [guest, host, property] = await Promise.all([
            User.findById(reservation.user).select("fullName number").lean(),
            User.findById(reservation.targetUser).select("fullName number").lean(),
            Property.findById(reservation.itemId).select("name").lean(),
        ]);
        const itemName = property?.name || "اقامتگاه";
        const range = [reservation.checkInDate, reservation.checkOutDate]
            .map(date => date.toLocaleDateString("fa-IR", { timeZone: "Asia/Tehran" })).join(" تا ");
        const info = { userPhone: guest?.number, userName: guest?.fullName, ownerPhone: host?.number, ownerName: host?.fullName, itemType: "property", itemName };
        if (event === "requested") {
            await sendAllReservationNotifications({ ...info, itemName: `${itemName}، ${range}` });
        } else if (event === "approved") {
            const pattern = Number(process.env.BOOKING_APPROVED_SMS_PATTERN_ID || BOOKING_APPROVED_PAYMENT_PATTERN);
            if (Number.isSafeInteger(pattern) && pattern > 0 && guest?.number) {
                // الگوی اطلاع‌رسانی بدون لینک (ملی پیامک لینک پرداخت را در متغیر قبول نمی‌کند):
                // {0} نام اقامتگاه، {1} بازهٔ تاریخ. «;» جداکنندهٔ متغیرهاست و نباید داخل مقدار باشد.
                const clean = (value) => String(value).replace(/;/g, "،");
                await sendSMSByPattern(guest.number, pattern, [clean(itemName), clean(range)]);
            } else if (guest?.number) {
                // بدون الگوی اختصاصی، از الگوی موجود «تأیید رزرو» (437704) استفاده می‌شود تا مهمان بی‌خبر نماند.
                // متن آن الگو ثابت است: «درخواست رزرو ملک {0} شما توسط ملکدار {1} تایید شد سفر خوش!»
                // پس یادآوری پرداخت داخل پرانتز بعد از نام ملک می‌آید تا جمله به‌هم نریزد.
                await sendReservationConfirmedSMSToUser(
                    guest.number,
                    host?.fullName || "میزبان",
                    "property",
                    `${itemName} (برای قطعی شدن، تا ۳۰ دقیقه در سایت پرداخت کنید)`
                );
            }
        } else if (event === "confirmed") {
            await sendConfirmationNotification(info);
        } else if (event === "rejected") {
            if (guest?.number) await sendReservationRejectedSMSToUser(guest.number, "property", itemName, host?.fullName || "میزبان");
        } else if (["cancelled", "ownerCancelled"].includes(event) && !process.env.BOOKING_CANCELLED_SMS_PATTERN_ID) {
            await sendAllCancellationNotifications({ ...info, cancelledBy: event === "ownerCancelled" ? "owner" : "user" });
        } else {
            const pattern = event === "expired"
                ? process.env.BOOKING_EXPIRED_SMS_PATTERN_ID
                : process.env.BOOKING_CANCELLED_SMS_PATTERN_ID;
            if (pattern && guest?.number) await sendSMSByPattern(guest.number, Number(pattern), [itemName, range]);
            if (pattern && host?.number) {
                await sendSMSByPattern(host.number, Number(pattern), [itemName, range]);
            }
        }
    } catch (error) {
        console.error("Property booking notification failed:", error.message);
    }
};

export async function createPropertyHold({ item, user, checkInDate, checkOutDate, guests, quote }) {
    const result = await transact(async (session) => {
        const property = await lockProperty(item._id, session);
        requireCalendar(property, checkInDate, checkOutDate);
        const now = new Date();
        const booking = await Reservation.findOne({
            itemType: "property",
            itemId: item._id,
            ...overlap(checkInDate, checkOutDate),
            ...activePropertyBooking(now),
        }).session(session);
        if (booking) {
            if (booking.holdExpiresAt && booking.status === "pending" && booking.user.equals(user._id) &&
                +booking.checkInDate === +checkInDate && +booking.checkOutDate === +checkOutDate) {
                return { reservation: booking, created: false };
            }
            throw new BookingError("این تاریخ‌ها رزرو شده‌اند یا موقتاً در اختیار مهمان دیگری هستند.");
        }
        const [reservation] = await Reservation.create([{
            user: user._id,
            targetUser: property.owner,
            itemId: property._id,
            itemType: "property",
            itemModel: "Property",
            checkInDate,
            checkOutDate,
            guests,
            amount: quote.amount,
            totalPrice: quote.amount,
            holdExpiresAt: new Date(+now + HOST_REVIEW_MS),
            bookingQuote: quote,
        }], { session });
        if (!session) {
            // بدون تراکنش، دو درخواست هم‌زمان ممکن است هر دو ثبت شوند؛ درخواست دیرتر کنار می‌رود.
            const earlier = await Reservation.exists({
                _id: { $lt: reservation._id },
                itemType: "property",
                itemId: item._id,
                ...overlap(checkInDate, checkOutDate),
                ...activePropertyBooking(now),
            });
            if (earlier) {
                await Reservation.deleteOne({ _id: reservation._id });
                throw new BookingError("این تاریخ‌ها رزرو شده‌اند یا موقتاً در اختیار مهمان دیگری هستند.");
            }
        }
        return { reservation, created: true };
    });
    if (result.created) await notify(result.reservation, "requested");
    return result.reservation;
}

export async function expirePropertyHolds(filter = {}, limit = 30) {
    const query = { ...filter, status: "pending", holdExpiresAt: { $type: "date", $lte: new Date() } };
    const due = await Reservation.find(query).sort("holdExpiresAt").limit(limit).select("_id").lean();
    let count = 0;
    for (const { _id } of due) {
        const reservation = await Reservation.findOneAndUpdate({ ...query, _id }, {
            $set: { status: "cancelled", holdEndReason: "expired" },
        }, { new: true });
        if (reservation) {
            count += 1;
            await notify(reservation, "expired");
        }
    }
    return count;
}

export async function decidePropertyHold(id, userId, action) {
    const ownerAction = action !== "cancelled";
    const filter = { _id: id, [ownerAction ? "targetUser" : "user"]: userId, holdExpiresAt: { $ne: null } };
    await expirePropertyHolds(filter);
    const now = new Date();
    const update = action === "confirmed"
        ? { hostApprovedAt: now, holdExpiresAt: new Date(+now + GUEST_PAYMENT_MS) }
        : { status: action, holdEndReason: action };
    const changed = await Reservation.findOneAndUpdate({
        ...filter,
        status: "pending",
        holdExpiresAt: { $gt: now },
        ...(action === "confirmed" && { hostApprovedAt: null }),
    }, { $set: update }, { new: true });
    if (!changed) throw new BookingError("مهلت این درخواست تمام شده یا وضعیت آن قبلاً تغییر کرده است.");
    await notify(changed, action === "confirmed" ? "approved" : action);
    return changed;
}

const recordWallet = async (user, delta, payment, description, session, allowDebt = false) => {
    if (!delta) return;
    const [transaction] = await Transaction.create([{
        user, type: delta < 0 ? "expense" : "income", amount: Math.abs(delta),
        description, relatedId: payment._id, relatedModel: "Payment",
    }], { session });
    const filter = { _id: user, ...(delta < 0 && !allowDebt && { "wallet.balance": { $gte: -delta } }) };
    const result = await User.updateOne(filter, {
        $inc: { "wallet.balance": delta },
        $push: { "wallet.transactions": transaction._id },
    }, { session });
    if (!result.matchedCount) throw new BookingError("موجودی کیف پول برای پرداخت کافی نیست.");
};

const payableHold = async (id, userId, session) => {
    const reservation = await Reservation.findOne({
        _id: id,
        user: userId,
        status: "pending",
        holdExpiresAt: { $gt: new Date() },
        hostApprovedAt: { $type: "date" },
    }).select("+bookingQuote").session(session ?? null);
    if (!reservation) throw new BookingError("پرداخت فقط برای درخواست تأییدشده و در مهلت رزرو امکان‌پذیر است.");
    return reservation;
};

const paymentFields = (reservation) => ({
    user: reservation.user,
    targetUser: reservation.targetUser,
    propertyId: reservation.itemId,
    itemId: reservation.itemId,
    itemType: "property",
    checkInDate: reservation.checkInDate,
    checkOutDate: reservation.checkOutDate,
    guests: reservation.guests,
    bookingReservation: reservation._id,
    ...reservation.bookingQuote.toObject(),
});

async function finalizeBooking(reservation, payment, session) {
    const property = await lockProperty(reservation.itemId, session);
    requireCalendar(property, reservation.checkInDate, reservation.checkOutDate);
    if (!property.owner?.equals(reservation.targetUser)) throw new BookingError("مالک اقامتگاه تغییر کرده است.");
    const now = new Date();
    if (await Reservation.exists({
        _id: { $ne: reservation._id },
        itemType: "property",
        itemId: reservation.itemId,
        ...overlap(reservation.checkInDate, reservation.checkOutDate),
        ...activePropertyBooking(now),
    }).session(session)) throw new BookingError("تاریخ‌های رزرو دیگر در دسترس نیستند.");

    const ownerAmount = Math.max(payment.depositAmount - payment.commissionAmount, 0);
    const adminAmount = payment.amount - ownerAmount;
    const claimed = await Reservation.updateOne({
        _id: reservation._id,
        status: "pending",
        holdExpiresAt: { $gt: now },
        hostApprovedAt: { $type: "date" },
    }, {
        $set: {
            status: "confirmed",
            payment: payment._id,
            financialDetails: {
                basePrice: payment.basePrice, depositAmount: payment.depositAmount,
                taxAmount: payment.taxAmount, commissionAmount: payment.commissionAmount,
                ownerAmount, adminAmount, totalPaid: payment.amount, isPaid: true,
            },
        },
    }, { session });
    if (!claimed.matchedCount) throw new BookingError("مهلت پرداخت این درخواست گذشته است.");

    await Property.updateOne({ _id: property._id }, { $addToSet: { reservations: reservation._id } }, { session });
    await Commission.create([{
        reservation: reservation._id, payment: payment._id, user: reservation.targetUser,
        targetUser: reservation.user, itemType: "property", itemId: property._id,
        property: property._id, owner: reservation.targetUser, customer: reservation.user,
        baseAmount: payment.basePrice, commissionAmount: payment.commissionAmount,
        depositRate: payment.depositRate, depositAmount: payment.depositAmount,
        totalPaidAmount: payment.amount, remainingAmount: Math.max(payment.basePrice - payment.depositAmount, 0),
        paymentTrackingCode: payment.trackingCode, status: "collected", collectedAt: now,
    }], { session });
    await recordWallet(reservation.targetUser, ownerAmount, payment, "درآمد رزرو اقامتگاه", session);
    const admin = await User.findOne({ isAdmin: true }).select("_id").session(session);
    if (admin) {
        await recordWallet(admin._id, adminAmount, payment, "کارمزد و مالیات رزرو اقامتگاه", session);
        await Payment.updateOne({ _id: payment._id }, { $set: { bookingAdmin: admin._id } }, { session });
    }
}

export async function payPropertyHoldFromWallet(id, userId) {
    const result = await transact(async (session) => {
        const existing = await Reservation.findOne({ _id: id, user: userId, status: "confirmed", holdExpiresAt: { $type: "date" } }).session(session);
        if (existing?.payment) {
            return { reservation: existing, payment: await Payment.findById(existing.payment).session(session), created: false };
        }
        const reservation = await payableHold(id, userId, session);
        const authority = `WALLET_${new mongoose.Types.ObjectId()}`;
        const [payment] = await Payment.create([{
            ...paymentFields(reservation), authority, trackingCode: authority, status: "paid",
            walletUsed: reservation.amount,
        }], { session });
        await recordWallet(userId, -payment.amount, payment, "پرداخت رزرو اقامتگاه از کیف پول", session);
        try {
            await finalizeBooking(reservation, payment, session);
        } catch (error) {
            if (!session) {
                // بدون تراکنش، برداشت از کیف پول را دستی برمی‌گردانیم.
                await recordWallet(userId, payment.amount, payment, "بازگشت وجه پرداخت ناموفق رزرو", undefined);
                await Payment.updateOne({ _id: payment._id }, { $set: { status: "failed" } });
            }
            throw error;
        }
        return { reservation, payment, created: true };
    });
    if (result.created) await notify(result.reservation, "confirmed");
    return result.payment;
}

// پیام‌های رایج خطای درخواست پرداخت زرین‌پال (نسخهٔ ۴)
const ZARINPAL_ERRORS = {
    "-9": "اطلاعات ارسالی به درگاه نامعتبر است (مبلغ یا آدرس بازگشت را بررسی کنید).",
    "-10": "مرچنت کد درگاه یا آی‌پی سرور معتبر نیست.",
    "-11": "درگاه پرداخت فعال نیست.",
    "-12": "تعداد درخواست‌ها زیاد است. کمی بعد دوباره تلاش کنید.",
    "-15": "درگاه پرداخت تعلیق شده است.",
    "-16": "سطح تأیید پذیرنده در زرین‌پال کافی نیست.",
};

export async function startPropertyGateway(id, userId) {
    const reservation = await payableHold(id, userId);
    const merchant = (process.env.ZARINPAL_MERCHANT_ID || "").trim();
    const baseUrl = (process.env.BASE_URL || "").trim().replace(/\/+$/, "");
    if (!merchant || !baseUrl) throw new BookingError("تنظیمات درگاه پرداخت کامل نیست (ZARINPAL_MERCHANT_ID یا BASE_URL در فایل .env خالی است).", 503);
    // دو اشتباه رایج تنظیمات که زرین‌پال با کد ‎-9 رد می‌کند، پیش از ارسال بررسی می‌شوند.
    if (!/^https?:\/\/[^\s/]+\.[^\s/]+/i.test(baseUrl)) {
        throw new BookingError(`BASE_URL در فایل .env باید آدرس کامل سایت با https:// باشد (مقدار فعلی: ${baseUrl}).`, 503);
    }
    if (merchant.length !== 36) {
        throw new BookingError(`مرچنت کد زرین‌پال (ZARINPAL_MERCHANT_ID) باید ۳۶ کاراکتر باشد؛ مقدار فعلی ${merchant.length} کاراکتر است.`, 503);
    }
    if (reservation.amount < 1000) throw new BookingError("مبلغ پرداخت آنلاین کمتر از حداقل درگاه است.", 400);
    let response;
    try {
        response = await fetch("https://api.zarinpal.com/pg/v4/payment/request.json", {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({
                merchant_id: merchant,
                amount: reservation.amount * 10,
                description: "پرداخت بیعانه رزرو اقامتگاه",
                callback_url: `${baseUrl}/api/payment/verify`,
            }),
            signal: AbortSignal.timeout(15000),
        });
    } catch (error) {
        console.error("[zarinpal] request failed (network):", error?.name, error?.message);
        throw new BookingError("ارتباط با درگاه پرداخت برقرار نشد. چند لحظه بعد دوباره تلاش کنید.", 502);
    }
    const body = await response.json().catch(() => null);
    if (body?.data?.code !== 100 || !body.data.authority) {
        const errors = body?.errors && !Array.isArray(body.errors) ? body.errors : {};
        const code = errors.code ?? body?.data?.code ?? response.status;
        // متن دقیق پاسخ زرین‌پال در لاگ سرور چاپ می‌شود تا علت رد شدن مشخص باشد.
        console.error("[zarinpal] payment request rejected:", JSON.stringify({
            httpStatus: response.status, code, message: errors.message, validations: errors.validations,
            amountRial: reservation.amount * 10, baseUrl: process.env.BASE_URL,
        }));
        // زرین‌پال در خطای ‎-9 می‌گوید کدام فیلد نامعتبر بوده؛ همان را در پیام هم نشان می‌دهیم.
        const flatten = (value) => value == null ? []
            : typeof value === "string" ? [value]
            : Array.isArray(value) ? value.flatMap(flatten)
            : typeof value === "object" ? Object.entries(value).flatMap(([field, v]) => flatten(v).map(text => `${field}: ${text}`))
            : [String(value)];
        const detail = flatten(errors.validations).slice(0, 3).join(" | ") || errors.message || "";
        throw new BookingError(`درگاه پرداخت درخواست را نپذیرفت (کد ${code}). ${ZARINPAL_ERRORS[code] || "لطفاً با پشتیبانی سایت تماس بگیرید."}${detail ? ` [${detail}]` : ""}`, 502);
    }
    await payableHold(id, userId);
    const payment = await Payment.create({
        ...paymentFields(reservation), authority: body.data.authority, status: "pending",
        remainingAmount: reservation.amount,
    });
    return { paymentId: payment._id, paymentUrl: `https://www.zarinpal.com/pg/StartPay/${payment.authority}` };
}

export async function settlePropertyGateway(paymentId, trackingCode) {
    let result;
    try {
        result = await transact(async (session) => {
            const payment = await Payment.findById(paymentId).session(session);
            if (payment.status === "paid") return { payment };
            const reservation = await payableHold(payment.bookingReservation, payment.user, session);
            payment.trackingCode = String(trackingCode);
            payment.status = "paid";
            // ابتدا رزرو نهایی می‌شود و بعد پرداخت ذخیره می‌شود تا بدون تراکنش،
            // در صورت خطا مسیر بازگشت وجه به کیف پول اجرا شود.
            await finalizeBooking(reservation, payment, session);
            await payment.save({ session });
            return { payment, reservation };
        });
    } catch (error) {
        if (!(error instanceof BookingError)) throw error;
        result = await transact(async (session) => {
            const payment = await Payment.findById(paymentId).session(session);
            if (payment.status === "paid") return { payment };
            await recordWallet(payment.user, payment.amount, payment, "بازگشت وجه پرداخت خارج از مهلت رزرو", session);
            payment.trackingCode = String(trackingCode);
            payment.status = "paid";
            payment.bookingWalletCredit = true;
            await payment.save({ session });
            return { payment };
        });
    }
    if (result.reservation) await notify(result.reservation, "confirmed");
    return result.payment;
}


export async function closePaidPropertyHold(id, userId, action, owner) {
    const changed = await transact(async (session) => {
        const reservation = await Reservation.findOneAndUpdate({
            _id: id,
            [owner ? "targetUser" : "user"]: userId,
            status: "confirmed",
            holdExpiresAt: { $type: "date" },
        }, { $set: { status: action } }, { new: true, session });

        if (!reservation) throw new BookingError("این رزرو قبلاً تغییر وضعیت داده است.");
        if (action === "completed") return reservation;

        const payment = await Payment.findById(reservation.payment).select("+bookingAdmin").session(session);
        if (!payment) throw new BookingError("پرداخت رزرو یافت نشد.");
        await recordWallet(reservation.user, payment.amount, payment, "بازگشت وجه لغو رزرو اقامتگاه", session);
        await recordWallet(reservation.targetUser, -reservation.financialDetails.ownerAmount, payment, "برگشت درآمد رزرو لغوشده", session, true);
        if (payment.bookingAdmin) {
            await recordWallet(payment.bookingAdmin, -reservation.financialDetails.adminAmount, payment, "برگشت کارمزد رزرو لغوشده", session, true);
        }
        await Commission.updateOne({ reservation: reservation._id }, { $set: { status: "refunded" } }, { session });
        return reservation;
    });
    if (action === "cancelled") await notify(changed, owner ? "ownerCancelled" : "cancelled");
    return changed;
}

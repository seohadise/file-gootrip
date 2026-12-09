// شمارهٔ تماس و ایمیل مهمان تا قبل از پرداخت و نهایی شدن رزرو به میزبان
// (ملک‌دار، اتوبوس‌دار، غذادار) نمایش داده نمی‌شود تا ارتباط و پرداخت
// بیرون از سایت انجام نشود. پیش از آن، گفت‌وگوی داخل سایت در دسترس است.
export const GUEST_CONTACT_VISIBLE_STATUSES = ["confirmed", "completed"];

export const GUEST_CONTACT_HIDDEN_TEXT = "پس از پرداخت و نهایی شدن رزرو نمایش داده می‌شود";

export const canHostSeeGuestContact = (reservation) =>
    GUEST_CONTACT_VISIBLE_STATUSES.includes(reservation?.status);

// نسخه‌ای از رزرو برمی‌گرداند که در صورت لزوم شماره و ایمیل مهمان از آن حذف شده است.
// فیلد guestContactHidden به صفحه می‌گوید به‌جای شماره، متن توضیح را نشان دهد.
export const hideGuestContactForHost = (reservation) => {
    if (!reservation) return reservation;
    if (canHostSeeGuestContact(reservation)) return { ...reservation, guestContactHidden: false };

    // فقط کاربرِ populate‌شده (شیء دارای فیلد) تغییر می‌کند، نه شناسهٔ خام ObjectId.
    const u = reservation.user;
    const populated = u && typeof u === "object" &&
        ["number", "phone", "email", "fullName"].some((key) => key in u);
    const user = populated ? { ...u, number: "", phone: "", email: "" } : u;
    const contactInfo = reservation.contactInfo
        ? { ...reservation.contactInfo, phone: "", email: "" }
        : reservation.contactInfo;

    return { ...reservation, user, contactInfo, guestContactHidden: true };
};

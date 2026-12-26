// تخفیف اقامتگاه که میزبان در مرحلهٔ ۴ ثبت ملک وارد می‌کند.
// - pricing.discount: تخفیف عمومی (درصد) روی همهٔ رزروها
// - pricing.longStayDiscount: تخفیف رزروهای ۳۰ شب و بیشتر (درصد)
// دو تخفیف روی هم جمع نمی‌شوند؛ هر کدام بیشتر باشد اعمال می‌شود.
// این فایل در محاسبهٔ قیمت نمایشی (availability) و قیمت نهایی رزرو (payment/create)
// هر دو استفاده می‌شود تا قیمتی که مهمان می‌بیند با مبلغ پرداخت یکی باشد.

const clampPercent = (value) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.min(n, 80);
};

export const getPropertyDiscountPercent = (pricing, nights) => {
    const general = clampPercent(pricing?.discount);
    const longStay = nights >= 30 ? clampPercent(pricing?.longStayDiscount) : 0;
    return Math.max(general, longStay);
};

export const applyPropertyDiscount = (total, pricing, nights) => {
    const discountPercent = getPropertyDiscountPercent(pricing, nights);
    const discountAmount = Math.round((total * discountPercent) / 100);
    return {
        total: total - discountAmount,
        totalBeforeDiscount: total,
        discountPercent,
        discountAmount,
    };
};

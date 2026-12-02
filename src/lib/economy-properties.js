import Property from "@/models/Property";

const ECONOMY_PRICE_LIMIT = 3_000_000;

export const findEconomyProperties = (query, limit) =>
  Property.aggregate([
    { $match: { ...query, isAvailable: { $ne: false } } },
    {
      $set: {
        nightlyPrice: {
          $cond: [
            { $gt: ["$pricing.regularPrice", 0] },
            "$pricing.regularPrice",
            "$price",
          ],
        },
      },
    },
    { $match: { nightlyPrice: { $gt: 0, $lt: ECONOMY_PRICE_LIMIT } } },
    { $sort: { nightlyPrice: 1, createdAt: -1, _id: 1 } },
    { $limit: limit },
    { $unset: "nightlyPrice" },
  ]);

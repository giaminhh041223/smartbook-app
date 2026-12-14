import fs from "node:fs";
import path from "node:path";

const file = path.join(process.cwd(), "src", "data", "hotels.json");
const hotels = JSON.parse(fs.readFileSync(file, "utf8"));

let changed = 0;
for (const hotel of hotels) {
  const reviews = Array.isArray(hotel.reviews) ? hotel.reviews : [];
  const rooms = Array.isArray(hotel.rooms) ? hotel.rooms : [];

  const nextReviewCount = reviews.length;
  const nextRating = reviews.length
    ? Math.round((reviews.reduce((sum, review) => sum + Number(review.score), 0) / reviews.length) * 10) / 10
    : Number(hotel.rating);
  const nextPriceFrom = rooms.length
    ? Math.min(...rooms.map((room) => Number(room.price)))
    : Number(hotel.priceFrom);
  const nextOriginalPriceFrom = rooms.length
    ? Math.max(
        nextPriceFrom,
        Math.min(...rooms.map((room) => Number(room.originalPrice))),
      )
    : Number(hotel.originalPriceFrom);

  if (
    hotel.reviewCount !== nextReviewCount ||
    Number(hotel.rating) !== nextRating ||
    hotel.priceFrom !== nextPriceFrom ||
    hotel.originalPriceFrom !== nextOriginalPriceFrom
  ) {
    hotel.reviewCount = nextReviewCount;
    hotel.rating = nextRating;
    hotel.priceFrom = nextPriceFrom;
    hotel.originalPriceFrom = nextOriginalPriceFrom;
    changed += 1;
  }
}

fs.writeFileSync(file, `${JSON.stringify(hotels, null, 2)}\n`);
console.log(`Synced ${changed}/${hotels.length} hotels in src/data/hotels.json.`);

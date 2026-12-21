import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const SEED = 20261028;
function mulberry32(a) {
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(SEED);
const datasetRoot = process.cwd();
const osmData = fs.existsSync(path.join(datasetRoot, "data", "osm-hotels.json"))
  ? JSON.parse(fs.readFileSync(path.join(datasetRoot, "data", "osm-hotels.json"), "utf8"))
  : { hotels: [] };
const commonsData = fs.existsSync(path.join(datasetRoot, "data", "commons-images.json"))
  ? JSON.parse(fs.readFileSync(path.join(datasetRoot, "data", "commons-images.json"), "utf8"))
  : { images: [] };
const osmHotels = osmData.hotels ?? [];
const commonsImages = commonsData.images ?? [];
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const randInt = (min, max) => Math.floor(rnd() * (max - min + 1)) + min;
const randFloat = (min, max) => rnd() * (max - min) + min;
const round = (n, digits = 0) => {
  const p = 10 ** digits;
  return Math.round(n * p) / p;
};
const uid = () => crypto.randomUUID();
const addDays = (date, days) => {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
};
const dateStr = (date) => new Date(date).toISOString().slice(0, 10);
const sqlStr = (value) => `'${String(value).replace(/'/g, "''")}'`;
const sqlJson = (value) => `${sqlStr(JSON.stringify(value))}::jsonb`;
function distanceKm(lat1, lng1, lat2, lng2) {
  const toRad = (value) => (value * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
const slugify = (value) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const today = new Date("2026-10-28T00:00:00Z");

const destinationDefs = [
  { slug: "da-nang", name: "Đà Nẵng", region: "Miền Trung", lat: 16.0544, lng: 108.2022, landmark: "Cầu Rồng" },
  { slug: "hoi-an", name: "Hội An", region: "Miền Trung", lat: 15.8801, lng: 108.338, landmark: "Phố cổ Hội An" },
  { slug: "hue", name: "Huế", region: "Miền Trung", lat: 16.4637, lng: 107.5909, landmark: "Đại Nội Huế" },
  { slug: "nha-trang", name: "Nha Trang", region: "Nam Trung Bộ", lat: 12.2388, lng: 109.1967, landmark: "Vinpearl" },
  { slug: "da-lat", name: "Đà Lạt", region: "Tây Nguyên", lat: 11.9404, lng: 108.4583, landmark: "Hồ Xuân Hương" },
  { slug: "phu-quoc", name: "Phú Quốc", region: "Đồng bằng sông Cửu Long", lat: 10.2899, lng: 103.984, landmark: "Bãi Sao" },
  { slug: "ha-noi", name: "Hà Nội", region: "Đồng bằng sông Hồng", lat: 21.0285, lng: 105.8542, landmark: "Hồ Hoàn Kiếm" },
  { slug: "ho-chi-minh", name: "TP. Hồ Chí Minh", region: "Đông Nam Bộ", lat: 10.8231, lng: 106.6297, landmark: "Chợ Bến Thành" },
  { slug: "sa-pa", name: "Sa Pa", region: "Tây Bắc", lat: 22.3364, lng: 103.8438, landmark: "Fansipan" },
  { slug: "quy-nhon", name: "Quy Nhơn", region: "Nam Trung Bộ", lat: 13.783, lng: 109.2197, landmark: "Eo Gió" },
  { slug: "phan-thiet", name: "Phan Thiết", region: "Nam Trung Bộ", lat: 10.9289, lng: 108.1021, landmark: "Mũi Né" },
  { slug: "can-tho", name: "Cần Thơ", region: "Đồng bằng sông Cửu Long", lat: 10.0452, lng: 105.7469, landmark: "Bến Ninh Kiều" },
];

const destinations = destinationDefs.map((d) => ({
  ...d,
  id: uid(),
  country: "Vietnam",
  description: `${d.name} là điểm đến thuộc ${d.region}, nổi bật với ${d.landmark} và nhiều trải nghiệm bản địa.`,
}));

const amenityDefs = [
  ["WiFi miễn phí", "Internet", "wifi"],
  ["Máy điều hòa", "Tiện nghi phòng", "snowflake"],
  ["Hồ bơi", "Tiện nghi", "waves"],
  ["Giáp biển", "Vị trí", "umbrella"],
  ["Bữa sáng", "Ăn uống", "coffee"],
  ["Nhà hàng", "Ăn uống", "utensils"],
  ["Spa", "Sức khỏe", "flower"],
  ["Phòng gym", "Sức khỏe", "dumbbell"],
  ["Bãi đỗ xe", "Di chuyển", "car"],
  ["Đưa đón sân bay", "Di chuyển", "plane"],
  ["Lễ tân 24h", "Dịch vụ", "clock"],
  ["Thang máy", "Tiện nghi", "arrow-up"],
  ["Phòng gia đình", "Tiện nghi phòng", "users"],
  ["Cho phép thú nuôi", "Chính sách", "paw"],
  ["Ban công", "Tiện nghi phòng", "sun"],
  ["Nhìn ra biển", "Vị trí", "eye"],
  ["Bếp", "Tiện nghi phòng", "chef"],
  ["Máy giặt", "Tiện nghi phòng", "washer"],
  ["Phòng tắm riêng", "Tiện nghi phòng", "bath"],
  ["TV màn hình phẳng", "Tiện nghi phòng", "tv"],
  ["Cách âm", "Tiện nghi phòng", "volume"],
  ["Quầy bar", "Ăn uống", "wine"],
  ["Sân hiên", "Tiện nghi", "trees"],
  ["Phòng không hút thuốc", "Chính sách", "ban"],
].map(([name, category, icon], index) => ({ id: index + 1, name, category, icon }));

const hotelPrefixes = [
  "SmartBook", "An Nhiên", "Biển Xanh", "Mộc Nhiên", "Sen Vàng", "Mây Trắng",
  "Harbor", "Lumiere", "The Lantern", "Coastal", "Sông Hàn", "Bình Minh",
  "Hoa Sen", "Cẩm Tú", "Ánh Dương", "Green Pearl", "The Nest", "Serene",
  "Aurora", "Vườn Mai", "Đông Dương", "Palm", "Ngọc Lan", "Breeze",
];
const suffixesByType = {
  hotel: ["Hotel", "Boutique Hotel", "Central Hotel", "Hotel & Spa"],
  resort: ["Resort & Spa", "Beach Resort", "Retreat", "Resort"],
  apartment: ["Apartments", "Residences", "Serviced Apartments"],
  villa: ["Villa", "Pool Villa", "Garden Villa"],
  homestay: ["Homestay", "House", "Home"],
  hostel: ["Hostel", "Backpackers", "Guesthouse"],
};
const hotelTypes = [
  ["hotel", 38], ["resort", 20], ["apartment", 18], ["villa", 10], ["homestay", 10], ["hostel", 4],
];
const typePool = hotelTypes.flatMap(([type, weight]) => Array.from({ length: weight }, () => type));
const imagePool = [
  "/images/hotel-beach.jpg",
  "/images/hotel-city.jpg",
  "/images/lobby.jpg",
  "/images/room-deluxe.jpg",
  "/images/room-family.jpg",
  "/images/hero.jpg",
];
const highlightPool = [
  "Vị trí trung tâm", "View biển", "Không gian yên tĩnh", "Thiết kế bản địa",
  "Bữa sáng phong phú", "Hồ bơi vô cực", "Phù hợp gia đình", "Gần bãi biển",
  "Dịch vụ thân thiện", "Giá tốt cho nhóm", "Phòng mới", "Có bếp riêng",
];
const travelerTypes = ["kỳ nghỉ gia đình", "chuyến công tác", "tuần trăng mật", "nhóm bạn", "du lịch bụi"];
const reviewAuthors = [
  "Minh Anh", "Thu Hà", "Hoàng Nam", "Ngọc Lan", "Bảo Long", "Thanh Mai",
  "Quốc Huy", "Phương Linh", "Gia Bảo", "Khánh Vy", "Đức Anh", "Thảo Nhi",
  "Việt Hoàng", "Mai Chi", "Tấn Phát", "Hồng Nhung", "Trung Kiên", "Diệu Linh",
];
const reviewCountries = ["Việt Nam", "Hàn Quốc", "Nhật Bản", "Mỹ", "Úc", "Pháp", "Đức", "Anh", "Singapore", "Thái Lan"];
const reviewTitles = [
  "Rất đáng tiền", "Vị trí tuyệt vời", "Phòng sạch sẽ", "Nhân viên thân thiện",
  "Bữa sáng ngon", "Không gian yên tĩnh", "View đẹp", "Sẽ quay lại",
  "Gia đình rất hài lòng", "Trải nghiệm dễ chịu",
];
const reviewBodies = [
  "Chỗ nghỉ sạch sẽ, nhân viên hỗ trợ nhanh và vị trí thuận tiện cho việc di chuyển.",
  "Phòng đúng như mô tả, không gian thoải mái và phù hợp cho kỳ nghỉ ngắn ngày.",
  "Bữa sáng đa dạng, khu vực chung được giữ gìn sạch sẽ. Gia đình tôi rất hài lòng.",
  "Nhận phòng nhanh, giường êm và cách âm tốt. Sẽ cân nhắc quay lại vào dịp khác.",
  "View từ phòng rất đẹp, nhất là buổi sáng. Dịch vụ lễ tân thân thiện và chuyên nghiệp.",
  "Giá hợp lý so với vị trí và tiện nghi. Có thể đi bộ đến nhiều điểm tham quan.",
  "Không gian yên tĩnh, phù hợp để nghỉ ngơi sau chuyến đi dài.",
  "Phòng rộng rãi, có bếp và máy giặt nên rất tiện cho gia đình có trẻ nhỏ.",
];
const guestNames = [
  "Nguyễn Minh Anh", "Trần Thu Hà", "Lê Hoàng Nam", "Phạm Ngọc Lan", "Võ Bảo Long",
  "Đặng Thanh Mai", "Bùi Quốc Huy", "Đỗ Phương Linh", "Hồ Gia Bảo", "Ngô Khánh Vy",
  "Dương Đức Anh", "Lý Thảo Nhi", "Phan Việt Hoàng", "Trịnh Mai Chi", "Cao Tấn Phát",
  "Nguyễn Hồng Nhung", "Trần Trung Kiên", "Lê Diệu Linh", "Phạm Anh Tuấn", "Võ Mỹ Duyên",
];

function weightedType() {
  return pick(typePool);
}
function uniqueHotelName(base, city, used) {
  let name = `${base} ${city}`;
  let n = 1;
  while (used.has(name)) {
    n += 1;
    name = `${base} ${city} ${n}`;
  }
  used.add(name);
  return name;
}

const usedNames = new Set();
const hotels = [];
for (const destination of destinations) {
  for (let i = 0; i < 10; i += 1) {
    const type = weightedType();
    const prefix = pick(hotelPrefixes);
    const suffix = pick(suffixesByType[type]);
    const name = uniqueHotelName(`${prefix} ${suffix}`, destination.name, usedNames);
    const stars = type === "hostel" ? randInt(1, 2) : type === "homestay" ? randInt(2, 3) : type === "apartment" ? randInt(3, 4) : randInt(4, 5);
    const rating = round(7 + rnd() * 2.8, 1);
    const reviewCount = randInt(30, 2500);
    const basePrice = {
      hotel: randInt(700_000, 2_400_000),
      resort: randInt(1_400_000, 4_200_000),
      apartment: randInt(550_000, 1_800_000),
      villa: randInt(1_800_000, 4_800_000),
      homestay: randInt(380_000, 1_200_000),
      hostel: randInt(220_000, 650_000),
    }[type];
    const priceFrom = Math.round(basePrice / 10_000) * 10_000;
    const originalPriceFrom = Math.round((priceFrom * randFloat(1.18, 1.55)) / 10_000) * 10_000;
    const amenityIds = [...new Set(Array.from({ length: randInt(10, 15) }, () => randInt(1, amenityDefs.length)))];
    const amenityNames = amenityIds.map((id) => amenityDefs[id - 1].name);
    const beachfront = ["da-nang", "nha-trang", "phu-quoc", "quy-nhon", "phan-thiet"].includes(destination.slug) && ["resort", "hotel", "villa"].includes(type) && rnd() > 0.35;
    const images = [
      imagePool[(i + 1) % 2],
      imagePool[2],
      imagePool[3 + (i % 3)],
      imagePool[(i + 3) % imagePool.length],
    ].map((url, index) => ({
      url,
      alt: `${name} — ảnh ${index + 1}`,
      sortOrder: index,
      sourceUrl: url,
      author: "SmartBook / ImageGen",
      license: "Original generated asset",
      licenseUrl: "",
      isIllustrative: true,
    }));
    const description = `${name} nằm tại ${destination.name}, cách ${destination.landmark} khoảng ${round(randFloat(0.3, 6), 1)} km. Chỗ nghỉ có ${amenityNames.slice(0, 3).join(", ")} và không gian phù hợp cho ${pick(travelerTypes)}.`;
    const highlights = [...new Set(Array.from({ length: 4 }, () => pick(highlightPool)))];
    const roomTemplates = [
      { name: "Phòng Standard Giường Đôi", size: randInt(22, 26), bed: "1 giường đôi", guests: 2, factor: 0.82 },
      { name: "Phòng Deluxe Giường Đôi", size: randInt(26, 32), bed: "1 giường đôi lớn", guests: 2, factor: 1 },
      { name: "Phòng Twin 2 Giường Đơn", size: randInt(26, 30), bed: "2 giường đơn", guests: 2, factor: 0.95 },
      { name: "Phòng Gia Đình", size: randInt(34, 42), bed: "1 giường đôi + 1 giường đơn", guests: 4, factor: 1.35 },
      { name: "Suite", size: randInt(40, 56), bed: "1 giường king", guests: 3, factor: 1.8 },
      { name: "Studio / Căn hộ", size: randInt(30, 46), bed: "1 giường đôi + sofa", guests: 3, factor: 1.25 },
    ];
    const rooms = roomTemplates.map((template, index) => {
      const price = Math.round((priceFrom * template.factor) / 10_000) * 10_000;
      const originalPrice = Math.round((price * randFloat(1.2, 1.6)) / 10_000) * 10_000;
      const refundable = rnd() > 0.2;
      const breakfast = rnd() > 0.45;
      const payAtProperty = rnd() > 0.25;
      const roomsLeft = randInt(1, 12);
      const perks = [
        refundable ? "Hủy miễn phí" : "Không hoàn tiền",
        breakfast ? "Bao gồm bữa sáng" : "Không gồm bữa sáng",
        payAtProperty ? "Thanh toán tại chỗ" : "Thanh toán trước",
      ];
      const ratePlans = [
        {
          name: refundable ? "Linh hoạt" : "Tiết kiệm",
          price,
          refundable,
          breakfast,
          payAtProperty,
          cancellationDeadline: refundable ? "Trước 18:00 ngày nhận phòng" : null,
          isDefault: true,
        },
        {
          name: refundable ? "Tiết kiệm không hoàn tiền" : "Linh hoạt",
          price: Math.round((price * 0.9) / 10_000) * 10_000,
          refundable: !refundable,
          breakfast,
          payAtProperty,
          cancellationDeadline: !refundable ? "Trước 18:00 ngày nhận phòng" : null,
          isDefault: false,
        },
      ];
      return {
        id: uid(),
        name: template.name,
        sizeM2: template.size,
        bed: template.bed,
        maxGuests: template.guests,
        view: pick(["Thành phố", "Biển", "Vườn", "Núi", "Sông"]),
        price,
        originalPrice,
        taxRate: 0.13,
        refundable,
        breakfast,
        payAtProperty,
        roomsLeft,
        perks,
        ratePlans,
        sortOrder: index,
      };
    });
    const reviews = Array.from({ length: 8 }, () => {
      const score = Math.min(10, Math.max(5, round(rating + randFloat(-1.2, 0.9), 1)));
      return {
        id: uid(),
        author: pick(reviewAuthors),
        country: pick(reviewCountries),
        score,
        title: pick(reviewTitles),
        body: pick(reviewBodies),
        stayDate: dateStr(addDays(today, -randInt(10, 300))),
      };
    });
    hotels.push({
      id: uid(),
      slug: `${slugify(name)}-${destination.slug}-${i + 1}`,
      name,
      destinationId: destination.id,
      destination: { slug: destination.slug, name: destination.name, region: destination.region },
      type,
      stars,
      rating,
      reviewCount,
      priceFrom,
      originalPriceFrom,
      currency: "VND",
      address: `${randInt(1, 220)} ${pick(["Nguyễn Du", "Trần Phú", "Lê Lợi", "Hai Bà Trưng", "Hồ Xuân Hương", "Võ Nguyên Giáp"])}, ${destination.name}`,
      lat: round(destination.lat + randFloat(-0.03, 0.03), 5),
      lng: round(destination.lng + randFloat(-0.03, 0.03), 5),
      distanceToCenterKm: round(randFloat(0.2, 6), 1),
      beachfront,
      freeCancellation: rnd() > 0.15,
      breakfastIncluded: rnd() > 0.45,
      description,
      highlights,
      images,
      amenityIds,
      amenityNames,
      rooms,
      reviews,
      policies: {
        checkIn: "14:00",
        checkOut: "12:00",
        pets: rnd() > 0.7 ? "Được phép" : "Không được phép",
        children: "Tất cả trẻ em đều được chào đón",
        payment: "Thẻ ngân hàng, tiền mặt",
      },
    });
    // The distance shown to guests must match the pin on the map, so derive it from the coordinates.
    // (The randFloat call in the literal above is kept only so the random stream, and every value
    // generated after it, stays exactly as it was.)
    const created = hotels[hotels.length - 1];
    created.distanceToCenterKm = round(distanceKm(created.lat, created.lng, destination.lat, destination.lng), 1);
    // The description quotes the distance to the landmark; keep it equal to the number above.
    created.description = created.description.replace(/khoảng [\d.]+ km/, `khoảng ${created.distanceToCenterKm} km`);
  }
}

let osmAdded = 0;
for (const [osmIndex, osm] of osmHotels.slice(0, 24).entries()) {
  const destination = destinations.find((item) => item.slug === osm.citySlug) ?? destinations[0];
  const stars = Math.min(5, Math.max(1, osm.stars || randInt(3, 5)));
  const rating = round(7.5 + rnd() * 2.2, 1);
  const reviewCount = randInt(40, 1800);
  const priceFrom = Math.round(randInt(600_000, stars >= 5 ? 4_000_000 : 2_500_000) / 10_000) * 10_000;
  const originalPriceFrom = Math.round((priceFrom * randFloat(1.15, 1.5)) / 10_000) * 10_000;
  const amenityIds = [...new Set(Array.from({ length: randInt(10, 14) }, () => randInt(1, amenityDefs.length)))];
  const amenityNames = amenityIds.map((id) => amenityDefs[id - 1].name);
  const images = Array.from({ length: 4 }, (_, imageIndex) => {
    const credit = commonsImages.length > 0
      ? commonsImages[(osmIndex + imageIndex) % commonsImages.length]
      : null;
    const url = credit?.url ?? imagePool[imageIndex % imagePool.length];
    return {
      url,
      alt: `${osm.name} — ảnh minh họa ${imageIndex + 1}`,
      sortOrder: imageIndex,
      sourceUrl: credit?.sourceUrl ?? url,
      author: credit?.author ?? "SmartBook / ImageGen",
      license: credit?.license ?? "Original generated asset",
      licenseUrl: credit?.licenseUrl ?? "",
      isIllustrative: true,
    };
  });
  const roomTemplates = [
    { name: "Phòng Standard Giường Đôi", size: randInt(22, 26), bed: "1 giường đôi", guests: 2, factor: 0.85 },
    { name: "Phòng Deluxe Giường Đôi", size: randInt(26, 32), bed: "1 giường đôi lớn", guests: 2, factor: 1 },
    { name: "Phòng Twin 2 Giường Đơn", size: randInt(26, 30), bed: "2 giường đơn", guests: 2, factor: 0.95 },
    { name: "Phòng Gia Đình", size: randInt(34, 42), bed: "1 giường đôi + 1 giường đơn", guests: 4, factor: 1.35 },
    { name: "Suite", size: randInt(40, 56), bed: "1 giường king", guests: 3, factor: 1.8 },
    { name: "Studio / Căn hộ", size: randInt(30, 46), bed: "1 giường đôi + sofa", guests: 3, factor: 1.25 },
  ];
  const rooms = roomTemplates.map((template, index) => {
    const price = Math.round((priceFrom * template.factor) / 10_000) * 10_000;
    const originalPrice = Math.round((price * randFloat(1.2, 1.55)) / 10_000) * 10_000;
    const refundable = rnd() > 0.2;
    const breakfast = rnd() > 0.45;
    const payAtProperty = rnd() > 0.25;
    const perks = [
      refundable ? "Hủy miễn phí" : "Không hoàn tiền",
      breakfast ? "Bao gồm bữa sáng" : "Không gồm bữa sáng",
      payAtProperty ? "Thanh toán tại chỗ" : "Thanh toán trước",
    ];
    return {
      id: uid(),
      name: template.name,
      sizeM2: template.size,
      bed: template.bed,
      maxGuests: template.guests,
      view: pick(["Thành phố", "Biển", "Vườn", "Núi", "Sông"]),
      price,
      originalPrice,
      taxRate: 0.13,
      refundable,
      breakfast,
      payAtProperty,
      roomsLeft: randInt(1, 10),
      perks,
      ratePlans: [
        {
          name: refundable ? "Linh hoạt" : "Tiết kiệm",
          price,
          refundable,
          breakfast,
          payAtProperty,
          cancellationDeadline: refundable ? "Trước 18:00 ngày nhận phòng" : null,
          isDefault: true,
        },
        {
          name: refundable ? "Tiết kiệm không hoàn tiền" : "Linh hoạt",
          price: Math.round((price * 0.9) / 10_000) * 10_000,
          refundable: !refundable,
          breakfast,
          payAtProperty,
          cancellationDeadline: !refundable ? "Trước 18:00 ngày nhận phòng" : null,
          isDefault: false,
        },
      ],
      sortOrder: index,
    };
  });
  const reviews = Array.from({ length: 8 }, () => ({
    id: uid(),
    author: pick(reviewAuthors),
    country: pick(reviewCountries),
    score: Math.min(9.8, Math.max(5, round(rating + randFloat(-1.2, 0.9), 1))),
    title: pick(reviewTitles),
    body: pick(reviewBodies),
    stayDate: dateStr(addDays(today, -randInt(10, 300))),
  }));
  hotels.push({
    id: uid(),
    slug: `${slugify(osm.name)}-${destination.slug}-osm-${osm.osmId}`,
    name: osm.name,
    destinationId: destination.id,
    destination: { slug: destination.slug, name: destination.name, region: destination.region },
    type: "hotel",
    stars,
    rating,
    reviewCount,
    priceFrom,
    originalPriceFrom,
    currency: "VND",
    address: osm.address,
    lat: osm.lat,
    lng: osm.lng,
    distanceToCenterKm: round(distanceKm(osm.lat, osm.lng, destination.lat, destination.lng), 1),
    beachfront: ["da-nang", "nha-trang", "phu-quoc", "quy-nhon", "phan-thiet"].includes(destination.slug) && rnd() > 0.55,
    freeCancellation: rnd() > 0.15,
    breakfastIncluded: rnd() > 0.45,
    description: `${osm.name} — tên, địa chỉ và toạ độ lấy từ OpenStreetMap (ODbL). Thông tin phòng, giá và đánh giá là dữ liệu synthetic phục vụ demo, không phải dữ liệu từ Booking.com.`,
    highlights: [...new Set(Array.from({ length: 4 }, () => pick(highlightPool)))],
    images,
    amenityIds,
    amenityNames,
    rooms,
    reviews,
    policies: {
      checkIn: "14:00",
      checkOut: "12:00",
      pets: rnd() > 0.7 ? "Được phép" : "Không được phép",
      children: "Tất cả trẻ em đều được chào đón",
      payment: "Thẻ ngân hàng, tiền mặt",
    },
    source: "osm",
    osmType: osm.osmType,
    osmId: osm.osmId,
    sourceUrl: osm.sourceUrl,
    attribution: osm.attribution,
  });
  osmAdded += 1;
}

const allRooms = hotels.flatMap((hotel) =>
  hotel.rooms.map((room) => ({ ...room, hotelId: hotel.id, hotelName: hotel.name, hotelSlug: hotel.slug })),
);

const users = [];
users.push({ id: uid(), email: "admin@smartbook.vn", fullName: "Quản trị SmartBook", role: "admin", phone: "0900000001" });
for (let i = 0; i < 6; i += 1) {
  users.push({
    id: uid(),
    email: `host${i + 1}@smartbook.vn`,
    fullName: pick(guestNames),
    role: "host",
    phone: `09000000${String(i + 2).padStart(2, "0")}`,
  });
}
for (let i = 0; i < 40; i += 1) {
  users.push({
    id: uid(),
    email: `guest${i + 1}@example.com`,
    fullName: pick(guestNames),
    role: "customer",
    phone: `09100000${String(i + 1).padStart(2, "0")}`,
  });
}
const hosts = users.filter((u) => u.role === "host");
const customers = users.filter((u) => u.role === "customer");

const hostProperties = Array.from({ length: 12 }, (_, index) => {
  const hotel = hotels[index];
  const status = index < 5 ? "live" : index < 9 ? "in_review" : "draft";
  return {
    id: uid(),
    hostId: hosts[index % hosts.length].id,
    hotelId: index < 8 ? hotel.id : null,
    name: hotel.name,
    type: hotel.type,
    status,
    address: hotel.address,
    city: hotel.destination.name,
    completion: status === "live" ? 100 : status === "in_review" ? randInt(70, 95) : randInt(20, 60),
    rooms: Array.from({ length: 3 }, (_, roomIndex) => ({
      id: uid(),
      name: ["Phòng Standard", "Phòng Deluxe", "Phòng Gia Đình"][roomIndex],
      price: hotel.priceFrom + roomIndex * 250_000,
      inventory: randInt(2, 8),
    })),
  };
});

const bookings = Array.from({ length: 12_000 }, () => {
  const room = pick(allRooms);
  const hotel = hotels.find((h) => h.id === room.hotelId);
  const checkInOffset = randInt(-365, 240);
  const checkIn = addDays(today, checkInOffset);
  const nights = randInt(1, 6);
  const checkOut = addDays(checkIn, nights);
  const rooms = randInt(1, 2);
  const guests = randInt(1, Math.max(1, room.maxGuests));
  const roomTotal = room.price * nights * rooms;
  const taxTotal = Math.round(roomTotal * 0.13);
  const total = roomTotal + taxTotal;
  const isPast = checkOut < today;
  const statusRoll = rnd();
  const status = isPast
    ? statusRoll < 0.2 ? "cancelled" : "completed"
    : statusRoll < 0.22 ? "cancelled" : statusRoll < 0.3 ? "pending" : "confirmed";
  const user = rnd() > 0.35 ? pick(customers) : null;
  const guestName = user?.fullName ?? pick(guestNames);
  const code = `SB-${String(checkIn.getUTCFullYear()).slice(2)}${String(checkIn.getUTCMonth() + 1).padStart(2, "0")}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  return {
    id: uid(),
    code,
    userId: user?.id ?? null,
    hotelId: hotel.id,
    hotelName: hotel.name,
    hotelSlug: hotel.slug,
    roomTypeId: room.id,
    roomName: room.name,
    checkIn: dateStr(checkIn),
    checkOut: dateStr(checkOut),
    nights,
    guests,
    rooms,
    roomTotal,
    taxTotal,
    total,
    status,
    guestName,
    guestEmail: user?.email ?? `guest-${Math.random().toString(36).slice(2, 8)}@example.com`,
    guestPhone: `09${randInt(10000000, 99999999)}`,
    source: pick(["web", "mobile", "partner"]),
    createdAt: dateStr(addDays(checkIn, -randInt(1, 120))),
  };
});

const calendarDays = [];
for (const hotel of hotels.slice(0, 2)) {
  for (const room of hotel.rooms) {
    for (let i = 0; i < 60; i += 1) {
      const date = addDays(new Date("2026-11-01T00:00:00Z"), i);
      calendarDays.push({
        roomTypeId: room.id,
        date: dateStr(date),
        available: rnd() > 0.2,
        price: room.price,
        minNights: rnd() > 0.8 ? 2 : 1,
      });
    }
  }
}

const promotions = [
  ["TET2027", "Ưu đãi Tết Nguyên Đán", 20, "2026-12-15", "2027-02-15", "Giảm giá cho kỳ nghỉ Tết."],
  ["SUMMER26", "Ưu đãi mùa hè", 15, "2026-05-01", "2026-08-31", "Giảm giá cho các chuyến đi hè."],
  ["BLACK26", "Black Friday", 25, "2026-11-20", "2026-11-30", "Ưu đãi cuối năm."],
  ["XMAS26", "Ưu đãi Giáng Sinh", 18, "2026-12-01", "2026-12-31", "Kỳ nghỉ lễ cuối năm."],
  ["SPRING27", "Ưu đãi mùa xuân", 12, "2027-02-01", "2027-04-30", "Chào xuân mới."],
  ["WEEKEND", "Cuối tuần rực rỡ", 10, "2026-11-01", "2027-01-31", "Ưu đãi đặt cuối tuần."],
  ["LONGSTAY", "Ở dài giảm sâu", 22, "2026-11-01", "2027-06-30", "Giảm giá cho kỳ nghỉ từ 5 đêm."],
  ["GENIUS", "Ưu đãi Genius", 10, "2026-01-01", "2027-12-31", "Ưu đãi dành cho thành viên Genius."],
].map(([code, name, discount, start, end, description]) => ({
  id: uid(), code, name, discountPercent: discount, startDate: start, endDate: end, active: true, description,
}));

const geniusTiers = [
  { level: 1, name: "Genius Cấp 1", stayDiscount: 10, carDiscount: 10, perks: ["Giảm 10% chỗ nghỉ", "Giảm 10% xe thuê"] },
  { level: 2, name: "Genius Cấp 2", stayDiscount: 15, carDiscount: 15, perks: ["Giảm 10–15% chỗ nghỉ", "Bữa sáng miễn phí", "Nâng hạng phòng"] },
  { level: 3, name: "Genius Cấp 3", stayDiscount: 20, carDiscount: 15, perks: ["Giảm 10–20% chỗ nghỉ", "Bữa sáng miễn phí", "Nâng hạng phòng", "Ưu tiên hỗ trợ"] },
];

function chunk(array, size) {
  const out = [];
  for (let i = 0; i < array.length; i += size) out.push(array.slice(i, i + size));
  return out;
}
function insert(table, columns, rows, chunkSize = 250) {
  if (rows.length === 0) return "";
  return chunk(rows, chunkSize)
    .map((part) => `insert into ${table} (${columns.join(", ")}) values\n${part.join(",\n")};\n`)
    .join("");
}

const sql = [];
sql.push("-- SmartBook synthetic seed. Generated for a course demo. No third-party content.\n");
sql.push("begin;\n");
sql.push("truncate table calendar_days, host_rooms, host_properties, bookings, users, reviews, rate_plans, room_types, hotel_amenities, hotel_images, hotels, amenities, destinations, promotions, genius_tiers restart identity cascade;\n");

sql.push(insert("destinations", ["id", "slug", "name", "region", "country", "lat", "lng", "description"], destinations.map((d) =>
  `(${sqlStr(d.id)}, ${sqlStr(d.slug)}, ${sqlStr(d.name)}, ${sqlStr(d.region)}, ${sqlStr(d.country)}, ${d.lat}, ${d.lng}, ${sqlStr(d.description)})`,
)));
sql.push(insert("amenities", ["id", "name", "category", "icon"], amenityDefs.map((a) =>
  `(${a.id}, ${sqlStr(a.name)}, ${sqlStr(a.category)}, ${sqlStr(a.icon)})`,
)));
sql.push(insert("genius_tiers", ["level", "name", "stay_discount", "car_discount", "perks"], geniusTiers.map((g) =>
  `(${g.level}, ${sqlStr(g.name)}, ${g.stayDiscount}, ${g.carDiscount}, ${sqlJson(g.perks)})`,
)));
sql.push(insert("promotions", ["id", "code", "name", "discount_percent", "start_date", "end_date", "active", "description"], promotions.map((p) =>
  `(${sqlStr(p.id)}, ${sqlStr(p.code)}, ${sqlStr(p.name)}, ${p.discountPercent}, ${sqlStr(p.startDate)}, ${sqlStr(p.endDate)}, true, ${sqlStr(p.description)})`,
)));

sql.push(insert("hotels", [
  "id", "slug", "name", "destination_id", "type", "stars", "rating", "review_count", "price_from",
  "original_price_from", "currency", "address", "lat", "lng", "distance_to_center_km", "beachfront",
  "free_cancellation", "breakfast_included", "description", "highlights", "source", "osm_type",
  "osm_id", "source_url", "attribution", "status",
], hotels.map((h) =>
  `(${sqlStr(h.id)}, ${sqlStr(h.slug)}, ${sqlStr(h.name)}, ${sqlStr(h.destinationId)}, ${sqlStr(h.type)}, ${h.stars}, ${h.rating}, ${h.reviewCount}, ${h.priceFrom}, ${h.originalPriceFrom}, 'VND', ${sqlStr(h.address)}, ${h.lat}, ${h.lng}, ${h.distanceToCenterKm}, ${h.beachfront}, ${h.freeCancellation}, ${h.breakfastIncluded}, ${sqlStr(h.description)}, ${sqlJson(h.highlights)}, ${sqlStr(h.source ?? "synthetic")}, ${h.osmType ? sqlStr(h.osmType) : "null"}, ${h.osmId ?? "null"}, ${h.sourceUrl ? sqlStr(h.sourceUrl) : "null"}, ${h.attribution ? sqlStr(h.attribution) : "null"}, 'live')`,
), 60));

const imageRows = [];
for (const hotel of hotels) {
  hotel.images.forEach((image, index) => {
    imageRows.push(`(${sqlStr(uid())}, ${sqlStr(hotel.id)}, ${sqlStr(image.url)}, ${sqlStr(image.alt)}, ${image.sortOrder ?? index}, ${image.sourceUrl ? sqlStr(image.sourceUrl) : "null"}, ${image.author ? sqlStr(image.author) : "null"}, ${image.license ? sqlStr(image.license) : "null"}, ${image.licenseUrl ? sqlStr(image.licenseUrl) : "null"}, ${image.isIllustrative ? "true" : "false"})`);
  });
}
sql.push(insert("hotel_images", ["id", "hotel_id", "url", "alt", "sort_order", "source_url", "author", "license", "license_url", "is_illustrative"], imageRows, 200));

const amenityRows = [];
for (const hotel of hotels) {
  for (const amenityId of hotel.amenityIds) {
    amenityRows.push(`(${sqlStr(hotel.id)}, ${amenityId})`);
  }
}
sql.push(insert("hotel_amenities", ["hotel_id", "amenity_id"], amenityRows, 300));

const roomRows = [];
const ratePlanRows = [];
for (const hotel of hotels) {
  for (const room of hotel.rooms) {
    roomRows.push(`(${sqlStr(room.id)}, ${sqlStr(hotel.id)}, ${sqlStr(room.name)}, ${room.sizeM2}, ${sqlStr(room.bed)}, ${room.maxGuests}, ${sqlStr(room.view)}, ${room.price}, ${room.originalPrice}, ${room.taxRate}, ${room.refundable}, ${room.breakfast}, ${room.payAtProperty}, ${room.roomsLeft}, ${sqlJson(room.perks)}, ${room.sortOrder})`);
    for (const plan of room.ratePlans) {
      ratePlanRows.push(`(${sqlStr(uid())}, ${sqlStr(room.id)}, ${sqlStr(plan.name)}, ${plan.price}, ${plan.refundable}, ${plan.breakfast}, ${plan.payAtProperty}, ${plan.cancellationDeadline ? sqlStr(plan.cancellationDeadline) : "null"}, ${plan.isDefault})`);
    }
  }
}
sql.push(insert("room_types", [
  "id", "hotel_id", "name", "size_m2", "bed", "max_guests", "view", "price", "original_price",
  "tax_rate", "refundable", "breakfast", "pay_at_property", "rooms_left", "perks", "sort_order",
], roomRows, 200));
sql.push(insert("rate_plans", ["id", "room_type_id", "name", "price", "refundable", "breakfast", "pay_at_property", "cancellation_deadline", "is_default"], ratePlanRows, 250));

const reviewRows = [];
for (const hotel of hotels) {
  for (const review of hotel.reviews) {
    reviewRows.push(`(${sqlStr(review.id)}, ${sqlStr(hotel.id)}, ${sqlStr(review.author)}, ${sqlStr(review.country)}, ${review.score}, ${sqlStr(review.title)}, ${sqlStr(review.body)}, ${sqlStr(review.stayDate)})`);
  }
}
sql.push(insert("reviews", ["id", "hotel_id", "author", "country", "score", "title", "body", "stay_date"], reviewRows, 250));

sql.push(insert("users", ["id", "email", "full_name", "role", "phone"], users.map((u) =>
  `(${sqlStr(u.id)}, ${sqlStr(u.email)}, ${sqlStr(u.fullName)}, ${sqlStr(u.role)}, ${sqlStr(u.phone)})`,
)));

sql.push(insert("host_properties", ["id", "host_id", "hotel_id", "name", "type", "status", "address", "city", "completion"], hostProperties.map((p) =>
  `(${sqlStr(p.id)}, ${sqlStr(p.hostId)}, ${p.hotelId ? sqlStr(p.hotelId) : "null"}, ${sqlStr(p.name)}, ${sqlStr(p.type)}, ${sqlStr(p.status)}, ${sqlStr(p.address)}, ${sqlStr(p.city)}, ${p.completion})`,
), 60));

const hostRoomRows = [];
for (const property of hostProperties) {
  for (const room of property.rooms) {
    hostRoomRows.push(`(${sqlStr(room.id)}, ${sqlStr(property.id)}, ${sqlStr(room.name)}, ${room.price}, ${room.inventory})`);
  }
}
sql.push(insert("host_rooms", ["id", "host_property_id", "name", "price", "inventory"], hostRoomRows, 100));

sql.push(insert("bookings", [
  "id", "code", "user_id", "hotel_id", "room_type_id", "check_in", "check_out", "nights", "guests", "rooms",
  "room_total", "tax_total", "total", "status", "guest_name", "guest_email", "guest_phone", "source", "created_at",
], bookings.map((b) =>
  `(${sqlStr(b.id)}, ${sqlStr(b.code)}, ${b.userId ? sqlStr(b.userId) : "null"}, ${sqlStr(b.hotelId)}, ${sqlStr(b.roomTypeId)}, ${sqlStr(b.checkIn)}, ${sqlStr(b.checkOut)}, ${b.nights}, ${b.guests}, ${b.rooms}, ${b.roomTotal}, ${b.taxTotal}, ${b.total}, ${sqlStr(b.status)}, ${sqlStr(b.guestName)}, ${sqlStr(b.guestEmail)}, ${sqlStr(b.guestPhone)}, ${sqlStr(b.source)}, ${sqlStr(b.createdAt)})`,
), 500));

sql.push(insert("calendar_days", ["room_type_id", "date", "available", "price", "min_nights"], calendarDays.map((d) =>
  `(${sqlStr(d.roomTypeId)}, ${sqlStr(d.date)}, ${d.available}, ${d.price}, ${d.minNights})`,
), 500));

sql.push("commit;\n");

const appHotels = hotels.map((hotel) => ({
  id: hotel.id,
  slug: hotel.slug,
  name: hotel.name,
  destination: hotel.destination,
  type: hotel.type,
  stars: hotel.stars,
  rating: hotel.rating,
  reviewCount: hotel.reviewCount,
  priceFrom: hotel.priceFrom,
  originalPriceFrom: hotel.originalPriceFrom,
  currency: hotel.currency,
  address: hotel.address,
  lat: hotel.lat,
  lng: hotel.lng,
  distanceToCenterKm: hotel.distanceToCenterKm,
  beachfront: hotel.beachfront,
  freeCancellation: hotel.freeCancellation,
  breakfastIncluded: hotel.breakfastIncluded,
  description: hotel.description,
  highlights: hotel.highlights,
  images: hotel.images,
  amenities: hotel.amenityNames,
  rooms: hotel.rooms.map(({ ratePlans, ...room }) => ({ ...room, ratePlans })),
  reviews: hotel.reviews,
  policies: hotel.policies,
  source: hotel.source,
  osmType: hotel.osmType,
  osmId: hotel.osmId,
  sourceUrl: hotel.sourceUrl,
  attribution: hotel.attribution,
}));

const appBookings = bookings.slice(0, 300).map((booking) => ({
  id: booking.id,
  code: booking.code,
  hotelName: booking.hotelName,
  hotelSlug: booking.hotelSlug,
  roomName: booking.roomName,
  checkIn: booking.checkIn,
  checkOut: booking.checkOut,
  nights: booking.nights,
  guests: booking.guests,
  rooms: booking.rooms,
  total: booking.total,
  status: booking.status,
  guestName: booking.guestName,
  guestEmail: booking.guestEmail,
  source: booking.source,
  createdAt: booking.createdAt,
}));

const appHosts = hostProperties.map((property) => ({
  id: property.id,
  name: property.name,
  type: property.type,
  status: property.status,
  address: property.address,
  city: property.city,
  completion: property.completion,
  rooms: property.rooms,
}));

const meta = {
  generatedAt: new Date().toISOString(),
  seed: SEED,
  counts: {
    destinations: destinations.length,
    amenities: amenityDefs.length,
    hotels: hotels.length,
    roomTypes: allRooms.length,
    ratePlans: ratePlanRows.length,
    reviews: reviewRows.length,
    users: users.length,
    hostProperties: hostProperties.length,
    hostRooms: hostRoomRows.length,
    bookings: bookings.length,
    calendarDays: calendarDays.length,
    promotions: promotions.length,
    osmHotels: osmAdded,
    commonsImages: commonsImages.length,
  },
  sources: {
    osm: {
      name: "OpenStreetMap via Overpass API",
      license: "ODbL 1.0",
      attribution: osmData.attribution ?? "© OpenStreetMap contributors",
    },
    commons: {
      name: "Wikimedia Commons",
      note: "Chỉ ảnh CC0/Public domain/CC BY/CC BY-SA; xem data/commons-images.json để lấy author/license/source URL.",
    },
  },
  note: "Synthetic content + OSM facts (ODbL) + Wikimedia Commons CC images. No Booking.com content or images are included.",
};

const root = process.cwd();
fs.mkdirSync(path.join(root, "src", "data"), { recursive: true });
fs.mkdirSync(path.join(root, "supabase"), { recursive: true });
fs.writeFileSync(path.join(root, "supabase", "seed.sql"), sql.join(""));
fs.writeFileSync(path.join(root, "src", "data", "hotels.json"), JSON.stringify(appHotels, null, 2));
fs.writeFileSync(path.join(root, "src", "data", "bookings-sample.json"), JSON.stringify(appBookings, null, 2));
fs.writeFileSync(path.join(root, "src", "data", "host-properties.json"), JSON.stringify(appHosts, null, 2));
fs.writeFileSync(path.join(root, "src", "data", "dataset-meta.json"), JSON.stringify(meta, null, 2));

console.log("Generated:");
console.log(JSON.stringify(meta.counts, null, 2));
console.log("SQL:", path.join(root, "supabase", "seed.sql"));
console.log("Hotels JSON:", path.join(root, "src", "data", "hotels.json"));

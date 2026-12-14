import fs from "node:fs";
import path from "node:path";

const csvPath = path.join(process.cwd(), "data", "hotels.csv");
const outPath = path.join(process.cwd(), "src", "data", "admin-stats.json");

function parseLine(line) {
  const out = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i];
    if (c === '"') {
      if (quoted && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if (c === "," && !quoted) {
      out.push(cur);
      cur = "";
    } else {
      cur += c;
    }
  }
  out.push(cur);
  return out;
}

const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const text = fs.readFileSync(csvPath, "utf8");
const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);
const header = parseLine(lines[0]);
const idx = Object.fromEntries(header.map((key, i) => [key, i]));

const bump = (map, key, amount = 1) => {
  map.set(key, (map.get(key) ?? 0) + amount);
};
const rate = (part, total) => (total === 0 ? 0 : Math.round((part / total) * 1000) / 10);
const avg = (sum, count) => (count === 0 ? 0 : Math.round((sum / count) * 100) / 100);
const top = (map, limit = 12) =>
  [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([name, value]) => ({ name, value }));

const totals = {
  bookings: 0,
  canceled: 0,
  leadTime: 0,
  nights: 0,
  guests: 0,
  adrSum: 0,
  adrCount: 0,
  revenueProxy: 0,
};
const byHotel = new Map();
const byMonth = new Map(months.map((m) => [m, { bookings: 0, canceled: 0 }]));
const byCountry = new Map();
const byMarketSegment = new Map();
const byDistribution = new Map();
const byCustomerType = new Map();
const byDeposit = new Map();
const byRoomType = new Map();
const byYear = new Map();

for (let i = 1; i < lines.length; i += 1) {
  const row = parseLine(lines[i]);
  const num = (key) => Number.parseFloat(row[idx[key]] ?? "0") || 0;

  const hotel = row[idx.hotel] || "Unknown";
  const canceled = num("is_canceled") === 1;
  const leadTime = num("lead_time");
  const nights = num("stays_in_weekend_nights") + num("stays_in_week_nights");
  const guests = num("adults") + num("children") + num("babies");
  const adr = num("adr");
  const month = row[idx.arrival_date_month];
  const year = row[idx.arrival_date_year];

  totals.bookings += 1;
  totals.canceled += canceled ? 1 : 0;
  totals.leadTime += leadTime;
  totals.nights += nights;
  totals.guests += guests;
  if (adr > 0) {
    totals.adrSum += adr;
    totals.adrCount += 1;
  }
  if (!canceled) totals.revenueProxy += adr * nights;

  const h = byHotel.get(hotel) ?? { bookings: 0, canceled: 0, adrSum: 0, adrCount: 0 };
  h.bookings += 1;
  h.canceled += canceled ? 1 : 0;
  if (adr > 0) {
    h.adrSum += adr;
    h.adrCount += 1;
  }
  byHotel.set(hotel, h);

  const m = byMonth.get(month);
  if (m) {
    m.bookings += 1;
    m.canceled += canceled ? 1 : 0;
  }

  bump(byCountry, row[idx.country] || "Unknown");
  bump(byMarketSegment, row[idx.market_segment] || "Unknown");
  bump(byDistribution, row[idx.distribution_channel] || "Unknown");
  bump(byCustomerType, row[idx.customer_type] || "Unknown");
  bump(byDeposit, row[idx.deposit_type] || "Unknown");
  bump(byRoomType, row[idx.reserved_room_type] || "Unknown");
  bump(byYear, String(year));
}

const stats = {
  generatedAt: new Date().toISOString(),
  source: {
    name: "TidyTuesday 2020-02-11 — hotels",
    original: "Antonio, Almeida & Nunes (2019), Hotel booking demand datasets",
    url: "https://github.com/rfordatascience/tidytuesday/tree/main/data/2020/2020-02-11",
    note: "Raw CSV is not redistributed. Aggregate statistics only.",
  },
  totals: {
    bookings: totals.bookings,
    canceled: totals.canceled,
    cancelRate: rate(totals.canceled, totals.bookings),
    avgLeadTime: avg(totals.leadTime, totals.bookings),
    avgNights: avg(totals.nights, totals.bookings),
    guests: totals.guests,
    avgAdr: avg(totals.adrSum, totals.adrCount),
    revenueProxy: Math.round(totals.revenueProxy),
  },
  byHotel: [...byHotel.entries()].map(([name, v]) => ({
    name,
    bookings: v.bookings,
    cancelRate: rate(v.canceled, v.bookings),
    avgAdr: avg(v.adrSum, v.adrCount),
  })),
  byMonth: months.map((name) => {
    const v = byMonth.get(name);
    return {
      name,
      short: name.slice(0, 3),
      bookings: v.bookings,
      canceled: v.canceled,
      cancelRate: rate(v.canceled, v.bookings),
    };
  }),
  topCountries: [...byCountry.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([name, value]) => ({ name, value })),
  marketSegment: top(byMarketSegment, 10),
  distributionChannel: top(byDistribution, 6),
  customerType: top(byCustomerType, 6),
  depositType: top(byDeposit, 5),
  roomType: top(byRoomType, 12),
  byYear: [...byYear.entries()].sort().map(([name, value]) => ({ name, value })),
};

fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(stats, null, 2));
console.log("Wrote", outPath);
console.log("Bookings:", stats.totals.bookings, "Cancel rate:", stats.totals.cancelRate, "ADR:", stats.totals.avgAdr);

import fs from "node:fs";
import path from "node:path";

const CITIES = [
  { slug: "da-nang", name: "Đà Nẵng", bbox: "15.98,108.15,16.12,108.28" },
  { slug: "hoi-an", name: "Hội An", bbox: "15.85,108.30,15.93,108.40" },
  { slug: "hue", name: "Huế", bbox: "16.42,107.55,16.52,107.65" },
];

const ATTRIBUTION = "© OpenStreetMap contributors, ODbL 1.0";
const OUT = path.join(process.cwd(), "data", "osm-hotels.json");

function buildQuery(bbox) {
  return `[out:json][timeout:60];(
    node["tourism"="hotel"](${bbox});
    way["tourism"="hotel"](${bbox});
  );out center tags 25;`;
}

async function fetchOverpass(query) {
  const body = new URLSearchParams({ data: query });
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const response = await fetch("https://overpass-api.de/api/interpreter", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "SmartBookCourseProject/1.0 (OSM enrichment)",
      },
      body,
    });
    if (response.ok) return response.json();
    console.warn(`Overpass attempt ${attempt} failed: ${response.status}`);
    await new Promise((resolve) => setTimeout(resolve, 2500));
  }
  throw new Error("Overpass unavailable");
}

function addressOf(tags, city) {
  const parts = [
    tags["addr:housenumber"],
    tags["addr:street"],
    tags["addr:ward"],
    tags["addr:district"],
  ].filter(Boolean);
  return parts.length > 0 ? `${parts.join(", ")}, ${city}` : `${city}, Việt Nam`;
}

const results = [];
for (const city of CITIES) {
  console.log(`Fetching OSM hotels for ${city.name}…`);
  try {
    const data = await fetchOverpass(buildQuery(city.bbox));
    const hotels = [];
    for (const element of data.elements ?? []) {
      const tags = element.tags ?? {};
      if (!tags.name) continue;
      const lat = element.lat ?? element.center?.lat;
      const lon = element.lon ?? element.center?.lon;
      if (typeof lat !== "number" || typeof lon !== "number") continue;
      hotels.push({
        name: tags.name,
        city: city.name,
        citySlug: city.slug,
        address: addressOf(tags, city.name),
        lat,
        lng: lon,
        stars: Number.parseInt(tags.stars ?? "", 10) || null,
        tourism: tags.tourism ?? "hotel",
        osmType: element.type,
        osmId: element.id,
        sourceUrl: `https://www.openstreetmap.org/${element.type}/${element.id}`,
        attribution: ATTRIBUTION,
      });
    }
    const unique = [];
    const seen = new Set();
    for (const hotel of hotels.sort((a, b) => a.name.localeCompare(b.name, "vi"))) {
      if (seen.has(hotel.name)) continue;
      seen.add(hotel.name);
      unique.push(hotel);
      if (unique.length >= 12) break;
    }
    results.push(...unique);
    console.log(`  ${unique.length} hotels`);
  } catch (error) {
    console.warn(`  skipped: ${error.message}`);
  }
  await new Promise((resolve) => setTimeout(resolve, 1200));
}

const payload = {
  fetchedAt: new Date().toISOString(),
  attribution: ATTRIBUTION,
  license: "ODbL 1.0",
  source: "OpenStreetMap via Overpass API",
  hotels: results,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(payload, null, 2));
console.log(`Saved ${results.length} OSM hotels to ${OUT}`);

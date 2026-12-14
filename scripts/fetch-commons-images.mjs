import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const SEARCHES = [
  "hotel room Vietnam",
  "hotel lobby Vietnam",
  "resort pool Vietnam",
  "hotel Da Nang",
  "hotel Hoi An",
  "hotel Hue Vietnam",
  "hotel bedroom",
  "resort room interior",
];

const ALLOWED = [
  /^CC0/i,
  /^Public domain/i,
  /^CC BY \d\.\d/i,
  /^CC BY-SA \d\.\d/i,
];

const OUT_DIR = path.join(process.cwd(), "public", "images", "commons");
const META_PATH = path.join(process.cwd(), "data", "commons-images.json");
const LIMIT = 16;

function stripHtml(value) {
  return String(value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function allowedLicense(name) {
  return ALLOWED.some((pattern) => pattern.test(name));
}

async function searchCommons(search) {
  const params = new URLSearchParams({
    action: "query",
    format: "json",
    generator: "search",
    gsrsearch: `${search} filetype:bitmap`,
    gsrnamespace: "6",
    gsrlimit: "8",
    prop: "imageinfo",
    iiprop: "url|extmetadata",
    iiurlwidth: "1400",
  });
  const response = await fetch(`https://commons.wikimedia.org/w/api.php?${params.toString()}`, {
    headers: { "User-Agent": "SmartBookCourseProject/1.0 (Wikimedia Commons enrichment)" },
  });
  if (!response.ok) throw new Error(`Commons API ${response.status}`);
  return response.json();
}

const picked = [];
const seen = new Set();

for (const search of SEARCHES) {
  console.log(`Searching Commons: ${search}`);
  try {
    const data = await searchCommons(search);
    for (const page of Object.values(data.query?.pages ?? {})) {
      const info = page.imageinfo?.[0];
      if (!info) continue;
      const meta = info.extmetadata ?? {};
      const license = stripHtml(meta.LicenseShortName?.value);
      if (!allowedLicense(license)) continue;
      const sourceUrl = info.descriptionurl;
      if (!sourceUrl || seen.has(sourceUrl)) continue;
      const remote = info.thumburl || info.url;
      if (!remote) continue;
      seen.add(sourceUrl);
      picked.push({
        title: stripHtml(page.title),
        remote,
        sourceUrl,
        author: stripHtml(meta.Artist?.value) || "Wikimedia Commons contributor",
        license,
        licenseUrl: stripHtml(meta.LicenseUrl?.value) || sourceUrl,
        description: stripHtml(meta.ImageDescription?.value).slice(0, 240),
      });
      if (picked.length >= LIMIT) break;
    }
  } catch (error) {
    console.warn(`  skipped: ${error.message}`);
  }
  if (picked.length >= LIMIT) break;
  await new Promise((resolve) => setTimeout(resolve, 500));
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const results = [];
for (let index = 0; index < picked.length; index += 1) {
  const item = picked[index];
  const filename = `commons-${String(index + 1).padStart(2, "0")}.jpg`;
  const localPath = path.join(OUT_DIR, filename);
  try {
    const response = await fetch(item.remote, {
      headers: { "User-Agent": "SmartBookCourseProject/1.0 (Wikimedia Commons enrichment)" },
    });
    if (!response.ok) throw new Error(`image ${response.status}`);
    const buffer = Buffer.from(await response.arrayBuffer());
    await sharp(buffer).resize({ width: 1200, withoutEnlargement: true }).jpeg({ quality: 82, mozjpeg: true }).toFile(localPath);
    results.push({
      url: `/images/commons/${filename}`,
      sourceUrl: item.sourceUrl,
      author: item.author,
      license: item.license,
      licenseUrl: item.licenseUrl,
      title: item.title,
      description: item.description,
      isIllustrative: true,
    });
    console.log(`  saved ${filename} (${item.license})`);
  } catch (error) {
    console.warn(`  failed ${item.title}: ${error.message}`);
  }
}

const payload = {
  fetchedAt: new Date().toISOString(),
  source: "Wikimedia Commons API",
  note: "Chỉ ảnh CC0/Public domain/CC BY/CC BY-SA. Ảnh dùng minh họa, không đại diện đúng khách sạn.",
  images: results,
};
fs.mkdirSync(path.dirname(META_PATH), { recursive: true });
fs.writeFileSync(META_PATH, JSON.stringify(payload, null, 2));
console.log(`Saved ${results.length} Commons images to ${META_PATH}`);

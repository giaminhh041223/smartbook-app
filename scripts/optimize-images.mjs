import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const root = process.cwd();
const images = [
  ["hero.png", "hero.jpg", 1600],
  ["hotel-beach.png", "hotel-beach.jpg", 1400],
  ["hotel-city.png", "hotel-city.jpg", 1400],
  ["room-deluxe.png", "room-deluxe.jpg", 1400],
  ["room-family.png", "room-family.jpg", 1400],
  ["lobby.png", "lobby.jpg", 1400],
];

for (const [input, output, width] of images) {
  const inputPath = path.join(root, "public", "images", input);
  const outputPath = path.join(root, "public", "images", output);
  if (!fs.existsSync(inputPath)) {
    console.log("skip missing", input);
    continue;
  }
  const before = fs.statSync(inputPath).size;
  await sharp(inputPath)
    .resize({ width, withoutEnlargement: true })
    .jpeg({ quality: 82, mozjpeg: true })
    .toFile(outputPath);
  const after = fs.statSync(outputPath).size;
  fs.unlinkSync(inputPath);
  console.log(`${input} -> ${output}: ${Math.round(before / 1024)} KB -> ${Math.round(after / 1024)} KB`);
}

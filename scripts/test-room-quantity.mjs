// node scripts/test-room-quantity.mjs — SSR against synthetic data; no Next server or .env.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import * as React from "react";
import * as jsx from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

const empty = () => null;
const imports = {
  react: React,
  "react/jsx-runtime": jsx,
  "next/image": { default: empty },
  "next/link": { default: "a" },
  "next/navigation": {
    useRouter: () => ({}),
    redirect: (href) => { throw new Error(`Redirect: ${href}`); },
    notFound: () => { throw new Error("Not found"); },
  },
  "./icons": { Icon: empty },
  "./favorite-button": { FavoriteButton: empty },
  "@/components/icons": { Icon: empty, amenityIcon: empty },
  "@/components/search-bar": { SearchBar: empty },
  "@/components/facet-sidebar": { FacetSidebar: empty },
  "@/components/sort-select": { SortSelect: empty },
  "@/components/osm-map": { OsmMap: empty },
  "@/components/score-badge": { ScoreBadge: empty },
  "@/components/favorite-button": { FavoriteButton: empty },
  "@/components/hotel-gallery": { HotelGallery: empty },
  "@/components/share-button": { ShareButton: empty },
  "@/components/hotel-json-ld": { HotelJsonLd: empty },
  "@/components/booking-steps": { BookingSteps: empty },
};

function load(file) {
  const source = readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
    },
  });
  const exports = {};
  runInNewContext(outputText, {
    exports, URLSearchParams,
    require(id) {
      assert.ok(Object.hasOwn(imports, id), `Unexpected import: ${id}`);
      return imports[id];
    },
  }, { filename: file });
  return exports;
}

const format = load("lib/format.ts");
imports["./format"] = imports["@/lib/format"] = format;
imports["@/lib/search"] = load("lib/search.ts");
imports["@/lib/room-selection"] = load("lib/room-selection.ts");
imports["@/components/hotel-card"] = load("components/hotel-card.tsx");
imports["@/components/room-table"] = load("components/room-table.tsx");
imports["@/components/booking-form"] = load("components/booking-form.tsx");

const hotel = {
  id: "demo", slug: "demo", name: "Demo", destination: { name: "Demo", slug: "demo" },
  rating: 9, stars: 3, type: "hotel", amenities: [], highlights: [], reviews: [], policies: {},
  images: [{ url: "/demo.jpg" }], priceFrom: 50000,
  rooms: [
    { id: "one", name: "One", maxGuests: 3, price: 50000, roomsLeft: 3 },
    { id: "small", name: "Small", maxGuests: 1, price: 60000, roomsLeft: 3 },
    { id: "suite", name: "Suite", maxGuests: 4, price: 200000, roomsLeft: 4 },
    { id: "twin", name: "Twin", maxGuests: 2, price: 100000, roomsLeft: 1 },
  ].map((room) => ({ ...room, taxRate: 0.13 })),
};
const checkin = format.addDaysISO(format.todayISO(), 7);
const checkout = format.addDaysISO(checkin, 2);
const search = { checkin, checkout, adults: "2", children: "1", rooms: "2" };
let stock = { one: 1, small: 3, suite: 4, twin: 2 };
let nextPath;
imports["@/lib/auth-server"] = {
  requireUser: async (url) => { nextPath = url; return {}; },
};
imports["@/lib/data"] = {
  destinations: [], loadHotels: async () => [hotel], loadHotelBySlug: async () => hotel,
};
imports["@/lib/db"] = {
  hasDatabase: () => true,
  getAvailableHotelPrices: async (...args) => {
    assert.deepEqual(args, [checkin, checkout, 2, 3]);
    return new Map([[hotel.id, 100000]]);
  },
  getRoomAvailability: async () => stock,
};

const Search = load("app/(site)/search/page.tsx").default;
const Detail = load("app/(site)/hotel/[slug]/page.tsx").default;
const Checkout = load("app/(site)/booking/[slug]/page.tsx").default;

async function render(Page, query) {
  return renderToStaticMarkup(await Page({
    params: Promise.resolve({ slug: hotel.slug }), searchParams: Promise.resolve(query),
  }));
}

function paramsFrom(markup, prefix) {
  const url = [...markup.matchAll(/href="([^"]+)"/g)].map((match) => match[1])
    .find((href) => href.startsWith(prefix));
  assert.ok(url, `Missing link: ${prefix}`);
  return Object.fromEntries(new URL(url.replaceAll("&amp;", "&"), "https://example.test").searchParams);
}

const detailParams = paramsFrom(await render(Search, search), "/hotel/demo?");
assert.deepEqual(detailParams, search);
const detail = await render(Detail, detailParams);
assert.match(detail, /<option[^>]*selected[^>]*>2 phòng<\/option>/);
assert.match(detail, /2 đêm · 2 phòng · 3 khách/);
assert.ok(detail.includes(format.vnd(452000)), "two nights, two rooms, 13% tax");
const order = paramsFrom(detail, "/booking/demo?");
assert.deepEqual(order, { ...search, room: "twin", qty: "2" }, "cheapest eligible room only");

const form = await render(Checkout, order);
assert.match(form, /2 đêm · 2 phòng · 3 khách/);
assert.ok(form.includes(format.vnd(452000)), "nightly override may exceed default inventory");
assert.ok(nextPath.startsWith("/booking/demo?"));
const afterLogin = Object.fromEntries(new URL(nextPath, "https://example.test").searchParams);
assert.deepEqual(afterLogin, order);
assert.match(await render(Checkout, { ...order, rooms: undefined }), /2 phòng · 3 khách/);
assert.match(await render(Checkout, { ...order, qty: undefined }), /2 phòng · 3 khách/);
assert.doesNotMatch(await render(Checkout, { ...order, room: "small" }), /booking-submit/);
assert.doesNotMatch(await render(Detail, { ...search, adults: "8" }), /room-book/);
assert.doesNotMatch(await render(Checkout, { ...order, room: "suite", adults: "8", qty: "4" }), /booking-submit/);

stock = { ...stock, twin: 1 };
const changed = await render(Checkout, afterLogin);
assert.doesNotMatch(changed, /booking-submit/, "do not silently lower the quantity or switch rooms");
assert.deepEqual(paramsFrom(changed, "/hotel/demo?"), search);
assert.equal(paramsFrom(await render(Detail, search), "/booking/demo?").room, "suite");
stock = { one: 1, small: 3, twin: 1 }; // missing room type is unavailable
const shortage = await render(Detail, search);
assert.doesNotMatch(shortage, /room-book/);
assert.match(shortage, /<option[^>]*selected[^>]*>2 phòng<\/option>/);
console.log("PASS  search → detail → checkout: quantity, guests, pricing, login return URL and inventory changes");

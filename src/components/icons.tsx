import type { ReactNode, SVGProps } from "react";

export type IconName =
  | "book"
  | "search"
  | "mapPin"
  | "calendar"
  | "users"
  | "bed"
  | "plane"
  | "car"
  | "sparkles"
  | "taxi"
  | "star"
  | "heart"
  | "filter"
  | "chevronDown"
  | "chevronRight"
  | "wifi"
  | "snowflake"
  | "pool"
  | "waves"
  | "coffee"
  | "utensils"
  | "flower"
  | "dumbbell"
  | "parking"
  | "clock"
  | "elevator"
  | "paw"
  | "sun"
  | "eye"
  | "bath"
  | "tv"
  | "volume"
  | "wine"
  | "trees"
  | "ban"
  | "check"
  | "shield"
  | "creditCard"
  | "home"
  | "building"
  | "chart"
  | "settings"
  | "arrowRight"
  | "globe"
  | "menu"
  | "close"
  | "share"
  | "photo"
  | "tag"
  | "helpCircle"
  | "spark"
  | "utensilsCrossed"
  | "door"
  | "calendarCheck";

const PATHS: Record<IconName, ReactNode> = {
  book: (
    <>
      <path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H19v17H7.5A2.5 2.5 0 0 0 5 21.5V4.5Z" />
      <path d="M5 17.5A2.5 2.5 0 0 1 7.5 15H19" />
      <path d="M9 6h6M9 9h4" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4 4" />
    </>
  ),
  mapPin: (
    <>
      <path d="M12 21s7-5.1 7-11a7 7 0 1 0-14 0c0 5.9 7 11 7 11Z" />
      <circle cx="12" cy="10" r="2.4" />
    </>
  ),
  calendar: (
    <>
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M8 3v4m8-4v4M4 10h16" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3 20v-1.5A4.5 4.5 0 0 1 7.5 14h3A4.5 4.5 0 0 1 15 18.5V20" />
      <path d="M16 5.2a3.2 3.2 0 0 1 0 6.2M18 14.2a4.5 4.5 0 0 1 3 4.3V20" />
    </>
  ),
  bed: (
    <>
      <path d="M3 19v-9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v9M3 15h18M7 8V6h10v2" />
      <path d="M7 19v-4m10 4v-4" />
    </>
  ),
  plane: <path d="M2 13.5 21 3l-4.5 18-4-7-7.5-.5Z" />,
  car: (
    <>
      <path d="m5 11 2-5h10l2 5M4 11h16v6H4z" />
      <path d="M7 17v2m10-2v2M7.5 14h.01M16.5 14h.01" />
    </>
  ),
  sparkles: (
    <>
      <path d="m12 3 1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6L12 3Z" />
      <path d="m5 15 .8 2.2L8 18l-2.2.8L5 21l-.8-2.2L2 18l2.2-.8L5 15Z" />
      <path d="m19 15 .6 1.6L21 17l-1.4.4L19 19l-.6-1.6L17 17l1.4-.4L19 15Z" />
    </>
  ),
  taxi: (
    <>
      <path d="M5 12h14l-1.2-4H6.2L5 12Z" />
      <path d="M4 12h16v5H4zM7 17v2m10-2v2M8 12V9h8v3" />
      <path d="M9 6h6" />
    </>
  ),
  star: <path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6-5.4-2.9-5.4 2.9 1-6-4.4-4.3 6.1-.9L12 3Z" fill="currentColor" stroke="none" />,
  heart: <path d="M12 20s-7-4.4-7-9.4A4.1 4.1 0 0 1 12 7a4.1 4.1 0 0 1 7 3.6C19 15.6 12 20 12 20Z" />,
  filter: <path d="M4 6h16M7 12h10m-7 6h4" />,
  chevronDown: <path d="m6 9 6 6 6-6" />,
  chevronRight: <path d="m9 6 6 6-6 6" />,
  wifi: (
    <>
      <path d="M3 9a15 15 0 0 1 18 0M6 12.5a10 10 0 0 1 12 0M9 16a5 5 0 0 1 6 0" />
      <circle cx="12" cy="19" r="1" fill="currentColor" stroke="none" />
    </>
  ),
  snowflake: (
    <>
      <path d="M12 2v20M4.5 6.5l15 11m0-11-15 11" />
      <path d="m9 4 3 3 3-3M9 20l3-3 3 3M4 10l4 2-4 2m16-4-4 2 4 2" />
    </>
  ),
  pool: <path d="M3 16c2 0 2 1 4 1s2-1 4-1 2 1 4 1 2-1 4-1M3 20c2 0 2 1 4 1s2-1 4-1 2 1 4 1 2-1 4-1M7 12V5a2 2 0 0 1 4 0v7m2 0V7a2 2 0 0 1 4 0v5" />,
  waves: <path d="M3 8c2 0 2 1 4 1s2-1 4-1 2 1 4 1 2-1 4-1M3 13c2 0 2 1 4 1s2-1 4-1 2 1 4 1 2-1 4-1M3 18c2 0 2 1 4 1s2-1 4-1 2 1 4 1 2-1 4-1" />,
  coffee: (
    <>
      <path d="M4 8h12v7a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8Z" />
      <path d="M16 9h2a3 3 0 0 1 0 6h-2M7 2v2m4-2v2m4-2v2" />
    </>
  ),
  utensils: <path d="M7 2v8a3 3 0 0 0 6 0V2M10 10v12M17 2v20M17 2c2 2 2 5 0 7" />,
  flower: (
    <>
      <circle cx="12" cy="12" r="2.2" />
      <path d="M12 9.8c-1.7-1.6-1.7-4.2 0-5.8 1.7 1.6 1.7 4.2 0 5.8Zm2.2 2.2c1.6-1.7 4.2-1.7 5.8 0-1.6 1.7-4.2 1.7-5.8 0Zm-2.2 2.2c1.7 1.6 1.7 4.2 0 5.8-1.7-1.6-1.7-4.2 0-5.8Zm-2.2-2.2c-1.6 1.7-4.2 1.7-5.8 0 1.6-1.7 4.2-1.7 5.8 0Z" />
    </>
  ),
  dumbbell: <path d="M6 9v6m12-6v6M3 11v2m18-2v2M6 12h12M4 9h2v6H4zm14 0h2v6h-2z" />,
  parking: <path d="M7 20V4h5a5 5 0 0 1 0 10H7" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7v5l3.5 2" />
    </>
  ),
  elevator: (
    <>
      <rect x="6" y="3" width="12" height="18" rx="1.5" />
      <path d="M9 8h6M9 16h6M10 6l2-2 2 2m-4 12 2 2 2-2" />
    </>
  ),
  paw: (
    <>
      <circle cx="7" cy="9" r="1.4" />
      <circle cx="11" cy="6.5" r="1.4" />
      <circle cx="15.5" cy="7.5" r="1.4" />
      <circle cx="18" cy="11" r="1.4" />
      <path d="M12.5 11c-2.6 0-5.5 2-5.5 4.4 0 1.5 1.1 2.6 2.6 2.6 1 0 1.8-.5 2.9-.5s1.9.5 2.9.5c1.5 0 2.6-1.1 2.6-2.6C18 13 15.1 11 12.5 11Z" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="3.5" />
      <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M19 5l-1.4 1.4M6.4 17.6 5 19" />
    </>
  ),
  eye: (
    <>
      <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" />
      <circle cx="12" cy="12" r="2.5" />
    </>
  ),
  bath: (
    <>
      <path d="M4 12h16v3a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-3ZM7 12V5a2 2 0 0 1 4 0v2" />
      <path d="M7 19v2m10-2v2" />
    </>
  ),
  tv: <rect x="3" y="5" width="18" height="12" rx="2" />,
  volume: <path d="M11 5 6.5 9H3v6h3.5L11 19V5Zm4 4a4 4 0 0 1 0 6m2.5-8.5a7.5 7.5 0 0 1 0 11" />,
  wine: <path d="M8 3h8l-1 7a3 3 0 0 1-6 0L8 3Zm4 7v9m-3 0h6" />,
  trees: (
    <>
      <path d="m12 3 4 6h-2.5l3.5 5H7l3.5-5H8l4-6Z" />
      <path d="M12 14v7" />
    </>
  ),
  ban: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m6 6 12 12" />
    </>
  ),
  check: <path d="m5 12 4 4L19 6" />,
  shield: <path d="M12 3l8 4v5c0 5-3.4 8.2-8 9-4.6-.8-8-4-8-9V7l8-4Z" />,
  creditCard: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 10h18M7 15h3" />
    </>
  ),
  home: <path d="m4 11 8-7 8 7v9H4v-9Zm5 9v-6h6v6" />,
  building: (
    <>
      <path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16M15 9h4a1 1 0 0 1 1 1v11M8 8h3M8 12h3M8 16h3M4 21h16" />
    </>
  ),
  chart: <path d="M4 19V5m0 14h16M8 15l3-4 3 2 4-6" />,
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19 12a7 7 0 0 0-.1-1l2-1.5-2-3.4-2.3 1a7 7 0 0 0-1.7-1L14.5 3h-5l-.4 2.1a7 7 0 0 0-1.7 1l-2.3-1-2 3.4L5.1 11a7 7 0 0 0 0 2l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 1.7 1l.4 2.1h5l.4-2.1a7 7 0 0 0 1.7-1l2.3 1 2-3.4-2-1.5a7 7 0 0 0 .1-1Z" />
    </>
  ),
  arrowRight: <path d="M5 12h14m-5-5 5 5-5 5" />,
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.3 2.4 3.4 5.4 3.4 8.5S14.3 18.1 12 20.5c-2.3-2.4-3.4-5.4-3.4-8.5S9.7 5.9 12 3.5Z" />
    </>
  ),
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  share: (
    <>
      <circle cx="18" cy="5" r="2.5" />
      <circle cx="6" cy="12" r="2.5" />
      <circle cx="18" cy="19" r="2.5" />
      <path d="m8.2 10.8 7.6-4.4m-7.6 6.8 7.6 4.4" />
    </>
  ),
  photo: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="8.5" cy="9.5" r="1.5" />
      <path d="m4 17 5-5 4 4 2-2 4 4" />
    </>
  ),
  tag: (
    <>
      <path d="M3 12V5a2 2 0 0 1 2-2h7l9 9-9 9-9-9Z" />
      <circle cx="8" cy="8" r="1.2" />
    </>
  ),
  helpCircle: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.7 9a2.5 2.5 0 1 1 4.4 1.7c-.9.8-1.6 1.3-1.6 2.8M12 17h.01" />
    </>
  ),
  spark: <path d="m12 3 1.8 4.7L18.5 9l-4.7 1.8L12 15.5l-1.8-4.7L5.5 9l4.7-1.3L12 3Z" />,
  utensilsCrossed: <path d="M4 3l16 18M20 3 4 21M7 3v4a3 3 0 0 0 6 0V3M17 3v6a3 3 0 0 1-4 2.8" />,
  door: <path d="M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17M3 21h18M15 12h.01" />,
  calendarCheck: (
    <>
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M8 3v4m8-4v4M4 10h16m-11 5 2 2 4-4" />
    </>
  ),
};

export function Icon({
  name,
  size = 18,
  className,
  ...props
}: { name: IconName; size?: number; className?: string } & Omit<SVGProps<SVGSVGElement>, "name">) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    >
      {PATHS[name]}
    </svg>
  );
}

export function amenityIcon(name: string): IconName {
  const value = name.toLowerCase();
  if (value.includes("wifi")) return "wifi";
  if (value.includes("điều hòa")) return "snowflake";
  if (value.includes("hồ bơi")) return "pool";
  if (value.includes("biển")) return "waves";
  if (value.includes("bữa sáng")) return "coffee";
  if (value.includes("nhà hàng")) return "utensils";
  if (value.includes("spa")) return "flower";
  if (value.includes("gym")) return "dumbbell";
  if (value.includes("đỗ xe")) return "parking";
  if (value.includes("đưa đón")) return "plane";
  if (value.includes("lễ tân")) return "clock";
  if (value.includes("thang máy")) return "elevator";
  if (value.includes("gia đình")) return "users";
  if (value.includes("thú nuôi")) return "paw";
  if (value.includes("ban công")) return "sun";
  if (value.includes("nhìn ra biển")) return "eye";
  if (value.includes("bếp")) return "utensils";
  if (value.includes("máy giặt")) return "spark";
  if (value.includes("phòng tắm")) return "bath";
  if (value.includes("tv")) return "tv";
  if (value.includes("cách âm")) return "volume";
  if (value.includes("bar")) return "wine";
  if (value.includes("sân hiên")) return "trees";
  if (value.includes("hút thuốc")) return "ban";
  return "check";
}

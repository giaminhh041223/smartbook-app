export type HotelType = "hotel" | "resort" | "apartment" | "villa" | "homestay" | "hostel";

export type RatePlan = {
  name: string;
  price: number;
  refundable: boolean;
  breakfast: boolean;
  payAtProperty: boolean;
  cancellationDeadline: string | null;
  isDefault: boolean;
};

export type RoomType = {
  id: string;
  name: string;
  sizeM2: number;
  bed: string;
  maxGuests: number;
  view: string;
  price: number;
  originalPrice: number;
  taxRate: number;
  refundable: boolean;
  breakfast: boolean;
  payAtProperty: boolean;
  roomsLeft: number;
  perks: string[];
  ratePlans: RatePlan[];
  sortOrder: number;
};

export type Review = {
  id: string;
  author: string;
  country: string;
  score: number;
  title: string;
  body: string;
  stayDate: string;
};

export type HotelImage = {
  url: string;
  alt: string;
  sortOrder: number;
  sourceUrl?: string;
  author?: string;
  license?: string;
  licenseUrl?: string;
  isIllustrative?: boolean;
};

export type HotelPolicies = {
  checkIn: string;
  checkOut: string;
  pets: string;
  children: string;
  payment: string;
};

export type Hotel = {
  id: string;
  slug: string;
  name: string;
  destination: { slug: string; name: string; region: string };
  type: HotelType;
  stars: number;
  rating: number;
  reviewCount: number;
  priceFrom: number;
  originalPriceFrom: number;
  currency: string;
  address: string;
  lat: number;
  lng: number;
  distanceToCenterKm: number;
  beachfront: boolean;
  freeCancellation: boolean;
  breakfastIncluded: boolean;
  description: string;
  highlights: string[];
  images: HotelImage[];
  amenities: string[];
  rooms: RoomType[];
  reviews: Review[];
  policies: HotelPolicies;
  source?: "synthetic" | "osm";
  osmType?: string;
  osmId?: number;
  sourceUrl?: string;
  attribution?: string;
};

export type BookingStatus =
  | "pending_payment"
  | "confirmed"
  | "partially_cancelled"
  | "cancelled"
  | "expired"
  | "unfulfillable"
  | "completed";

export type Booking = {
  id: string;
  code: string;
  hotelName: string;
  hotelSlug: string;
  roomName: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  guests: number;
  rooms: number;
  total: number;
  status: BookingStatus;
  guestName: string;
  guestEmail: string;
  guestPhone?: string;
  source: string;
  createdAt: string;
  refundTotal?: number;
  cancelledAt?: string | null;
  refundable?: boolean;
  expiresAt?: string | null;
  reviewId?: string | null;
  reviewScore?: number | null;
};

export type HostRoom = {
  id: string;
  name: string;
  price: number;
  inventory: number;
  roomTypeId?: string;
  maxGuests?: number;
  sizeM2?: number;
  sortOrder?: number;
};

export type HostProperty = {
  id: string;
  name: string;
  type: HotelType;
  status: "draft" | "in_review" | "live" | "paused" | "rejected";
  address: string;
  city: string;
  completion: number;
  rooms: HostRoom[];
  createdAt?: string;
  description?: string;
  images?: string[];
  amenities?: string[];
  slug?: string;
  hotelSlug?: string;
  rejectionReason?: string;
  refundable?: boolean;
  breakfast?: boolean;
  pets?: boolean;
};

export type SortKey = "recommended" | "price_asc" | "price_desc" | "rating" | "distance";

export type SearchQuery = {
  destination: string;
  checkin: string;
  checkout: string;
  adults: number;
  children: number;
  rooms: number;
  minPrice: number;
  maxPrice: number;
  stars: string;
  types: string;
  amenities: string;
  rating: number;
  freeCancellation: boolean;
  breakfast: boolean;
  sort: SortKey;
  page: number;
};

export type FacetOption = {
  value: string;
  label: string;
  count: number;
};

export type Facets = {
  destinations: FacetOption[];
  types: FacetOption[];
  stars: FacetOption[];
  amenities: FacetOption[];
  priceMin: number;
  priceMax: number;
  total: number;
};

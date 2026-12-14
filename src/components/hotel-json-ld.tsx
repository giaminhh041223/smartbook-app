import type { Hotel } from "@/lib/types";
import { SITE_NAME, SITE_URL } from "@/lib/site";

function absolute(url: string) {
  try {
    return new URL(url, SITE_URL).toString();
  } catch {
    return url;
  }
}

export function HotelJsonLd({ hotel }: { hotel: Hotel }) {
  const url = `${SITE_URL}/hotel/${hotel.slug}`;
  const images = hotel.images.slice(0, 4).map((image) => absolute(image.url));
  const graph: Record<string, unknown>[] = [
    {
      "@type": "Hotel",
      "@id": `${url}#hotel`,
      name: hotel.name,
      description: hotel.description.replace(/\s+/g, " ").slice(0, 500),
      url,
      image: images,
      address: {
        "@type": "PostalAddress",
        streetAddress: hotel.address,
        addressLocality: hotel.destination.name,
        addressRegion: hotel.destination.region,
        addressCountry: "VN",
      },
      geo: {
        "@type": "GeoCoordinates",
        latitude: hotel.lat,
        longitude: hotel.lng,
      },
      starRating: {
        "@type": "Rating",
        ratingValue: hotel.stars,
        bestRating: 5,
      },
      priceRange: "VND",
      checkinTime: hotel.policies.checkIn,
      checkoutTime: hotel.policies.checkOut,
      ...(hotel.reviewCount > 0
        ? {
            aggregateRating: {
              "@type": "AggregateRating",
              ratingValue: hotel.rating,
              reviewCount: hotel.reviewCount,
              bestRating: 10,
              worstRating: 1,
            },
          }
        : {}),
      offers: {
        "@type": "Offer",
        url,
        price: hotel.priceFrom,
        priceCurrency: "VND",
        availability: "https://schema.org/InStock",
      },
      ...(hotel.sourceUrl ? { sameAs: hotel.sourceUrl } : {}),
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: SITE_NAME, item: `${SITE_URL}/` },
        { "@type": "ListItem", position: 2, name: "Tìm chỗ nghỉ", item: `${SITE_URL}/search` },
        {
          "@type": "ListItem",
          position: 3,
          name: hotel.destination.name,
          item: `${SITE_URL}/search?destination=${encodeURIComponent(hotel.destination.slug)}`,
        },
        { "@type": "ListItem", position: 4, name: hotel.name, item: url },
      ],
    },
  ];

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(
          /</g,
          "\\u003c",
        ),
      }}
    />
  );
}

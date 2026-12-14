import type { Metadata } from "next";
import { Be_Vietnam_Pro, Manrope } from "next/font/google";
import "./globals.css";
import { AppProvider } from "@/lib/store";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

const beVietnam = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-be-vietnam",
  display: "swap",
});

const manrope = Manrope({
  subsets: ["latin"],
  variable: "--font-manrope",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: SITE_NAME,
  category: "travel",
  title: {
    default: "SmartBook — Đặt phòng thông minh",
    template: "%s | SmartBook",
  },
  description: SITE_DESCRIPTION,
  openGraph: {
    type: "website",
    locale: "vi_VN",
    siteName: SITE_NAME,
    title: "SmartBook — Đặt phòng thông minh",
    description: SITE_DESCRIPTION,
    images: [
      {
        url: "/images/hero.jpg",
        width: 1600,
        height: 914,
        alt: "SmartBook — chỗ nghỉ tại Việt Nam",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "SmartBook — Đặt phòng thông minh",
    description: SITE_DESCRIPTION,
    images: ["/images/hero.jpg"],
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="vi" data-scroll-behavior="smooth" className={`${beVietnam.variable} ${manrope.variable}`}>
      <body className="min-h-screen bg-cream text-ink antialiased">
        <AppProvider>{children}</AppProvider>
      </body>
    </html>
  );
}

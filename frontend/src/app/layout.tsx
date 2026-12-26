import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { AuthProvider } from "@/lib/auth";
import { SiteContentProvider } from "@/lib/siteContent";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { RevealObserver } from "@/components/ui";

// Self-hosted fonts keep builds independent of external font services.
const cormorant = localFont({
  src: [
    { path: "../fonts/cormorant-garamond-latin.woff2", weight: "400 700", style: "normal" },
    { path: "../fonts/cormorant-garamond-latin-italic.woff2", weight: "400 700", style: "italic" },
  ],
  variable: "--font-cormorant",
  display: "swap",
});

const jost = localFont({
  src: [{ path: "../fonts/jost-latin.woff2", weight: "300 700", style: "normal" }],
  variable: "--font-jost",
  display: "swap",
});

export const metadata: Metadata = {
  title: "ShishuVan — Little Things, Big Love | Babycare & Kidswear",
  description: "Thoughtfully made babycare and kidswear for every little stage, from newborn to teens. Soft fabrics, joyful prints, age-perfect fit.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#F8F5FF",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${cormorant.variable} ${jost.variable}`}>
      <body>
        <a className="skip-link" href="#content">Skip to content</a>
        <AuthProvider>
          <SiteContentProvider>
            <RevealObserver />
            <Header />
            <main id="content" className="min-h-[60vh]">{children}</main>
            <Footer />
          </SiteContentProvider>
        </AuthProvider>
      </body>
    </html>
  );
}

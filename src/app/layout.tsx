import { SiteFooter } from "@/components/ui/SiteFooter";
import type { Metadata } from "next";
import { Big_Shoulders, IBM_Plex_Mono, Public_Sans } from "next/font/google";
import "./globals.css";
import { QueryProvider } from "@/store/queryClient";

// The three voices of the field-guide theme (see globals.css).
// Google folded "Big Shoulders Display" into Big Shoulders with an optical-size axis; loading
// `opsz` lets the browser pick the Display cut automatically at poster sizes.
const bigShoulders = Big_Shoulders({
  variable: "--font-big-shoulders",
  subsets: ["latin"],
  axes: ["opsz"],
});

const publicSans = Public_Sans({
  variable: "--font-public-sans",
  subsets: ["latin"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["500", "600"],
});

export const metadata: Metadata = {
  title: "FPV Builder",
  description: "Pick your parts, bank the compatibility checks, fly the quad.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${bigShoulders.variable} ${publicSans.variable} ${plexMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-paper text-ink">
        <QueryProvider>{children}</QueryProvider>
        <SiteFooter />
      </body>
    </html>
  );
}

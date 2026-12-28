import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = { title: { default: "MediaHub", template: "%s · MediaHub" }, robots: { index: false, follow: false } };
export const viewport: Viewport = { themeColor: "#0b0d10" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}

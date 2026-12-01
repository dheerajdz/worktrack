import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "WorkTrack · Employee Work Tracking",
  description:
    "Telegram-based attendance, task updates and work hour tracking with an admin dashboard.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-full antialiased">{children}</body>
    </html>
  );
}

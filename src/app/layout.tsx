import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { cookies, headers } from "next/headers";
import "./globals.css";
import { Toaster } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { AgeGate } from "@/components/age/AgeGate";
import {
  AGE_BLOCKED_COOKIE,
  AGE_VERIFIED_COOKIE,
  isAgeGateExempt,
} from "@/lib/ageGate";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "NexusLive — 18+ Live Models & Community Creators",
  description:
    "NexusLive is an 18+ platform for live models, community creators, and real-time PK battles. Age verification is required.",
};

export const viewport: Viewport = {
  themeColor: "#0a0a0a",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  const pathname = headerStore.get("x-pathname") || "/";
  const exempt = isAgeGateExempt(pathname);
  const verified = cookieStore.get(AGE_VERIFIED_COOKIE)?.value === "1";
  const blocked = cookieStore.get(AGE_BLOCKED_COOKIE)?.value === "1";

  let content: React.ReactNode;
  if (exempt) {
    content = <AppShell>{children}</AppShell>;
  } else if (blocked) {
    content = <AgeGate mode="blocked" />;
  } else if (verified) {
    content = <AppShell>{children}</AppShell>;
  } else {
    content = <AgeGate mode="gate" />;
  }

  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full bg-background antialiased`}
    >
      <body className="min-h-full bg-background text-foreground">
        {content}
        <Toaster richColors position="top-right" />
      </body>
    </html>
  );
}

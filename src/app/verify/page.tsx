import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Age Verification Required — NexusLive",
  robots: { index: false, follow: false },
};

// Middleware rewrites unverified requests here so protected page segments are
// never rendered. The root layout supplies the age gate UI.
export default function VerifyPage() {
  return null;
}

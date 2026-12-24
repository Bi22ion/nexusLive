import Link from "next/link";

export default function PrivacyPolicyPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-6 py-16 text-white">
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-red-400">Legal</p>
      <h1 className="text-3xl font-black uppercase italic tracking-tighter">Privacy Policy</h1>
      <p className="text-sm leading-relaxed text-neutral-300">
        This policy explains what NexusLive stores to operate the platform, protect users, and
        keep age-restricted content behind a verified 18+ gate.
      </p>
      <section className="space-y-3">
        <h2 className="text-lg font-bold tracking-tight text-white">What we collect</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-neutral-300">
          <li>Account details you provide, such as your email address and username.</li>
          <li>Usage and technical data needed to keep the service secure and reliable.</li>
          <li>Payment and payout details processed through our payment partners.</li>
          <li>
            An age-verification flag stored in a cookie and browser storage for 30 days so you
            do not have to confirm your age on every page.
          </li>
        </ul>
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-bold tracking-tight text-white">How data is used</h2>
        <p className="text-sm leading-relaxed text-neutral-300">
          We use data to deliver live rooms and creator features, process payments, prevent
          fraud and abuse, comply with legal obligations, and enforce our{" "}
          <Link
            href="/legal/terms"
            className="text-red-300 underline underline-offset-2 hover:text-white"
          >
            Terms of Service
          </Link>
          .
        </p>
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-bold tracking-tight text-white">Your choices</h2>
        <p className="text-sm leading-relaxed text-neutral-300">
          You can clear the age-verification cookie and browser storage at any time. To request
          access, correction, or deletion of your account data, or to report privacy concerns,
          contact us through the{" "}
          <Link
            href="/support/contact"
            className="text-red-300 underline underline-offset-2 hover:text-white"
          >
            support page
          </Link>
          .
        </p>
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-bold tracking-tight text-white">Related policies</h2>
        <p className="text-sm leading-relaxed text-neutral-300">
          See our{" "}
          <Link href="/legal/2257" className="text-red-300 underline underline-offset-2 hover:text-white">
            18 U.S.C. 2257 Statement
          </Link>{" "}
          and{" "}
          <Link href="/legal/dmca" className="text-red-300 underline underline-offset-2 hover:text-white">
            DMCA Policy
          </Link>
          .
        </p>
      </section>
    </div>
  );
}

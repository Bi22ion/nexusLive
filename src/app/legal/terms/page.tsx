import Link from "next/link";

export default function TermsOfServicePage() {
  return (
    <div className="mx-auto max-w-4xl space-y-8 px-6 py-16 text-white">
      <header className="space-y-3">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-red-400">Legal</p>
        <h1 className="text-3xl font-black uppercase italic tracking-tighter">
          Terms of Service
        </h1>
        <p className="text-sm leading-relaxed text-neutral-300">
          These terms govern your access to NexusLive. By entering the site you confirm that
          you are at least 18 years old (or the age of majority in your jurisdiction) and that
          you accept these terms.
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="text-lg font-bold tracking-tight text-white">1. Eligibility</h2>
        <p className="text-sm leading-relaxed text-neutral-300">
          NexusLive is strictly for adults. You may not access live rooms, previews, profiles,
          or chats if you are under 18 or if adult content is restricted where you live. You
          are responsible for complying with the laws of your jurisdiction.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold tracking-tight text-white">2. Acceptable use</h2>
        <p className="text-sm leading-relaxed text-neutral-300">
          Do not harass performers or other users, share illegal content, attempt to bypass
          age verification, scrape or resell the service, or interfere with platform security.
          We may suspend or terminate access for violations of these rules.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold tracking-tight text-white">3. User content and reports</h2>
        <p className="text-sm leading-relaxed text-neutral-300">
          You are responsible for content you submit. If you encounter content that appears
          unlawful, non-consensual, or infringing, use our{" "}
          <Link
            href="/support/contact#report-abuse"
            className="text-red-300 underline underline-offset-2 hover:text-white"
          >
            Report Abuse / Content Removal
          </Link>{" "}
          process or submit a notice under our{" "}
          <Link
            href="/legal/dmca"
            className="text-red-300 underline underline-offset-2 hover:text-white"
          >
            DMCA Policy
          </Link>
          .
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold tracking-tight text-white">4. Third-party rooms</h2>
        <p className="text-sm leading-relaxed text-neutral-300">
          Some live rooms are provided by third-party partners. When you open a partner room,
          you leave NexusLive and are subject to that provider&apos;s terms and privacy policy.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold tracking-tight text-white">5. Disclaimers</h2>
        <p className="text-sm leading-relaxed text-neutral-300">
          The service is provided on an &quot;as is&quot; and &quot;as available&quot; basis.
          Availability, performers, and pricing may change without notice. To the maximum
          extent permitted by law, NexusLive is not liable for indirect or consequential
          losses arising from your use of the service.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold tracking-tight text-white">6. Related policies</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-neutral-300">
          <li>
            <Link href="/legal/privacy" className="text-red-300 underline underline-offset-2 hover:text-white">
              Privacy Policy
            </Link>
          </li>
          <li>
            <Link href="/legal/2257" className="text-red-300 underline underline-offset-2 hover:text-white">
              18 U.S.C. 2257 Statement
            </Link>
          </li>
          <li>
            <Link href="/legal/dmca" className="text-red-300 underline underline-offset-2 hover:text-white">
              DMCA Policy
            </Link>
          </li>
        </ul>
      </section>
    </div>
  );
}

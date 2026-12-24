import Link from "next/link";

export default function DmcaPolicyPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-6 py-16 text-white">
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-red-400">Legal</p>
      <h1 className="text-3xl font-black uppercase italic tracking-tighter">DMCA Policy</h1>
      <p className="text-sm leading-relaxed text-neutral-300">
        NexusLive respects intellectual property rights. If you believe content available on or
        through NexusLive infringes your copyright, send a written DMCA notice with enough
        detail for us to identify and review the material.
      </p>
      <section className="space-y-3">
        <h2 className="text-lg font-bold tracking-tight text-white">What to include</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-neutral-300">
          <li>Your physical or electronic signature as the copyright owner or authorized agent.</li>
          <li>Identification of the copyrighted work claimed to be infringed.</li>
          <li>Identification of the material and its URL so we can locate it.</li>
          <li>Your contact details (email and phone number).</li>
          <li>A statement of good-faith belief that the use is unauthorized.</li>
          <li>A statement, under penalty of perjury, that the information is accurate.</li>
        </ul>
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-bold tracking-tight text-white">Submit a notice</h2>
        <p className="text-sm leading-relaxed text-neutral-300">
          Use the{" "}
          <Link
            href="/support/contact#report-abuse"
            className="text-red-300 underline underline-offset-2 hover:text-white"
          >
            Report Abuse / Content Removal
          </Link>{" "}
          contact option and select DMCA in the subject line. We may remove or disable access to
          the material while a claim is reviewed.
        </p>
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-bold tracking-tight text-white">Related policies</h2>
        <p className="text-sm leading-relaxed text-neutral-300">
          See also our{" "}
          <Link href="/legal/2257" className="text-red-300 underline underline-offset-2 hover:text-white">
            18 U.S.C. 2257 Statement
          </Link>
          ,{" "}
          <Link href="/legal/privacy" className="text-red-300 underline underline-offset-2 hover:text-white">
            Privacy Policy
          </Link>
          , and{" "}
          <Link href="/legal/terms" className="text-red-300 underline underline-offset-2 hover:text-white">
            Terms of Service
          </Link>
          .
        </p>
      </section>
    </div>
  );
}

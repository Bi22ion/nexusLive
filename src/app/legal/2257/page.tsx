import Link from "next/link";

export default function Compliance2257Page() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 px-6 py-16 text-white">
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-red-400">Legal</p>
      <h1 className="text-3xl font-black uppercase italic tracking-tighter">
        18 U.S.C. 2257 Statement
      </h1>
      <p className="text-sm leading-relaxed text-neutral-300">
        NexusLive maintains records and compliance procedures required by 18 U.S.C. 2257 and
        28 C.F.R. Part 75 for sexually explicit content published on this platform. All
        performers featured in content on NexusLive were at least 18 years old at the time the
        content was created.
      </p>
      <section className="space-y-3">
        <h2 className="text-lg font-bold tracking-tight text-white">Recordkeeping</h2>
        <p className="text-sm leading-relaxed text-neutral-300">
          Where NexusLive is the producer of content, the records required by law are kept by
          the platform&apos;s designated custodian of records and are available to the
          Attorney General and other authorized authorities. Third-party live rooms are
          operated by independent providers who are responsible for maintaining their own
          age-verification and recordkeeping records.
        </p>
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-bold tracking-tight text-white">Concerns</h2>
        <p className="text-sm leading-relaxed text-neutral-300">
          To raise a compliance or content concern, use the{" "}
          <Link
            href="/support/contact#report-abuse"
            className="text-red-300 underline underline-offset-2 hover:text-white"
          >
            Report Abuse / Content Removal
          </Link>{" "}
          process or review our{" "}
          <Link
            href="/legal/dmca"
            className="text-red-300 underline underline-offset-2 hover:text-white"
          >
            DMCA Policy
          </Link>
          .
        </p>
      </section>
    </div>
  );
}

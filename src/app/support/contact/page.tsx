import Link from "next/link";
import { Mail, ShieldAlert } from "lucide-react";

const SUPPORT_EMAIL = "support@nexuslive.app";
const ABUSE_EMAIL = "abuse@nexuslive.app";

export const metadata = {
  title: "Contact Support & Report Abuse — NexusLive",
  description:
    "Contact NexusLive support or submit a report abuse / content removal request.",
};

export default function ContactSupportPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-10 px-6 py-16 text-white">
      <header className="space-y-3">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-red-400">Support</p>
        <h1 className="text-3xl font-black uppercase italic tracking-tighter">Contact Support</h1>
        <p className="text-sm leading-relaxed text-neutral-300">
          Reach out to NexusLive support for account, moderation, billing, or technical issues.
          For urgent safety or content removal requests, use the report abuse section below.
        </p>
      </header>

      <section className="grid gap-4 sm:grid-cols-2">
        <a
          href={`mailto:${SUPPORT_EMAIL}`}
          className="rounded-2xl border border-white/10 bg-neutral-900/50 p-5 transition-colors hover:border-red-500/40"
        >
          <Mail className="h-5 w-5 text-red-400" aria-hidden="true" />
          <h2 className="mt-3 text-sm font-bold uppercase tracking-wider text-white">
            General support
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-neutral-400">
            Accounts, billing, technical issues, and creator questions.
          </p>
          <p className="mt-3 text-sm font-semibold text-red-300">{SUPPORT_EMAIL}</p>
        </a>

        <div className="rounded-2xl border border-white/10 bg-neutral-900/50 p-5">
          <ShieldAlert className="h-5 w-5 text-red-400" aria-hidden="true" />
          <h2 className="mt-3 text-sm font-bold uppercase tracking-wider text-white">
            Safety & policy
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-neutral-400">
            Review our{" "}
            <Link href="/legal/2257" className="text-red-300 underline underline-offset-2 hover:text-white">
              2257 statement
            </Link>{" "}
            and{" "}
            <Link href="/legal/dmca" className="text-red-300 underline underline-offset-2 hover:text-white">
              DMCA policy
            </Link>
            {" "}for compliance information.
          </p>
        </div>
      </section>

      <section
        id="report-abuse"
        aria-labelledby="report-abuse-heading"
        className="scroll-mt-24 rounded-2xl border border-red-500/25 bg-red-500/[0.04] p-6 sm:p-8"
      >
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-red-400" aria-hidden="true" />
          <h2
            id="report-abuse-heading"
            className="text-xl font-black uppercase italic tracking-tighter text-white"
          >
            Report Abuse / Content Removal
          </h2>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-neutral-300">
          If you are reporting content that appears non-consensual, underage, unlawful,
          infringing, or otherwise harmful, send us a report with the room URL or username and
          a short description of the issue. We prioritize safety reports and may remove or
          disable access while we review.
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <a
            href={`mailto:${ABUSE_EMAIL}?subject=Report%20Abuse%20%2F%20Content%20Removal`}
            className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white transition-colors hover:bg-red-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-950"
          >
            <Mail className="h-4 w-4" aria-hidden="true" />
            Email an abuse report
          </a>
          <a
            href={`mailto:${ABUSE_EMAIL}?subject=DMCA%20Notice`}
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.03] px-4 py-2.5 text-xs font-semibold text-neutral-200 transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
          >
            Submit a DMCA notice
          </a>
        </div>
        <ul className="mt-5 space-y-1.5 text-xs leading-relaxed text-neutral-400">
          <li>• Include the exact room link or username so we can locate the content.</li>
          <li>• For DMCA notices, include the details listed in the DMCA Policy.</li>
          <li>• For 2257 compliance questions, reference the 18 U.S.C. 2257 Statement.</li>
        </ul>
        <p className="mt-4 text-xs text-neutral-500">
          Email {ABUSE_EMAIL} — monitored for abuse, safety, and content removal requests.
        </p>
      </section>

      <nav aria-label="Support resources" className="flex flex-wrap gap-3 text-xs font-semibold">
        <Link
          href="/legal/dmca"
          className="rounded-full border border-white/10 bg-neutral-900/60 px-4 py-2 text-neutral-300 transition-colors hover:border-red-500/40 hover:text-white"
        >
          DMCA Policy
        </Link>
        <Link
          href="/legal/2257"
          className="rounded-full border border-white/10 bg-neutral-900/60 px-4 py-2 text-neutral-300 transition-colors hover:border-red-500/40 hover:text-white"
        >
          18 U.S.C. 2257 Statement
        </Link>
        <Link
          href="/support/faq"
          className="rounded-full border border-white/10 bg-neutral-900/60 px-4 py-2 text-neutral-300 transition-colors hover:border-red-500/40 hover:text-white"
        >
          Technical FAQ
        </Link>
        <Link
          href="/support/billing"
          className="rounded-full border border-white/10 bg-neutral-900/60 px-4 py-2 text-neutral-300 transition-colors hover:border-red-500/40 hover:text-white"
        >
          Billing Support
        </Link>
      </nav>
    </div>
  );
}

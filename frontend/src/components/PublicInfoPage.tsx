import React from "react";
import Link from "next/link";
import { ArrowRight, ShieldCheck } from "lucide-react";

export function PublicInfoPage({
  badge,
  title,
  subtitle,
  sections,
  ctaHref = "/chat",
  ctaLabel = "Start Chatting Safely",
}: {
  badge: string;
  title: string;
  subtitle: string;
  sections: Array<{ heading: string; body: string }>;
  ctaHref?: string;
  ctaLabel?: string;
}) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8 space-y-10">
      <div className="space-y-4">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/10 border border-sky-500/30 px-3.5 py-1 text-xs font-bold text-sky-400">
          <ShieldCheck className="h-3.5 w-3.5" />
          {badge}
        </span>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">{title}</h1>
        <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed">{subtitle}</p>
      </div>

      <div className="space-y-5">
        {sections.map((s) => (
          <section key={s.heading} className="glass-panel rounded-3xl p-6 space-y-2">
            <h2 className="text-lg font-bold">{s.heading}</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{s.body}</p>
          </section>
        ))}
      </div>

      <div className="flex flex-wrap gap-3">
        <Link
          href={ctaHref}
          className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-sky-500 to-purple-600 px-6 py-3.5 text-sm font-bold text-white shadow-lg"
        >
          <span>{ctaLabel}</span>
          <ArrowRight className="h-4 w-4" />
        </Link>
        <Link
          href="/"
          className="inline-flex items-center rounded-2xl border border-slate-300 dark:border-slate-700 px-5 py-3.5 text-sm font-semibold"
        >
          Back to Home
        </Link>
      </div>
    </div>
  );
}

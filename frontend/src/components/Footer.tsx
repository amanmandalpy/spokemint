import React from "react";
import Link from "next/link";
import { SpokemintLogo } from "@/components/Logo";

export function Footer() {
  return (
    <footer className="border-t border-slate-200 dark:border-slate-800/80 bg-white/70 dark:bg-[#050814] py-14">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-4">
          <div className="space-y-4">
            <SpokemintLogo />
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Spokemint is a privacy-first random text, voice, and video platform built for respectful
              18+ global conversations. Ephemeral messaging by default, zero call recording.
            </p>
            <p className="text-xs text-slate-500">
              Contact: <a href="mailto:hello@spokemint.chat" className="text-sky-400 hover:underline">hello@spokemint.chat</a>
            </p>
          </div>

          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-white mb-4">
              Chat Modes
            </h3>
            <ul className="space-y-2.5 text-sm text-slate-600 dark:text-slate-400">
              <li><Link href="/text-chat" className="hover:text-sky-400">Text Chat</Link></li>
              <li><Link href="/voice-chat" className="hover:text-sky-400">Voice Chat</Link></li>
              <li><Link href="/video-chat" className="hover:text-sky-400">Video Chat</Link></li>
              <li><Link href="/rooms" className="hover:text-sky-400">Topic Rooms</Link></li>
              <li><Link href="/explore" className="hover:text-sky-400">Smart Discovery</Link></li>
              <li><Link href="/friends" className="hover:text-sky-400">Friends & Reconnect</Link></li>
              <li><Link href="/how-it-works" className="hover:text-sky-400">How It Works</Link></li>
              <li><Link href="/premium" className="hover:text-sky-400">Premium Filters</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-white mb-4">
              Safety & Company
            </h3>
            <ul className="space-y-2.5 text-sm text-slate-600 dark:text-slate-400">
              <li><Link href="/about" className="hover:text-sky-400">About Us</Link></li>
              <li><Link href="/safety-guide" className="hover:text-sky-400">Safety Guide</Link></li>
              <li><Link href="/community-guidelines" className="hover:text-sky-400">Community Guidelines</Link></li>
              <li><Link href="/status" className="hover:text-sky-400">System Status</Link></li>
              <li><Link href="/faq" className="hover:text-sky-400">FAQ</Link></li>
              <li><Link href="/contact" className="hover:text-sky-400">Contact & Support</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-slate-900 dark:text-white mb-4">
              Legal & Privacy (DPDP)
            </h3>
            <ul className="space-y-2.5 text-sm text-slate-600 dark:text-slate-400">
              <li><Link href="/privacy-policy" className="hover:text-sky-400">Privacy Policy</Link></li>
              <li><Link href="/terms" className="hover:text-sky-400">Terms & Conditions</Link></li>
              <li><Link href="/account-deletion" className="hover:text-sky-400">Account Deletion</Link></li>
              <li><Link href="/account" className="hover:text-sky-400">My Sessions & Blocks</Link></li>
            </ul>
          </div>
        </div>

        <div className="mt-12 flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-slate-200 dark:border-slate-800/80 pt-8 text-xs text-slate-500">
          <p>© {new Date().getFullYear()} Spokemint Platform. Strictly 18+ adults only.</p>
          <p>Original platform architecture · Not affiliated with third-party chat brands.</p>
        </div>
      </div>
    </footer>
  );
}

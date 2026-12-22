"use client";

import React, { useState } from "react";
import { ShieldAlert } from "lucide-react";
import { apiFetch, ActorSnapshot } from "@/services/api";
import { useSpokemint } from "@/components/SpokemintProvider";

interface AgeGateModalProps {
  open: boolean;
  onApproved: (actor: ActorSnapshot) => void;
  onLeave: () => void;
}

export function AgeGateModal({ open, onApproved, onLeave }: AgeGateModalProps) {
  const { t } = useSpokemint();
  const [birthYear, setBirthYear] = useState("");
  const [scrolledEnd, setScrolledEnd] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [acceptedPrivacy, setAcceptedPrivacy] = useState(false);
  const [dpdpConsent, setDpdpConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!open) return null;

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    if (el.scrollHeight - el.scrollTop <= el.clientHeight + 24) {
      setScrolledEnd(true);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const yr = Number(birthYear);
    if (!yr || yr < 1900 || yr > new Date().getFullYear()) {
      setError("Please enter a valid 4-digit birth year.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ age_eligible: boolean; actor: ActorSnapshot }>(
        "/auth/age-consent/",
        {
          method: "POST",
          body: JSON.stringify({
            birth_year: yr,
            accepted_terms: acceptedTerms,
            accepted_privacy: acceptedPrivacy,
            dpdp_consent: dpdpConsent,
          }),
        }
      );
      onApproved(res.actor);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Eligibility verification failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-4">
      <div className="w-full max-w-lg rounded-3xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0d142a] p-6 shadow-2xl">
        <div className="flex items-center gap-3 mb-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-500">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div>
            <span className="inline-block rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] font-bold text-rose-500 uppercase tracking-wide">
              18+ Required
            </span>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">{t.chat.ageGateTitle}</h2>
          </div>
        </div>

        <div
          onScroll={handleScroll}
          className="h-44 overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 p-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300 space-y-2.5"
        >
          <p><strong>1. Strictly 18+ Adults Only:</strong> Minors are prohibited. Suspected underage users are immediately disconnected and escalated to human moderators.</p>
          <p><strong>2. Protect Personal Information:</strong> Never share phone numbers, home addresses, financial credentials, or off-platform links.</p>
          <p><strong>3. Ephemeral & Zero Recording:</strong> Private chats are ephemeral by default and video/voice streams are never recorded by Spokemint.</p>
          <p><strong>4. Zero Harassment, Nudity or Scams:</strong> Explicit content, hate speech, threats, nudity, or automated spam result in suspension.</p>
          <p><strong>5. DPDP Privacy Notice:</strong> Temporary hashed session metadata and safety reports are processed solely for matchmaking and abuse defense under configurable retention windows.</p>
          <p className="text-sky-400 font-semibold">End of safety agreement — you may now confirm below.</p>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Birth Year (YYYY — used for 18+ age eligibility check)
            </label>
            <input
              type="number"
              min={1920}
              max={new Date().getFullYear()}
              placeholder="e.g. 1998"
              value={birthYear}
              onChange={(e) => setBirthYear(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm focus:border-sky-500 focus:outline-none"
              required
            />
          </div>

          <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              className="mt-0.5 rounded accent-sky-500"
            />
            <span>I confirm I am 18+ and accept the Terms & Community Guidelines.</span>
          </label>

          <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={acceptedPrivacy && dpdpConsent}
              onChange={(e) => {
                setAcceptedPrivacy(e.target.checked);
                setDpdpConsent(e.target.checked);
              }}
              className="mt-0.5 rounded accent-sky-500"
            />
            <span>I acknowledge the Privacy Policy and DPDP data minimization notice.</span>
          </label>

          {error && <p className="text-xs font-medium text-rose-500">{error}</p>}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onLeave}
              className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {t.chat.leaveButton}
            </button>
            <button
              type="submit"
              disabled={!scrolledEnd || !acceptedTerms || !acceptedPrivacy || submitting}
              className="rounded-xl bg-gradient-to-r from-sky-500 to-purple-600 px-5 py-2.5 text-xs font-semibold text-white disabled:opacity-40 shadow-lg shadow-sky-500/20"
            >
              {submitting ? "Verifying..." : t.chat.ageGateButton}
            </button>
          </div>
          {!scrolledEnd && (
            <p className="text-[11px] text-amber-500 text-right">
              Scroll to the bottom of the safety agreement to enable confirmation.
            </p>
          )}
        </form>
      </div>
    </div>
  );
}

"use client";

import React, { useState } from "react";
import { Mail, Send } from "lucide-react";
import { PublicInfoPage } from "@/components/PublicInfoPage";
import { apiFetch } from "@/services/api";

export default function ContactPage() {
  const [email, setEmail] = useState("");
  const [category, setCategory] = useState("general");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [err, setErr] = useState("");

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg("");
    setErr("");
    try {
      const res = await apiFetch<{ ticket_id: string }>("/core/contact/", {
        method: "POST",
        skipAuth: true,
        body: JSON.stringify({ email, category, subject, message }),
      });
      setStatusMsg(`Ticket received (${res.ticket_id.slice(0, 8)}). Our team will reply shortly.`);
      setSubject("");
      setMessage("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Unable to send inquiry.");
    }
  };

  return (
    <div>
      <PublicInfoPage
        badge="Contact Us"
        title="Contact Spokemint Support & Safety"
        subtitle="Reach the appropriate team directly for safety escalations, privacy requests, or billing inquiries."
        ctaHref="/account"
        ctaLabel="Open Account Center"
        sections={[
          {
            heading: "Trust, Safety & Abuse Escalation",
            body: "Use the in-chat Report button for immediate action, or email safety@spokemint.chat with your session timestamp.",
          },
          {
            heading: "Subscription, Billing & Refunds",
            body: "Email support@spokemint.chat with your Razorpay Order ID or manage refund requests directly inside your Account Center.",
          },
          {
            heading: "Data Protection & Privacy Requests",
            body: "Contact privacy@spokemint.chat for DPDP consent inquiries or deletion verification.",
          },
        ]}
      />

      <div className="mx-auto max-w-4xl px-4 pb-16 sm:px-6 lg:px-8">
        <form onSubmit={submitForm} className="glass-panel rounded-3xl p-6 space-y-4">
          <h2 className="text-lg font-bold flex items-center gap-2">
            <Mail className="h-5 w-5 text-sky-400" />
            <span>Send Direct Support Request</span>
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <input
              type="email"
              required
              placeholder="Your email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm"
            >
              <option value="general">General Question</option>
              <option value="safety">Safety / Abuse Escalation</option>
              <option value="billing">Subscription / Billing</option>
              <option value="privacy">Privacy / DPDP Request</option>
            </select>
          </div>
          <input
            type="text"
            required
            placeholder="Subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm"
          />
          <textarea
            required
            rows={4}
            placeholder="Describe your question or report..."
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm"
          />
          {err && <p role="alert" className="text-xs text-rose-400">{err}</p>}
          {statusMsg && <p className="text-xs text-emerald-400">{statusMsg}</p>}
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-sky-500 to-purple-600 px-6 py-3 text-sm font-bold text-white"
          >
            <Send className="h-4 w-4" />
            <span>Submit Inquiry</span>
          </button>
        </form>
      </div>
    </div>
  );
}

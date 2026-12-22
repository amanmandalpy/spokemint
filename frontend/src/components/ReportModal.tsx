"use client";

import React, { useState } from "react";
import { Flag, X } from "lucide-react";
import { apiFetch } from "@/services/api";

const REPORT_CATEGORIES = [
  { id: "nudity", label: "Nudity or explicit content" },
  { id: "harassment", label: "Harassment or abuse" },
  { id: "hate_speech", label: "Hate speech" },
  { id: "threats", label: "Threats or violence" },
  { id: "suspected_minor", label: "Suspected minor (<18) — Urgent" },
  { id: "spam", label: "Spam or bot" },
  { id: "scams", label: "Scams or phishing" },
  { id: "inappropriate", label: "Inappropriate behaviour" },
  { id: "other", label: "Other" },
];

export function ReportModal({
  open,
  sessionId,
  onClose,
  onSubmitted,
}: {
  open: boolean;
  sessionId: string | null;
  onClose: () => void;
  onSubmitted: () => void;
}) {
  const [category, setCategory] = useState("harassment");
  const [explanation, setExplanation] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!open) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      await apiFetch("/moderation/report/", {
        method: "POST",
        body: JSON.stringify({
          session_id: sessionId,
          category,
          explanation,
        }),
      });
      setExplanation("");
      onSubmitted();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit report.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0d142a] p-6 shadow-2xl">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2 text-rose-500 font-bold">
            <Flag className="h-5 w-5" />
            <span>Report & Block Participant</span>
          </div>
          <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-slate-800/30">
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
          Reporting immediately ends this chat, blocks future matches with this user, and alerts human moderators without retaining video/audio recordings.
        </p>

        <form onSubmit={submit} className="space-y-3">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm"
          >
            {REPORT_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>

          <textarea
            rows={3}
            placeholder="Optional context for moderators..."
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
          />

          {error && <p className="text-xs text-rose-500">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-rose-600 hover:bg-rose-500 px-4 py-2 text-xs font-semibold text-white"
            >
              {submitting ? "Submitting..." : "Submit Report & Block"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

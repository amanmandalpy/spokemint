"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Check, KeyRound, Sparkles } from "lucide-react";
import { apiFetch } from "@/services/api";
import { useSpokemint } from "@/components/SpokemintProvider";

interface PlanItem {
  code: string;
  name: string;
  amount_paise: number;
  display_price_inr: string;
  display_price_usd: string;
  badge: string | null;
  features: string[];
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") return resolve(false);
    if (window.Razorpay) return resolve(true);
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function PremiumPageInner() {
  const searchParams = useSearchParams();
  const { actor, refreshActor } = useSpokemint();
  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [disclaimers, setDisclaimers] = useState<string[]>([]);
  const [selectedPlan, setSelectedPlan] = useState<string>("monthly");
  const [confirmedCharge, setConfirmedCharge] = useState(false);
  const [restoreCode, setRestoreCode] = useState("");
  const [issuedRestoreCode, setIssuedRestoreCode] = useState("");
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    const qPlan = searchParams.get("plan");
    if (qPlan && ["weekly", "monthly", "yearly"].includes(qPlan)) {
      setSelectedPlan(qPlan);
    }
  }, [searchParams]);

  useEffect(() => {
    apiFetch<{ plans: PlanItem[]; disclaimers: string[] }>("/subscriptions/plans/", { skipAuth: true })
      .then((res) => {
        setPlans(res.plans || []);
        setDisclaimers(res.disclaimers || []);
      })
      .catch(() => {});
  }, []);

  const initiateCheckout = async () => {
    setFeedback("");
    setError("");
    setIssuedRestoreCode("");
    if (!confirmedCharge) {
      setError("Please check the explicit confirmation box before initiating Razorpay checkout.");
      return;
    }
    setProcessing(true);
    try {
      const order = await apiFetch<{
        order_id: string;
        amount_paise: number;
        currency: string;
        key_id: string;
        plan: PlanItem;
      }>("/payments/razorpay/order/", {
        method: "POST",
        body: JSON.stringify({ plan_code: selectedPlan, confirmed: true }),
      });

      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        setFeedback(`Order ${order.order_id} created, but Razorpay Checkout JS could not be loaded.`);
        return;
      }

      const rz = new window.Razorpay({
        key: order.key_id,
        amount: order.amount_paise,
        currency: order.currency,
        name: "Spokemint",
        description: `${order.plan?.name || selectedPlan} Subscription`,
        order_id: order.order_id,
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            const verified = await apiFetch<{ verified: boolean; restore_code?: string }>(
              "/payments/razorpay/verify/",
              {
                method: "POST",
                body: JSON.stringify(response),
              }
            );
            await refreshActor();
            if (verified.restore_code) {
              setIssuedRestoreCode(verified.restore_code);
            }
            setFeedback("Payment verified server-side. Spokemint Premium is now active!");
          } catch (e) {
            setError(e instanceof Error ? e.message : "Payment verification failed.");
          }
        },
        theme: { color: "#38BDF8" },
      });
      rz.open();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payment setup error.");
    } finally {
      setProcessing(false);
    }
  };

  const restorePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setFeedback("");
    try {
      const res = await apiFetch<{ plan_code: string }>("/payments/restore/", {
        method: "POST",
        body: JSON.stringify({ restore_code: restoreCode }),
      });
      await refreshActor();
      setFeedback(`Restored ${res.plan_code} Premium pass cleanly.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to restore pass.");
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 space-y-10">
      <div className="text-center max-w-2xl mx-auto space-y-3">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-400">
          <Sparkles className="h-3.5 w-3.5" />
          Spokemint Premium
        </span>
        <h1 className="text-3xl sm:text-4xl font-extrabold">Country, Region & Priority Filters</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Status: {actor?.is_premium ? "Active Premium Pass" : "Free Tier"}
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
        {plans.map((p) => (
          <button
            key={p.code}
            type="button"
            onClick={() => p.amount_paise > 0 && setSelectedPlan(p.code)}
            className={`text-left glass-panel rounded-3xl p-6 transition ${
              selectedPlan === p.code ? "ring-2 ring-sky-400 shadow-xl" : ""
            }`}
          >
            <h2 className="text-lg font-bold">{p.name}</h2>
            <p className="text-3xl font-extrabold my-3">{p.display_price_inr}</p>
            <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
              {p.features.map((f) => (
                <li key={f} className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>{f}</span>
                </li>
              ))}
            </ul>
          </button>
        ))}
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <div className="glass-panel rounded-3xl p-6 space-y-4">
          <h3 className="text-lg font-bold">Razorpay Checkout ({selectedPlan.toUpperCase()})</h3>
          <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={confirmedCharge}
              onChange={(e) => setConfirmedCharge(e.target.checked)}
              className="mt-0.5 accent-sky-500"
            />
            <span>
              I explicitly confirm purchasing the selected plan via Razorpay and understand demographic filters never guarantee matches.
            </span>
          </label>
          <button
            type="button"
            disabled={processing}
            onClick={initiateCheckout}
            className="w-full rounded-2xl bg-gradient-to-r from-sky-500 to-purple-600 py-3 text-sm font-bold text-white disabled:opacity-50"
          >
            {processing ? "Preparing Razorpay..." : "Proceed to Razorpay Payment"}
          </button>
          {error && <p role="alert" className="text-xs text-rose-400">{error}</p>}
          {feedback && <p className="text-xs text-emerald-400">{feedback}</p>}
          {issuedRestoreCode && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs">
              Save your cross-device restore code: <strong className="font-mono">{issuedRestoreCode}</strong>
            </div>
          )}
        </div>

        <form onSubmit={restorePurchase} className="glass-panel rounded-3xl p-6 space-y-4">
          <h3 className="text-lg font-bold flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-sky-400" />
            <span>Restore Purchase</span>
          </h3>
          <input
            type="text"
            placeholder="Enter restore key (e.g. SPM-ABC123-XYZ789)"
            value={restoreCode}
            onChange={(e) => setRestoreCode(e.target.value)}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm"
          />
          <button
            type="submit"
            className="w-full rounded-2xl border border-slate-300 dark:border-slate-700 py-3 text-sm font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Restore Active Pass
          </button>
        </form>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 text-xs text-slate-500 space-y-1">
        {disclaimers.map((d) => (
          <p key={d}>• {d}</p>
        ))}
      </div>
    </div>
  );
}

export default function PremiumPage() {
  return (
    <Suspense fallback={<div className="p-12 text-center text-sm">Loading plans...</div>}>
      <PremiumPageInner />
    </Suspense>
  );
}

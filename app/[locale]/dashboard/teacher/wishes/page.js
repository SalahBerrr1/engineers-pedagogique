"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";

export default function TeacherWishesPage() {
  const [modules, setModules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [wish1, setWish1] = useState("");
  const [wish2, setWish2] = useState("");
  const [wish3, setWish3] = useState("");
  const [isSubmittingWishes, setIsSubmittingWishes] = useState(false);
  const [isClearingWishes, setIsClearingWishes] = useState(false);
  const [hasSubmittedWishes, setHasSubmittedWishes] = useState(false);

  useEffect(() => {
    let active = true;
    const email = localStorage.getItem("pui_email") || "teacher@pui.edu";

    Promise.all([
      fetch("/api/modules").then((r) => r.json()),
      fetch("/api/wishes", {
        headers: { "x-user-role": "TEACHER", "x-user-email": email },
      }).then((r) => r.json()),
    ])
      .then(([moduleData, wishData]) => {
        if (!active) return;
        if (Array.isArray(moduleData)) {
          setModules(moduleData);
        }
        if (Array.isArray(wishData?.wishes) && wishData.wishes.length > 0) {
          const byRank = new Map(
            wishData.wishes.map((w) => [w.rank, String(w.moduleId)])
          );
          setWish1(byRank.get(1) || "");
          setWish2(byRank.get(2) || "");
          setWish3(byRank.get(3) || "");
          setHasSubmittedWishes(true);
        }
      })
      .catch(() => {
        if (active) toast.error("Unable to load module wishes.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleSubmitWishes = async (e) => {
    e.preventDefault();
    if (!wish1 || !wish2 || !wish3) {
      toast.error("Please select a module for all 3 choices.");
      return;
    }
    if (new Set([wish1, wish2, wish3]).size !== 3) {
      toast.error("Please select 3 distinct modules.");
      return;
    }

    setIsSubmittingWishes(true);
    try {
      const email = localStorage.getItem("pui_email") || "teacher@pui.edu";
      const res = await fetch("/api/wishes", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-user-role": "TEACHER",
          "x-user-email": email,
        },
        body: JSON.stringify({
          moduleIds: [Number(wish1), Number(wish2), Number(wish3)],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to submit wishes.");
      }
      setHasSubmittedWishes(true);
      toast.success("Wishes submitted successfully.");
    } catch (err) {
      toast.error(err.message || "Unable to submit wishes.");
    } finally {
      setIsSubmittingWishes(false);
    }
  };

  const handleClearWishes = async () => {
    if (
      !window.confirm(
        "Are you sure you want to clear your wishes? This will reset your choices."
      )
    ) {
      return;
    }

    setIsClearingWishes(true);
    try {
      const email = localStorage.getItem("pui_email") || "teacher@pui.edu";
      const res = await fetch("/api/wishes", {
        method: "DELETE",
        headers: {
          "x-user-role": "TEACHER",
          "x-user-email": email,
        },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to clear wishes.");
      }

      setWish1("");
      setWish2("");
      setWish3("");
      setHasSubmittedWishes(false);
      toast.success("Wishes cleared successfully.");
    } catch (err) {
      toast.error(err.message || "Unable to clear wishes.");
    } finally {
      setIsClearingWishes(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            My Wishes (Fiches de vœux)
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Submit your top 3 preferred modules for the semester so the Department Head (N1) can plan teaching assignments.
          </p>
        </div>
        <span
          className={`inline-flex w-fit items-center rounded-full border px-3 py-1 text-xs font-semibold ${
            hasSubmittedWishes
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border-amber-200 bg-amber-50 text-amber-700"
          }`}
        >
          {hasSubmittedWishes ? "Submitted" : "Not Yet Submitted"}
        </span>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        {loading ? (
          <div className="flex items-center justify-center gap-3 py-10 text-sm text-slate-500">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
            Loading module choices...
          </div>
        ) : (
          <form onSubmit={handleSubmitWishes} className="grid grid-cols-1 gap-5 sm:grid-cols-3">
            {[
              { label: "Choice 1 (1st Preference)", value: wish1, setter: setWish1 },
              { label: "Choice 2 (2nd Preference)", value: wish2, setter: setWish2 },
              { label: "Choice 3 (3rd Preference)", value: wish3, setter: setWish3 },
            ].map((choice, idx) => (
              <div key={idx}>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  {choice.label}
                </label>
                <select
                  required
                  value={choice.value}
                  onChange={(e) => choice.setter(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                >
                  <option value="">Select a module...</option>
                  {modules.map((m) => (
                    <option key={m.id} value={String(m.id)}>
                      {m.name} (Y{m.year} · {m.specialty})
                    </option>
                  ))}
                </select>
              </div>
            ))}

            <div className="flex flex-wrap justify-end gap-3 pt-2 sm:col-span-3">
              <button
                type="button"
                onClick={handleClearWishes}
                disabled={isClearingWishes || isSubmittingWishes}
                className="cursor-pointer rounded-xl border border-red-300 bg-white px-5 py-2.5 text-sm font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-60"
              >
                {isClearingWishes ? "Clearing..." : "Clear Wishes"}
              </button>
              <button
                type="submit"
                disabled={isSubmittingWishes || isClearingWishes}
                className="cursor-pointer rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
              >
                {isSubmittingWishes ? "Submitting..." : "Submit Wishes"}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}

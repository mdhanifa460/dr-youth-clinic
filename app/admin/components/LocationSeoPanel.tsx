"use client";

import { useState } from "react";
import { ChevronDown, Pencil, Inbox } from "lucide-react";
import { locations } from "@/app/data/locations";

// Branch-only text (local intro + FAQs). Title, description and URL are the
// service's own fields above: a second per-city copy of them used to live
// here and silently overrode the main fields, which is how a renamed
// treatment kept its old title and URL on the live site.
interface LocalText {
  location: string;
  isCustomized: boolean;
  localIntro?: string;
  localFaq?: { question: string; answer: string }[];
}

const cityLabel = (city: string) => locations[city]?.name ?? city;

export default function LocationSeoPanel({
  cities,
  locationSeo,
  needsLocalIntro = false,
  onChange,
}: {
  cities: string[];
  locationSeo: LocalText[];
  // Page was copied from another branch: not in Google until the intro is written.
  needsLocalIntro?: boolean;
  onChange: (next: LocalText[]) => void;
}) {
  const single = cities.length === 1;
  const [openCity, setOpenCity] = useState<string | null>(null);

  const textFor = (city: string) => locationSeo.find((l) => l.location === city);

  const setText = (city: string, patch: Partial<LocalText>) => {
    const next = textFor(city)
      ? locationSeo.map((l) => (l.location === city ? { ...l, ...patch, isCustomized: true } : l))
      : [...locationSeo, { location: city, isCustomized: true, ...patch }];
    onChange(next);
  };

  if (cities.length === 0) return null;

  return (
    <div className="rounded-xl border border-gray-100 overflow-hidden">
      <div className="px-5 py-4 bg-[#fafbff] border-b border-gray-100">
        <p className="font-bold text-gray-700 text-sm">{single ? "Local text for this branch" : "Local text for each branch"}</p>
        <p className="text-xs text-gray-400 mt-0.5">
          {single && needsLocalIntro
            ? "This page was copied from another branch. Google will not index it until the local intro below is written (min 120 characters)."
            : "Text that is true only for this branch helps Google treat the page as its own, not a duplicate. The title, description and URL above are used at every branch."}
        </p>
      </div>

      <div className="divide-y divide-gray-50">
        {cities.map((city) => {
          const text = textFor(city);
          const isOpen = single || openCity === city;
          const intro = text?.localIntro ?? "";
          const faq = text?.localFaq ?? [];

          return (
            <div key={city}>
              {!single && (
                <button
                  type="button"
                  onClick={() => setOpenCity(isOpen ? null : city)}
                  className="w-full flex items-center gap-3 px-5 py-3.5 text-left hover:bg-gray-50/60 transition"
                >
                  <span className="font-semibold text-[#0B2560] text-sm w-24 shrink-0">{cityLabel(city)}</span>
                  <span className="flex-1 min-w-0 text-xs text-gray-400 truncate">{intro || "No local intro yet"}</span>
                  {intro.trim() ? (
                    <span className="flex items-center gap-1 text-[10px] font-bold text-[#0B2560] bg-[#0B2560]/10 px-2 py-1 rounded-full shrink-0">
                      <Pencil size={9} /> Written
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-[10px] font-bold text-gray-400 bg-gray-100 px-2 py-1 rounded-full shrink-0">
                      <Inbox size={9} /> Empty
                    </span>
                  )}
                  <ChevronDown size={14} className={`text-gray-400 shrink-0 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                </button>
              )}

              {isOpen && (
                <div className="px-5 pb-5 pt-1 space-y-4 bg-gray-50/40">
                  <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3.5 space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">
                        Local intro for {cityLabel(city)}{" "}
                        <span className="text-gray-400 font-normal">{intro.length}/1500 (min 120 to count)</span>
                      </label>
                      <p className="text-[11px] text-gray-500 mb-1.5">
                        Write 2–4 sentences that are genuinely specific to this branch (who treats it here, local patient concerns, how to reach the clinic). The city page is only indexed by Google once this is filled in — otherwise it is treated as a copy of the main city page.
                      </p>
                      <textarea
                        value={intro}
                        onChange={(e) => setText(city, { localIntro: e.target.value })}
                        maxLength={1500}
                        rows={4}
                        className="w-full px-3.5 py-2.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-gray-700 mb-1.5">Local FAQs (optional)</p>
                      {faq.map((f, i) => (
                        <div key={i} className="space-y-1.5 mb-2.5">
                          <input
                            type="text"
                            value={f.question}
                            maxLength={200}
                            placeholder="Question"
                            onChange={(e) => setText(city, { localFaq: faq.map((x, j) => (j === i ? { ...x, question: e.target.value } : x)) })}
                            className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm"
                          />
                          <textarea
                            value={f.answer}
                            maxLength={1000}
                            rows={2}
                            placeholder="Answer"
                            onChange={(e) => setText(city, { localFaq: faq.map((x, j) => (j === i ? { ...x, answer: e.target.value } : x)) })}
                            className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm resize-none"
                          />
                          <button
                            type="button"
                            onClick={() => setText(city, { localFaq: faq.filter((_, j) => j !== i) })}
                            className="text-[11px] font-bold text-gray-400 hover:text-red-500"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => setText(city, { localFaq: [...faq, { question: "", answer: "" }] })}
                        className="text-xs font-bold text-[#0B2560]"
                      >
                        + Add FAQ
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

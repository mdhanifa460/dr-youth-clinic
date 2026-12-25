import Link from "next/link";
import { locations } from "@/app/data/locations";
import { resolveBranchHours } from "@/app/lib/bookingSlots";
import { BreadcrumbSchema, FAQSchema } from "@/app/components/SchemaMarkup";
import {
  HAIR_FALL_CAUSES,
  HAIR_FALL_CHECK_ASKS,
  HAIR_FALL_CHECK_GIVES,
  HAIR_FALL_CITIES,
  HAIR_FALL_SEE_A_DOCTOR,
  hairFallCheckPath,
  hairFallFaqs,
  hairFallQuizHref,
} from "@/app/lib/hairFallCheck";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "";

// Shared body of /hair-fall-check (city = undefined) and
// /[city]/hair-fall-check. Server-rendered so search engines and ad
// landing-page checks see the full text; the only interactive part is the
// link into the Hair assessment (see app/lib/hairFallCheck.ts).
export default function HairFallCheckPage({
  city,
  address,
  hours,
  checkFree,
}: {
  city?: string;
  address?: string;
  hours?: { day: string; hours: string }[];
  checkFree: boolean;
}) {
  const loc = city ? locations[city] : undefined;
  const cityName = loc?.name;
  const href = hairFallQuizHref(city);
  const faqs = hairFallFaqs(cityName, checkFree);
  const inCity = cityName ? ` in ${cityName}` : "";

  const Cta = ({ label = "Start the 1-minute hair fall check" }: { label?: string }) => (
    <Link
      href={href}
      className="inline-flex items-center gap-3 px-8 py-4 bg-primary hover:bg-primary-hover text-white font-bold text-base md:text-lg rounded-2xl shadow-lg shadow-primary/25 transition hover:-translate-y-0.5"
    >
      {label} <span className="text-champagne" aria-hidden>→</span>
    </Link>
  );

  return (
    <main className="bg-gray-50">
      <BreadcrumbSchema
        items={[
          { name: "Home", url: `${SITE_URL}/` },
          ...(city && cityName ? [{ name: cityName, url: `${SITE_URL}/${city}` }] : []),
          { name: "Hair Fall Check", url: `${SITE_URL}${hairFallCheckPath(city)}` },
        ]}
      />
      <FAQSchema faqs={faqs} />

      {/* Hero */}
      <section className="bg-white border-b border-gray-100">
        <div className="max-w-5xl mx-auto px-4 py-12 md:py-20 text-center">
          <span className="inline-flex items-center gap-1.5 bg-primary/10 text-primary text-xs font-bold uppercase tracking-widest px-4 py-1.5 rounded-full mb-6">
            <span className="w-1.5 h-1.5 rounded-full bg-champagne inline-block" />
            {checkFree ? "Free · About 1 minute · No commitment" : "About 1 minute · No commitment"}
          </span>
          <h1 className="text-3xl md:text-5xl font-extrabold text-primary leading-tight tracking-tight max-w-3xl mx-auto">
            Hair Fall Check{inCity}
          </h1>
          <p className="text-gray-600 text-base md:text-lg max-w-2xl mx-auto mt-4 mb-8 leading-relaxed">
            Worried about how much hair you’re losing? Answer a few quick questions to see how concerning your hair fall looks
            and what may be adding to it — then talk to a doctor{cityName ? ` at our ${cityName} clinic` : ""} if you’d like.
          </p>
          <Cta />
          <p className="text-xs text-gray-500 mt-4">Your answers go only to our clinic team. We never share your details.</p>
        </div>
      </section>

      <div className="max-w-5xl mx-auto px-4 py-12 md:py-16 space-y-14">
        {/* What the check asks / gives */}
        <section className="grid md:grid-cols-2 gap-8">
          <div>
            <h2 className="text-2xl font-extrabold text-primary mb-4">What the check asks</h2>
            <ul className="space-y-3">
              {HAIR_FALL_CHECK_ASKS.map((a) => (
                <li key={a.title} className="flex gap-3 bg-white rounded-2xl border border-gray-100 p-4">
                  <span className="text-2xl" aria-hidden>{a.icon}</span>
                  <span>
                    <span className="block font-bold text-primary">{a.title}</span>
                    <span className="text-sm text-gray-600">{a.text}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="text-2xl font-extrabold text-primary mb-4">What you get</h2>
            <ul className="space-y-3">
              {HAIR_FALL_CHECK_GIVES.map((g) => (
                <li key={g} className="flex gap-3 bg-white rounded-2xl border border-gray-100 p-4 text-sm text-gray-700">
                  <span className="text-emerald-600 font-bold" aria-hidden>✓</span>
                  {g}
                </li>
              ))}
            </ul>
            <p className="text-xs text-gray-500 mt-4">
              The check is not a diagnosis. Only a doctor can tell the cause of hair fall, usually after examining your scalp.
            </p>
          </div>
        </section>

        {/* Causes */}
        <section>
          <h2 className="text-2xl font-extrabold text-primary mb-2">Common reasons for hair fall</h2>
          <p className="text-gray-600 mb-6">Hair fall usually has more than one cause. These are the ones doctors check for most often.</p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {HAIR_FALL_CAUSES.map((c) => (
              <div key={c.title} className="bg-white rounded-2xl border border-gray-100 p-5">
                <h3 className="font-bold text-primary mb-1.5">{c.title}</h3>
                <p className="text-sm text-gray-600 leading-relaxed">{c.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* When to see a doctor */}
        <section className="bg-white rounded-3xl border border-gray-100 p-6 md:p-10 grid md:grid-cols-[1fr_auto] gap-6 items-center">
          <div>
            <h2 className="text-2xl font-extrabold text-primary mb-4">When to see a doctor</h2>
            <ul className="space-y-2">
              {HAIR_FALL_SEE_A_DOCTOR.map((s) => (
                <li key={s} className="flex gap-2 text-gray-700"><span className="text-bronze" aria-hidden>•</span>{s}</li>
              ))}
            </ul>
          </div>
          <Cta label="Take the check" />
        </section>

        {/* Clinic */}
        {city && loc ? (
          <section className="grid md:grid-cols-2 gap-6 items-start">
            <div className="bg-white rounded-2xl border border-gray-100 p-6 space-y-3">
              <h2 className="text-xl font-extrabold text-primary">Our {loc.name} clinic</h2>
              <p className="text-sm text-gray-600">{address || loc.address}</p>
              <ul className="text-sm text-gray-600">
                {resolveBranchHours(hours, loc.hours).map((h) => <li key={h.day}><span className="font-semibold text-gray-800">{h.day}:</span> {h.hours}</li>)}
              </ul>
              <div className="flex flex-wrap gap-3 pt-2 text-sm font-semibold">
                <Link href={`/${city}`} className="text-primary underline underline-offset-4">About the {loc.name} clinic</Link>
                <Link href={`/${city}/services/hair`} className="text-primary underline underline-offset-4">Hair treatments{inCity}</Link>
              </div>
            </div>
            <iframe
              title={`Map of DR Youth Clinic ${loc.name}`}
              src={loc.map}
              loading="lazy"
              className="w-full h-64 rounded-2xl border border-gray-100"
              referrerPolicy="no-referrer-when-downgrade"
            />
          </section>
        ) : (
          <section>
            <h2 className="text-2xl font-extrabold text-primary mb-4">Choose your nearest clinic</h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {HAIR_FALL_CITIES.map((c) => (
                <Link key={c} href={hairFallCheckPath(c)} className="bg-white rounded-2xl border border-gray-100 p-5 hover:border-primary/40 transition">
                  <span className="block font-bold text-primary">{locations[c].name}</span>
                  <span className="text-sm text-gray-600">Hair fall check in {locations[c].name} →</span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* FAQ */}
        <section>
          <h2 className="text-2xl font-extrabold text-primary mb-4">Questions people ask</h2>
          <div className="space-y-3">
            {faqs.map((f) => (
              <details key={f.question} className="bg-white rounded-2xl border border-gray-100 p-5 group">
                <summary className="font-bold text-primary cursor-pointer list-none flex justify-between gap-4">
                  {f.question}<span className="text-gray-400 group-open:rotate-45 transition" aria-hidden>+</span>
                </summary>
                <p className="text-sm text-gray-600 mt-3 leading-relaxed">{f.answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="text-center pb-8">
          <Cta />
        </section>
      </div>
    </main>
  );
}

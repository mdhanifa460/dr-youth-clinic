'use client';

import { motion } from 'framer-motion';
import { CheckCircle, Quote, CalendarCheck } from 'lucide-react';

interface DoctorData {
  photo?: string;
  name?: string;
  qualification?: string;
  experience?: string;
  bio?: string;
  location?: string;
  specialties?: string[];
  achievements?: string[];
  quote?: string;
  ctaText?: string;
}

export function isPlaceholderDoctor(name: string | undefined): boolean {
  return !name?.trim() || /^dr\.?\s*(?:name|expert)$/i.test(name.trim());
}

export default function DoctorSection({
  data,
  formAnchorId = 'lp-form',
}: {
  data: DoctorData;
  formAnchorId?: string;
}) {
  const {
    photo,
    name = '',
    qualification = '',
    experience = '',
    bio = '',
    location,
    specialties,
    achievements,
    quote,
    ctaText,
  } = data;

  // Only what was entered for this doctor: no invented figures or quotes.
  const bullets = achievements?.filter((a) => a?.trim()) ?? [];

  const shortName = name.split(' ').slice(0, 2).join(' ');

  const rightItem = {
    hidden: { opacity: 0, y: 16 },
    show: (i: number) => ({
      opacity: 1,
      y: 0,
      transition: { duration: 0.5, delay: i * 0.1, ease: 'easeOut' as const },
    }),
  };

  // The template's "Dr. Name" was never replaced with a real doctor.
  if (isPlaceholderDoctor(name)) return null;

  return (
    <section className="bg-primary py-14 md:py-20 relative overflow-hidden">
      <div
        className="absolute inset-0 opacity-10 pointer-events-none"
        style={{
          backgroundImage:
            'radial-gradient(ellipse at 15% 50%, #F5A623 0, transparent 45%), radial-gradient(ellipse at 85% 50%, #3B82C4 0, transparent 45%)',
        }}
      />

      <div className="relative max-w-6xl mx-auto px-5">
        <div className="grid md:grid-cols-[2fr_3fr] gap-10 md:gap-12 items-center">
          {/* Left: photo */}
          <motion.div
            initial={{ opacity: 0, x: -40 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, margin: '-80px' }}
            transition={{ duration: 0.6, ease: 'easeOut' }}
            className="flex flex-col items-center"
          >
            <div className="relative">
              {photo ? (
                <div className="w-56 h-64 md:w-72 md:h-80 rounded-3xl overflow-hidden border-4 border-champagne/60 shadow-2xl">
                  <img src={photo} alt={name} className="w-full h-full object-cover" />
                </div>
              ) : (
                <div className="w-56 h-64 md:w-72 md:h-80 rounded-3xl bg-gradient-to-br from-secondary to-primary flex items-center justify-center border-4 border-champagne/60 shadow-2xl">
                  <span className="text-8xl">👨‍⚕️</span>
                </div>
              )}
              {/* credential ribbon */}
              {experience && (
                <div className="absolute -bottom-4 left-1/2 -translate-x-1/2 bg-champagne text-primary text-xs font-extrabold px-5 py-2 rounded-full shadow-lg whitespace-nowrap">
                  {experience} Experience
                </div>
              )}
            </div>
            {/* signature watermark */}
            <p className="mt-9 text-white/40 text-xl font-signature italic" style={{ fontFamily: 'cursive' }}>
              {name}
            </p>
          </motion.div>

          {/* Right: content */}
          <div>
            <motion.p
              custom={0}
              variants={rightItem}
              initial="hidden"
              whileInView="show"
              viewport={{ once: true, margin: '-80px' }}
              className="text-xs font-bold uppercase tracking-[0.25em] text-champagne mb-3"
            >
              Meet Our Expert
            </motion.p>

            <motion.h2
              custom={1}
              variants={rightItem}
              initial="hidden"
              whileInView="show"
              viewport={{ once: true, margin: '-80px' }}
              className="text-3xl md:text-4xl font-extrabold text-white"
            >
              {name}
            </motion.h2>

            <motion.p
              custom={2}
              variants={rightItem}
              initial="hidden"
              whileInView="show"
              viewport={{ once: true, margin: '-80px' }}
              className="text-champagne font-semibold mt-1.5 text-sm md:text-base"
            >
              {qualification}
            </motion.p>

            {location && (
              <motion.p
                custom={2.5}
                variants={rightItem}
                initial="hidden"
                whileInView="show"
                viewport={{ once: true, margin: '-80px' }}
                className="text-white/50 text-xs md:text-sm mt-1"
              >
                📍 {location}
              </motion.p>
            )}

            {specialties && specialties.length > 0 && (
              <motion.div
                custom={2.7}
                variants={rightItem}
                initial="hidden"
                whileInView="show"
                viewport={{ once: true, margin: '-80px' }}
                className="flex flex-wrap gap-2 mt-3"
              >
                {specialties.map((sp, i) => (
                  <span key={i} className="text-[11px] font-semibold text-white/90 bg-white/10 border border-white/15 px-3 py-1 rounded-full">
                    {sp}
                  </span>
                ))}
              </motion.div>
            )}

            <motion.p
              custom={3}
              variants={rightItem}
              initial="hidden"
              whileInView="show"
              viewport={{ once: true, margin: '-80px' }}
              className="text-white/70 mt-4 text-sm md:text-base leading-relaxed"
            >
              {bio}
            </motion.p>

            <motion.ul
              custom={4}
              variants={rightItem}
              initial="hidden"
              whileInView="show"
              viewport={{ once: true, margin: '-80px' }}
              className="mt-5 space-y-2.5"
            >
              {bullets.map((b, i) => (
                <li key={i} className="flex items-center gap-2.5 text-sm text-white/90">
                  <CheckCircle size={16} className="text-bronze shrink-0" />
                  {b}
                </li>
              ))}
            </motion.ul>

            {quote?.trim() && <motion.div
              custom={5}
              variants={rightItem}
              initial="hidden"
              whileInView="show"
              viewport={{ once: true, margin: '-80px' }}
              className="mt-6 bg-champagne/15 border border-champagne/30 rounded-2xl p-5"
            >
              <Quote size={20} className="text-bronze mb-2" />
              <p className="text-white/90 italic text-sm md:text-base leading-relaxed">{quote}</p>
              <p className="text-bronze text-xs font-bold mt-2.5">— {name}</p>
            </motion.div>}

            <motion.button
              custom={6}
              variants={rightItem}
              initial="hidden"
              whileInView="show"
              viewport={{ once: true, margin: '-80px' }}
              onClick={() => document.getElementById(formAnchorId)?.scrollIntoView({ behavior: 'smooth' })}
              className="mt-6 flex items-center gap-2 bg-champagne hover:bg-[#e09516] text-primary font-extrabold px-7 py-3.5 rounded-2xl text-sm shadow-xl shadow-champagne/20 hover:-translate-y-0.5 transition-all duration-200"
            >
              <CalendarCheck size={18} />
              {ctaText || `Book Appointment with ${shortName}`}
            </motion.button>
          </div>
        </div>
      </div>
    </section>
  );
}

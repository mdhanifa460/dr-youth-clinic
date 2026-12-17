'use client';

import { doctorPath } from '@/app/lib/doctorUrl';
import { useState } from 'react';
import FocalImage from '@/app/components/media/FocalImage';
import Link from 'next/link';
import { MapPin, Award, Calendar, ChevronRight } from 'lucide-react';
import { useScrollOnChange } from '@/app/lib/useScrollOnChange';

const LOCATION_LABELS: Record<string, string> = {
  all: 'All Clinics', chennai: 'Chennai', bangalore: 'Bangalore',
  coimbatore: 'Coimbatore', kochi: 'Kochi',
};

const FILTER_TABS = [
  { value: '', label: 'All Doctors' },
  { value: 'chennai', label: 'Chennai' },
  { value: 'bangalore', label: 'Bangalore' },
  { value: 'coimbatore', label: 'Coimbatore' },
  { value: 'kochi', label: 'Kochi' },
];

function DoctorCard({ doc }: { doc: any }) {
  const expLabel = doc.experience > 0 ? `${doc.experience}+ yrs exp.` : null;
  const locationLabel = doc.locations?.includes('all')
    ? 'All Clinics'
    : (doc.locations?.map((l: string) => LOCATION_LABELS[l] || l).join(', ') || '');

  return (
    <div className="group flex flex-col bg-white rounded-3xl overflow-hidden border border-gray-100 shadow-sm hover:shadow-2xl hover:-translate-y-1.5 transition-all duration-300">

      {/* Photo */}
      <FocalImage
        image={doc.photo}
        aspectRatio="4/5"
        sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
        alt={doc.name}
        className="bg-gradient-to-br from-line to-[#c5d9ef]"
        imgClassName="group-hover:scale-105 transition-transform duration-500"
        fallbackEmoji="👨‍⚕️"
      >
        {/* Gradient overlay */}
        <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-primary/80 to-transparent" />
        {/* Location badge pinned to photo */}
        <span className="absolute bottom-3 left-3 flex items-center gap-1 text-xs font-bold text-white uppercase tracking-wider bg-white/15 backdrop-blur-sm px-2.5 py-1 rounded-full">
          <MapPin size={8} /> {locationLabel}
        </span>
      </FocalImage>

      {/* Card body — flex-col + flex-1 so the CTA row below anchors to the
          bottom via mt-auto regardless of how much optional bio/badge/
          specialization content renders above it. */}
      <div className="flex flex-col flex-1 p-5 space-y-3">
        <div>
          <h3 className="text-base font-extrabold text-primary leading-snug">{doc.name}</h3>
          <p className="text-sm text-secondary font-medium mt-0.5 line-clamp-1">{doc.qualifications?.trim() || doc.title}</p>
        </div>

        {/* Badges */}
        {expLabel && (
          <div className="flex items-center gap-1.5 text-xs text-gray-500">
            <Award size={11} className="text-bronze shrink-0" />
            {expLabel}
          </div>
        )}

        {/* Bio */}
        {doc.bio && (
          <p className="text-xs text-gray-500 leading-relaxed line-clamp-2">{doc.bio}</p>
        )}

        {/* Specializations */}
        {doc.specializations?.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {doc.specializations.slice(0, 3).map((s: string, i: number) => (
              <span key={i} className="text-xs bg-canvas border border-blue-50 text-primary px-2 py-0.5 rounded-full font-medium">
                {s}
              </span>
            ))}
          </div>
        )}

        {/* CTAs */}
        <div className="flex gap-2 mt-auto pt-1">
          <Link
            href={doctorPath(doc)}
            className="flex-1 flex items-center justify-center gap-1.5 bg-primary hover:bg-primary-hover text-white text-xs font-bold py-2.5 rounded-xl transition"
          >
            View Profile <ChevronRight size={12} />
          </Link>
          <Link
            href="/book"
            aria-label="Book a consultation"
            className="flex items-center justify-center gap-1 border-2 border-gray-100 text-primary hover:border-primary px-3 rounded-xl transition text-xs font-semibold shrink-0"
          >
            <Calendar size={12} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function DoctorsGrid({ doctors }: { doctors: any[] }) {
  const [activeFilter, setActiveFilter] = useState('');
  const gridRef = useScrollOnChange(activeFilter);

  const filtered = activeFilter
    ? doctors.filter((d) => d.locations?.includes(activeFilter) || d.locations?.includes('all'))
    : doctors;

  const availableLocations = Array.from(new Set(
    doctors.flatMap((d) => d.locations?.includes('all') ? [] as string[] : (d.locations || []) as string[])
  ));

  const visibleTabs = FILTER_TABS.filter(
    (t) => t.value === '' || availableLocations.includes(t.value)
  );

  return (
    <div ref={gridRef}>
      {/* Filter bar */}
      {visibleTabs.length > 1 && (
        <div className="flex flex-wrap gap-2 mb-8">
          {visibleTabs.map((tab) => (
            <button
              key={tab.value}
              onClick={() => setActiveFilter(tab.value)}
              className={`px-4 py-2 rounded-full text-sm font-semibold transition-all ${
                activeFilter === tab.value
                  ? 'bg-primary text-white shadow-lg shadow-primary/20'
                  : 'bg-white text-gray-500 border border-gray-200 hover:border-primary hover:text-primary'
              }`}
            >
              {tab.label}
              {tab.value === '' && (
                <span className="ml-1.5 text-xs opacity-60">({doctors.length})</span>
              )}
            </button>
          ))}
          <p className="ml-auto self-center text-xs text-gray-500 hidden sm:block">
            Showing <span className="font-bold text-primary">{filtered.length}</span> doctor{filtered.length !== 1 ? 's' : ''}
          </p>
        </div>
      )}

      {/* Grid */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {filtered.map((doc) => (
          <DoctorCard key={String(doc._id)} doc={doc} />
        ))}
      </div>

      {filtered.length === 0 && (
        <div className="text-center py-20">
          <p className="text-4xl mb-3">🔍</p>
          <p className="text-gray-500 font-semibold">No doctors listed at this location yet.</p>
          <button onClick={() => setActiveFilter('')} className="mt-3 text-sm text-secondary font-semibold hover:underline">
            View all locations
          </button>
        </div>
      )}
    </div>
  );
}

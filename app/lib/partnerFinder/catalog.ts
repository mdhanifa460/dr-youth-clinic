// Partner Finder catalogue: where each branch is, which areas around it to
// search, and which kinds of local business can refer patients — with what
// to pitch each one. Pure data, shared by the admin page and the API.
// These are the built-in defaults; admins add, edit, turn off or delete them
// in Partner Finder → Setup (stored in PartnerFinderSettings, see settings.ts).

export type PartnerBranch = {
  slug: string;          // matches app/data/locations.ts keys
  city: string;
  state: string;
  // Approximate clinic position. Used only to bias Google's search toward
  // the branch and to show "km from clinic" — not for navigation.
  lat: number;
  lng: number;
  areas: string[];       // nearest first
  /** How far around the clinic Google should prefer results. Default 20. */
  radiusKm?: number;
  /** false = hidden from search but saved partners stay. Default true. */
  enabled?: boolean;
};

export const DEFAULT_RADIUS_KM = 20;

export const PARTNER_BRANCHES: PartnerBranch[] = [
  {
    slug: "chennai", city: "Chennai", state: "Tamil Nadu", lat: 13.086, lng: 80.218,
    areas: ["Anna Nagar", "Anna Nagar West", "Shenoy Nagar", "Kilpauk", "Aminjikarai", "Mogappair", "Thirumangalam", "Villivakkam", "Kolathur", "Koyambedu", "Nungambakkam", "T Nagar"],
  },
  {
    slug: "bangalore", city: "Bengaluru", state: "Karnataka", lat: 13.022, lng: 77.640,
    areas: ["Kalyan Nagar", "HRBR Layout", "Kammanahalli", "HBR Layout", "Banaswadi", "Hennur", "Horamavu", "Ramamurthy Nagar", "RT Nagar", "Frazer Town", "Hebbal", "Indiranagar"],
  },
  {
    slug: "coimbatore", city: "Coimbatore", state: "Tamil Nadu", lat: 10.902, lng: 76.999,
    areas: ["Malumichampatti", "Eachanari", "Kurichi", "Podanur", "Sundarapuram", "Kovaipudur", "Ukkadam", "Ramanathapuram", "RS Puram", "Gandhipuram", "Saibaba Colony", "Peelamedu"],
  },
  {
    slug: "kochi", city: "Kochi", state: "Kerala", lat: 9.970, lng: 76.313,
    areas: ["Vyttila", "Ponnurunni", "Elamkulam", "Kadavanthra", "Panampilly Nagar", "Maradu", "Thripunithura", "Palarivattom", "Kaloor", "Edappally", "Kakkanad", "MG Road"],
  },
];

export type PartnerCategory = {
  key: string;
  label: string;
  /** Google search phrases; the first is used most. */
  queries: string[];
  pitch: string[];
  decisionMaker: string;
  why: string;
  /** false = hidden from search but saved partners stay. Default true. */
  enabled?: boolean;
};

export const PARTNER_CATEGORIES: PartnerCategory[] = [
  {
    key: "bridal",
    label: "Bridal makeup artists & studios",
    queries: ["bridal makeup artist", "bridal makeup studio"],
    pitch: ["Pre-bridal skin package", "Pre-bridal hair package", "Referral commission"],
    decisionMaker: "Owner or lead artist",
    why: "Brides book skin and hair care 2–3 months before the wedding, and the makeup artist is who they ask first.",
  },
  {
    key: "wedding",
    label: "Wedding planners & venues",
    queries: ["wedding planner", "wedding hall"],
    pitch: ["Bride and groom packages", "Joint wedding-season offers"],
    decisionMaker: "Owner",
    why: "Planners bundle services for couples and look for trusted partners to recommend.",
  },
  {
    key: "fitness",
    label: "Gyms, yoga & fitness studios",
    queries: ["gym", "yoga studio", "fitness studio"],
    pitch: ["Member offers on acne and pigmentation", "Hair-fall consultations", "Body contouring"],
    decisionMaker: "Owner or branch manager",
    why: "Members already invest in how they look and ask trainers about skin, hair and body concerns.",
  },
  {
    key: "salon",
    label: "Salons & spas",
    queries: ["beauty salon", "unisex salon", "spa"],
    pitch: ["Refer clients needing medical care: acne, hair loss, scars", "Doctor-backed treatment add-ons"],
    decisionMaker: "Owner",
    why: "Salons see acne, hair loss and pigmentation daily but can't treat them medically.",
  },
  {
    key: "corporate",
    label: "Corporate offices & IT parks",
    queries: ["IT company", "corporate office", "co-working space"],
    pitch: ["On-site skin and hair camp", "Employee wellness package"],
    decisionMaker: "HR or admin manager",
    why: "HR teams run wellness programmes and want low-effort, popular benefits.",
  },
  {
    key: "pharmacy",
    label: "Pharmacies & cosmetic stores",
    queries: ["pharmacy", "cosmetics store"],
    pitch: ["Doctor referral for repeat acne and pigmentation buyers"],
    decisionMaker: "Owner or pharmacist",
    why: "Customers who keep buying acne or pigmentation creams often need a dermatologist.",
  },
  {
    key: "photo",
    label: "Photographers & modelling agencies",
    queries: ["photography studio", "modelling agency"],
    pitch: ["Camera-ready skin packages", "Cross-promotion"],
    decisionMaker: "Owner",
    why: "Clients prepare for shoots and portfolios and want clear skin on camera.",
  },
];

/** Built-in "How many businesses" choices; editable in Setup → Search options. */
export const LEAD_COUNT_OPTIONS = [15, 20, 30, 50, 60] as const;
/** findPartners pages Google up to 3 × 20 per phrase; more than this isn't useful. */
export const MAX_LEAD_COUNT = 60;

export function findBranch(slug: string, list: PartnerBranch[] = PARTNER_BRANCHES): PartnerBranch | undefined {
  return list.find((b) => b.slug === slug);
}

export function findCategory(key: string, list: PartnerCategory[] = PARTNER_CATEGORIES): PartnerCategory | undefined {
  return list.find((c) => c.key === key);
}

// Pipeline stages for saved partners. Editable in Setup → Pipeline stages;
// the first turned-on stage is where a newly saved partner starts.

/** Colours a stage can use. Literal classes so Tailwind keeps them. */
export const STATUS_COLORS = {
  gray: "bg-gray-100 text-gray-700",
  blue: "bg-blue-100 text-blue-800",
  cyan: "bg-cyan-100 text-cyan-800",
  purple: "bg-purple-100 text-purple-800",
  amber: "bg-amber-100 text-amber-800",
  emerald: "bg-emerald-100 text-emerald-800",
  pink: "bg-pink-100 text-pink-800",
  red: "bg-red-50 text-red-700",
} as const;
export type StatusColor = keyof typeof STATUS_COLORS;

export type PartnerStatusDef = {
  key: string;
  label: string;
  color: StatusColor;
  /** false = not offered for new changes; partners already in it keep it. */
  enabled?: boolean;
};

/** A stage key. Any stage from Setup, so a plain string. */
export type PartnerStatus = string;

export const DEFAULT_PARTNER_STATUSES: PartnerStatusDef[] = [
  { key: "found", label: "Found", color: "gray" },
  { key: "contacted", label: "Contacted", color: "cyan" },
  { key: "meeting", label: "Meeting", color: "purple" },
  { key: "partner", label: "Partner", color: "emerald" },
  { key: "not_interested", label: "Not interested", color: "red" },
];

export function statusClass(key: string, statuses: PartnerStatusDef[]): string {
  return STATUS_COLORS[statuses.find((s) => s.key === key)?.color ?? "gray"] ?? STATUS_COLORS.gray;
}

export function statusLabel(key: string, statuses: PartnerStatusDef[]): string {
  return statuses.find((s) => s.key === key)?.label ?? key.replace(/_/g, " ");
}

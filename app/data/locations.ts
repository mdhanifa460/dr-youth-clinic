export type LocationType = {
  name: string;
  address: string;
  phone: string;
  map: string;
  description: string;
  specialties: string[];
  hours: { day: string; hours: string }[];
};

export const locations: Record<string, LocationType> = {
  chennai: {
    name: "Chennai",
    address: "1st Floor, JP Anupam Tower, No. 126, D Block, Anna Nagar East, Chennai, Tamil Nadu 600102",
    phone: "",
    map: "https://www.google.com/maps?q=JP+Anupam+Tower,Anna+Nagar+East,Chennai+600102&output=embed",
    description:
      "Our Chennai clinic in Anna Nagar is equipped with treatment rooms for skin, hair and laser care, and a team of doctors.",
    specialties: [
      "Advanced Laser Treatments",
      "Hair Restoration",
      "Acne Management",
      "Anti-Aging Procedures",
      "Skin Lightening",
    ],
    hours: [
      { day: "Monday - Saturday", hours: "9:00 AM - 8:00 PM" },
      { day: "Sunday", hours: "Closed" },
    ],
  },
  bangalore: {
    name: "Bengaluru",
    address: "1st Floor, Ave Maria 305, Nehru Road 3rd Block, HRBR Layout, Kammanahalli, Kalyan Nagar, Bengaluru, Karnataka 560084",
    phone: "",
    map: "https://www.google.com/maps?q=Nehru+Road,HRBR+Layout,Kalyan+Nagar,Bengaluru+560084&output=embed",
    description:
      "Our Bengaluru clinic on Nehru Road, HRBR Layout, near Kammanahalli and Kalyan Nagar, offers skin, hair and laser treatments.",
    specialties: [
      "PRP Therapy",
      "Chemical Peels",
      "Dermal Fillers",
      "Laser Hair Removal",
      "Microdermabrasion",
    ],
    hours: [
      { day: "Monday - Saturday", hours: "10:00 AM - 6:00 PM" },
      { day: "Sunday", hours: "Closed" },
    ],
  },
  coimbatore: {
    name: "Coimbatore",
    address: "1st Floor, RSA Towers, Guruvayur Nagar, Thiruvalluvar Nagar, Settipalayam, Malumichampatti, Coimbatore, Tamil Nadu 641050",
    phone: "",
    map: "https://www.google.com/maps?q=RSA+Towers,Malumichampatti,Coimbatore+641050&output=embed",
    description:
      "Our Coimbatore clinic at RSA Towers, Malumichampatti, offers skin, hair and laser treatments, planned with our doctors.",
    specialties: [
      "Psoriasis Treatment",
      "Eczema Management",
      "Vitiligo Treatment",
      "Mole Removal",
      "Wart Treatment",
    ],
    hours: [
      { day: "Monday - Saturday", hours: "9:30 AM - 6:30 PM" },
      { day: "Sunday", hours: "By Appointment" },
    ],
  },
  kochi: {
    name: "Kochi",
    address: "3rd Floor, Gentleman Trade Centre, Mahakavi Vailoppilli Road, Ponnurunni, Vyttila, Kochi, Ernakulam, Kerala 682019",
    phone: "",
    map: "https://www.google.com/maps?q=Gentleman+Trade+Centre,Vyttila,Kochi+682019&output=embed",
    description:
      "Our Kochi clinic at Gentleman Trade Centre, Ponnurunni, Vyttila, offers skin, hair and laser treatments.",
    specialties: [
      "Skin Rejuvenation",
      "Thread Lifting",
      "Anti-Wrinkle Treatment",
      "Tattoo Removal",
      "Scar Treatment",
    ],
    hours: [
      { day: "Monday - Saturday", hours: "10:00 AM - 7:00 PM" },
      { day: "Sunday", hours: "Closed" },
    ],
  },
};

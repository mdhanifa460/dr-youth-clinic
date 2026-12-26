// Made-up content for the GitHub checks: just enough for the browser tests to
// have a doctor, treatments, branch phone numbers and a blog post to look at.
// Each job runs this on its own empty database. The ids are fixed because the
// pages are built in one job and served by another.
import mongoose from 'mongoose';
import { Blog } from '../app/models/Blog';
import { Doctor } from '../app/models/Doctor';
import { LocationContent } from '../app/models/LocationContent';
import { Service } from '../app/models/Service';
import { Settings } from '../app/models/Settings';

const uri = process.env.MONGODB_URI || '';
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(uri)) {
  throw new Error('seed-ci only runs against a local test database.');
}

const CITIES = ['chennai', 'bangalore', 'coimbatore', 'kochi'];
const id = (n: number) => new mongoose.Types.ObjectId(String(n).padStart(24, '0'));

const service = (n: number, name: string, category: string, urlSlug: string) => new (Service as any)({
  _id: id(n), name, category, urlSlug, internalCode: `SRV-${n}`, location: 'all', targetLocations: CITIES,
  price: 3000, duration: 45, status: 'active', metaTitle: name, metaDescription: `${name} sample page.`,
  narrative: `Sample text about ${name}.`,
});

const docs = [
  new (Settings as any)({ _id: id(1), freeLabels: { consultationFree: false }, contact: { publicPhone: '+910000000000' } }),
  new (Doctor as any)({ _id: id(2), name: 'Dr. Sample Doctor', slug: 'dr-sample-doctor', title: 'Dermatologist', bio: 'Sample profile.', experience: 5 }),
  ...CITIES.map((location, i) => new (LocationContent as any)({
    _id: id(10 + i), location, clinicInfo: { address: `1 Sample Street, ${location}`, phone: `+91000000000${i + 1}` },
  })),
  service(101, 'Hair PRP Treatment', 'Hair', 'hair-prp-treatment'),
  service(102, 'Sample Skin Treatment', 'Skin', 'sample-skin-treatment'),
  new (Blog as any)({
    _id: id(201), title: 'Laser Hair Removal Explained Simply', slug: 'laser-hair-removal-explained-simply', category: 'Laser',
    excerpt: 'Sample article.', body: 'Sample article text.', metaDescription: 'Sample article.', publishedAt: new Date('2026-01-01'),
  }),
];

async function main() {
  await mongoose.connect(uri, { dbName: process.env.MONGODB_DB_NAME });
  for (const doc of docs) {
    await doc.validate();
    // Written directly, so no save hook tries to call an outside service.
    await doc.collection.replaceOne({ _id: doc._id }, doc.toObject(), { upsert: true });
  }
  console.log(`Added ${docs.length} sample records.`);
}

main()
  .then(() => 0, (err) => { console.error(err); return 1; })
  // Exits by itself: the app code imported above leaves timers running.
  .then(async (code) => { await mongoose.disconnect(); process.exit(code); });

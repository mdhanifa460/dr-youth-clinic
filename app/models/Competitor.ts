import mongoose, { Schema } from 'mongoose';
import { COMPETITOR_BRANCHES, OFFER_PLATFORMS } from '@/app/lib/competitors';

// One competitor clinic near one of our branches, entered by staff in
// Admin → Marketing Intelligence → Competitor Intel. Never seeded: this repo
// may be public. Input is validated by competitorSchema before it gets here.
// Dates are YYYY-MM-DD strings because they are calendar dates, not instants.
const PriceSchema = new Schema({
  treatment:   { type: String, required: true, trim: true },
  sessions:    { type: Number, default: null, min: 1 },
  priceFrom:   { type: Number, required: true, min: 1 },
  priceTo:     { type: Number, default: null, min: 1 },
  sourceUrl:   { type: String, default: '' },
  dateChecked: { type: String, required: true },
}, { _id: false });

const OfferSchema = new Schema({
  platform:     { type: String, enum: OFFER_PLATFORMS, required: true },
  offer:        { type: String, default: '' },
  message:      { type: String, default: '' },
  callToAction: { type: String, default: '' },
  adUrl:        { type: String, default: '' },
  dateSeen:     { type: String, required: true },
}, { _id: false });

const CompetitorSchema = new Schema({
  name:         { type: String, required: true, trim: true },
  branch:       { type: String, enum: COMPETITOR_BRANCHES, required: true },
  area:         { type: String, default: '' },
  website:      { type: String, default: '' },
  googleRating: { type: Number, default: null, min: 1, max: 5 },
  reviewCount:  { type: Number, default: null, min: 0 },
  notes:        { type: String, default: '' },
  active:       { type: Boolean, default: true }, // false = archived
  prices:       { type: [PriceSchema], default: [] },
  offers:       { type: [OfferSchema], default: [] },
}, { timestamps: true });

export const Competitor = mongoose.models.Competitor || mongoose.model('Competitor', CompetitorSchema);

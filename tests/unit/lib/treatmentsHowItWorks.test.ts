import { describe, expect, it } from 'vitest';
import { CHAPTERS, findChapterForService, visibleChapters } from '@/app/data/treatmentsHowItWorks';

describe('how-it-works chapters', () => {
  it('hides draft chapters unless drafts are requested', () => {
    const live = visibleChapters(false);
    expect(live.every((c) => c.live)).toBe(true);
    expect(visibleChapters(true)).toHaveLength(CHAPTERS.length);
  });

  it('keeps PRP a draft until it is switched to live', () => {
    expect(CHAPTERS.find((c) => c.id === 'prp-hair')?.live).toBe(false);
  });

  it('links hair PRP services to the PRP chapter, but not a PRP facial', () => {
    expect(findChapterForService('Hair PRP Treatment hair-prp-treatment')?.id).toBe('prp-hair');
    expect(findChapterForService('PRP Facial prp-facial')).toBeUndefined();
  });

  it('does not link a service to a chapter that is not visible', () => {
    expect(findChapterForService('hair-prp-treatment', visibleChapters(false))).toBeUndefined();
  });

  it('gives every chapter 3–4 steps and doctor-confirmed fields', () => {
    for (const ch of CHAPTERS) {
      expect(ch.steps.length).toBeGreaterThanOrEqual(3);
      expect(ch.steps.length).toBeLessThanOrEqual(4);
      expect(ch.whoItsFor.en && ch.sessions.en && ch.downtime.en).toBeTruthy();
    }
  });
});

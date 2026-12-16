import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildLpMetaPixelScript, cleanMetaPixelId, trackLpMetaLead } from '@/app/lib/lpMetaPixel';

const ID = '1175793655431469';

describe('cleanMetaPixelId', () => {
  it('keeps a real pixel ID, trimmed', () => {
    expect(cleanMetaPixelId(` ${ID} `)).toBe(ID);
  });
  it('drops anything that is not 10-20 digits', () => {
    for (const bad of ['', null, undefined, '12345', 'abc1175793655431469', "1175793655431469');alert(1);//", '1'.repeat(21)]) {
      expect(cleanMetaPixelId(bad)).toBe('');
    }
  });
});

describe('buildLpMetaPixelScript', () => {
  it('is empty for a missing or unsafe ID, so nothing typed in admin becomes code', () => {
    expect(buildLpMetaPixelScript('', { gtmActive: true })).toBe('');
    expect(buildLpMetaPixelScript("1');alert(1);//", { gtmActive: false })).toBe('');
  });

  it('always inits the pixel, outside the loader guard', () => {
    const s = buildLpMetaPixelScript(ID, { gtmActive: true });
    // The guard returns from the loader IIFE only; init must come after it.
    expect(s.indexOf(`fbq('init','${ID}')`)).toBeGreaterThan(s.indexOf('fbevents.js'));
    expect(s).toContain(`window.__lpMetaPixelId='${ID}'`);
  });

  it('leaves PageView to GTM when GTM is on, and sends its own when GTM is off', () => {
    expect(buildLpMetaPixelScript(ID, { gtmActive: true })).not.toContain('PageView');
    expect(buildLpMetaPixelScript(ID, { gtmActive: false })).toContain(`fbq('trackSingle','${ID}','PageView')`);
  });

  it('inits the page pixel even when GTM already created fbq', () => {
    const calls: unknown[][] = [];
    const w = window as any;
    w.fbq = (...args: unknown[]) => calls.push(args);
    new Function(buildLpMetaPixelScript(ID, { gtmActive: true }))();
    expect(calls).toEqual([['init', ID]]);
    delete w.fbq;
    delete w.__lpMetaPixelId;
  });
});

describe('trackLpMetaLead', () => {
  const w = window as any;
  beforeEach(() => {
    w.fbq = vi.fn();
    w.__lpMetaPixelId = ID;
  });
  afterEach(() => {
    delete w.fbq;
    delete w.__lpMetaPixelId;
  });

  it('sends Lead to this page pixel only, with the booking ID as event ID', () => {
    trackLpMetaLead({ bookingId: 'b123', slug: 'chennai-skin-treatment', location: 'Chennai' });
    expect(w.fbq).toHaveBeenCalledWith(
      'trackSingle', ID, 'Lead',
      { content_name: 'chennai-skin-treatment', content_category: 'chennai' },
      { eventID: 'b123' },
    );
  });

  it('sends nothing for a replayed submit', () => {
    trackLpMetaLead({ bookingId: 'b123', slug: 's', alreadyProcessed: true });
    expect(w.fbq).not.toHaveBeenCalled();
  });

  it('sends nothing for the same person\'s repeat lead', () => {
    trackLpMetaLead({ bookingId: 'b124', slug: 's', repeatLead: true });
    expect(w.fbq).not.toHaveBeenCalled();
  });

  it('sends nothing when the page has no pixel of its own', () => {
    delete w.__lpMetaPixelId;
    trackLpMetaLead({ bookingId: 'b123', slug: 's' });
    expect(w.fbq).not.toHaveBeenCalled();
  });

  it('never throws if fbq does', () => {
    w.fbq = () => { throw new Error('blocked'); };
    expect(() => trackLpMetaLead({ bookingId: 'b1', slug: 's' })).not.toThrow();
  });
});

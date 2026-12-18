import { describe, expect, it } from 'vitest';
import { contactClickEvent } from '@/app/lib/contactClick';

describe('contactClickEvent', () => {
  it('names the city of the page', () => {
    expect(contactClickEvent({ href: 'tel:+919037731351', pathname: '/kochi/services/hair', branch: 'chennai' })).toEqual({
      event: 'call_click', params: { source: 'page_link', page_path: '/kochi/services/hair', branch: 'kochi', location: 'kochi' },
    });
  });
  it("uses the visitor's branch on pages without a city", () => {
    expect(contactClickEvent({ href: 'https://wa.me/919043302224?text=Hi', source: 'mobile_sticky_bar', pathname: '/blog/x', branch: 'Bengaluru' })).toEqual({
      event: 'whatsapp_click', params: { source: 'mobile_sticky_bar', page_path: '/blog/x', branch: 'bangalore', location: 'bangalore' },
    });
  });
  it('leaves the city out when it is not known', () => {
    expect(contactClickEvent({ href: 'tel:123', pathname: '/', branch: '' })?.params).toEqual({ source: 'page_link', page_path: '/' });
  });
  it.each(['/book', 'https://example.com/wa.me/', 'mailto:a@b.c', '#main'])('ignores %s', (href) => {
    expect(contactClickEvent({ href, pathname: '/chennai' })).toBeNull();
  });
});

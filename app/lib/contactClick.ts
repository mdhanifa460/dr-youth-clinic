const CITIES = ['chennai', 'bangalore', 'coimbatore', 'kochi'];
const toCity = (value: string | undefined) => {
  const v = (value || '').trim().toLowerCase().replace('bengaluru', 'bangalore');
  return CITIES.includes(v) ? v : '';
};

/**
 * The analytics event for a tapped link, or null when it isn't a phone or
 * WhatsApp link. The city is the page's own (/kochi/...), else the visitor's
 * saved branch. Same branch/location pair as booking_completed.
 */
export function contactClickEvent({ href, source, pathname, branch }: {
  href: string; source?: string; pathname: string; branch?: string;
}): { event: 'call_click' | 'whatsapp_click'; params: Record<string, string> } | null {
  const event = /^tel:/i.test(href) ? 'call_click'
    : /^(?:whatsapp:|https?:\/\/(?:wa\.me|(?:api|web)\.whatsapp\.com)\/)/i.test(href) ? 'whatsapp_click'
      : null;
  if (!event) return null;
  const city = toCity(pathname.split('/')[1]) || toCity(branch);
  return {
    event,
    params: { source: source || 'page_link', page_path: pathname, ...(city ? { branch: city, location: city } : {}) },
  };
}

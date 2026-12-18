'use client';

import { useEffect } from 'react';
import { pushDataLayerEvent } from '@/app/lib/trackConversion';
import { contactClickEvent } from '@/app/lib/contactClick';
import { readCookie } from '@/app/lib/branchPreference';

// One listener for every phone and WhatsApp link on the page, so each tap is
// counted once, with its city. Links don't need their own onClick; give one
// data-track-source to name it in reports.
export default function ContactClickTracker({ branch = '' }: { branch?: string }) {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const link = (e.target as Element | null)?.closest?.('a[href]');
      if (!link) return;
      const hit = contactClickEvent({
        href: link.getAttribute('href') || '',
        source: link.getAttribute('data-track-source') || '',
        pathname: window.location.pathname,
        branch: branch || readCookie('preferred_location'),
      });
      if (hit) pushDataLayerEvent(hit.event, hit.params);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [branch]);
  return null;
}

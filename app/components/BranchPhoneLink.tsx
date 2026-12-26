'use client';

import { toTelHref, toDisplayPhone } from '@/app/lib/phone';
import { useBranchPhone } from '@/app/lib/useBranchWhatsApp';

// A tel: link showing the visitor's branch number, for server components that
// can't use the hook themselves. Shows `fallback` until a branch is detected.
export default function BranchPhoneLink({
  fallback,
  className,
  children,
  showNumber = true,
}: {
  fallback: string;
  className?: string;
  children?: React.ReactNode;
  // false: the link dials the branch number but only shows `children`.
  showNumber?: boolean;
}) {
  const phone = useBranchPhone(fallback);
  return (
    <a href={toTelHref(phone)} className={className}>
      {children}
      {showNumber && <span>{toDisplayPhone(phone)}</span>}
    </a>
  );
}

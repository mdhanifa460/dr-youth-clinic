import Link from "next/link";
import Image from "next/image";

const logoSrc = `https://res.cloudinary.com/${process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME}/image/upload/f_webp,q_auto,w_300/logo_l7n0ai.png`;

// The logged-out card used by the forgot / reset password pages, matching
// the look of app/admin/login/page.tsx.
export default function AdminAuthCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <main className="relative min-h-screen overflow-hidden bg-[#f8fbff] text-[#0B2545]">
      <div className="absolute inset-x-0 top-0 h-1 bg-[#aab3c1]" />
      <section className="relative z-10 mx-auto flex min-h-screen w-full max-w-4xl flex-col items-center px-6 py-6">
        <div className="mb-8 flex flex-col items-center">
          <Image src={logoSrc} alt="DR Youth Clinic" width={180} height={56} className="h-12 w-auto object-contain" priority />
          <p className="mt-3 rounded-full border border-[#dbe6f2] bg-white/75 px-4 py-1 text-[10px] font-bold uppercase tracking-[0.26em] text-[#2d6fb0] shadow-sm">
            Admin Portal
          </p>
        </div>

        <div className="w-full max-w-[430px] text-center">
          <h1 className="text-3xl font-bold tracking-normal text-[#18202b] md:text-[34px]">{title}</h1>
          <p className="mx-auto mt-3 max-w-[340px] text-sm leading-5 text-[#3f4d5c]">{subtitle}</p>
        </div>

        <div className="mt-9 w-full max-w-[390px] rounded-[22px] border border-white bg-white/95 p-8 shadow-[0_24px_70px_rgba(11,37,69,0.09)]">
          <div className="mx-auto -mt-8 mb-7 h-1 w-full max-w-[324px] rounded-full bg-[#1A365D]" />
          {children}
        </div>

        <Link href="/admin/login" className="mt-5 text-xs font-semibold text-[#2d6fb0] hover:underline">
          Back to login
        </Link>
      </section>
    </main>
  );
}

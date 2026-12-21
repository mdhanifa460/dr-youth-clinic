import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { CATEGORY_COLOR } from '@/app/lib/blogCategories';
import FocalImage from '@/app/components/media/FocalImage';
import { linkLabel, LINK_LABEL_DEFAULTS } from '@/app/lib/homepageLinkLabels';

export default function BlogInsights({ data }: { data: any }) {
  const {
    headline = 'Latest Insights',
    subheadline = 'Tips, trends & expert advice',
    posts = [],
    viewAllText,
  } = data || {};
  const viewAllLabel = linkLabel(viewAllText, LINK_LABEL_DEFAULTS.blogViewAll);

  if (posts.length === 0) return null;

  return (
    <section id="blog" className="py-12 md:py-16 lg:py-20 bg-canvas">
      <div className="max-w-7xl mx-auto px-4 md:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8 md:mb-10">
          <div>
            <h2 className="text-3xl md:text-4xl font-headline font-extrabold text-primary leading-tight">
              {headline}
            </h2>
            <p className="text-gray-500 mt-2 text-sm leading-relaxed">{subheadline}</p>
          </div>
          {/* Desktop */}
          <Link href="/blog" className="hidden md:inline-flex items-center gap-1.5 border border-primary text-primary hover:bg-primary hover:text-white px-5 py-2.5 rounded-full text-sm font-bold transition-all whitespace-nowrap">
            {viewAllLabel} →
          </Link>
        </div>

        <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-4 md:gap-6">
          {posts.slice(0, 3).map((post: any, i: number) => {
            const href = post.slug ? `/blog/${post.slug}` : (post.href || '#');
            const date = post.publishedAt
              ? new Date(post.publishedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
              : post.date || '';
            const categoryBg = CATEGORY_COLOR[post.category] || 'bg-primary';
            return (
              <Link key={post._id ?? i} href={href} className="bg-white rounded-3xl overflow-hidden shadow-sm ring-1 ring-line hover:-translate-y-1 hover:shadow-[0_16px_36px_rgba(11,37,96,0.1)] transition-all duration-300 group">
                {/* FocalImage (not a plain next/image) — a dead Cloudinary URL
                    (confirmed live on this exact section: a post's cover
                    404ing) otherwise renders the browser's broken-image icon
                    at `fill` size, which on mobile sat over the hamburger
                    menu button and silently ate every tap on it. */}
                <FocalImage
                  image={post.coverImage?.url ? post.coverImage : post.image?.url ? { url: post.image.url } : null}
                  aspectRatio="16/10"
                  sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                  alt={post.title}
                  className="bg-gradient-to-br from-line to-[#c5d9ef]"
                  imgClassName="md:group-hover:scale-105 transition duration-500"
                  fallbackEmoji="📝"
                >
                  {post.category && (
                    <span className={`absolute top-3 left-3 text-xs font-bold uppercase tracking-wider text-white px-2.5 py-1 rounded-full bg-primary`}>
                      {post.category}
                    </span>
                  )}
                </FocalImage>
                <div className="p-5 md:p-6">
                  <h3 className="font-bold text-primary text-base leading-snug line-clamp-2 group-hover:text-secondary transition">{post.title}</h3>
                  <p className="text-gray-500 text-sm mt-2 leading-relaxed line-clamp-2">{post.excerpt}</p>
                  <div className="flex items-center justify-between mt-4">
                    <div className="flex items-center gap-2 text-gray-500 text-xs">
                      {date && <span>{date}</span>}
                      {post.readTime && <><span>·</span><span>{post.readTime}</span></>}
                    </div>
                    <ArrowRight size={13} className="text-gray-300 group-hover:text-secondary group-hover:translate-x-1 transition-all" />
                  </div>
                </div>
              </Link>
            );
          })}
        </div>

        {/* Mobile */}
        <div className="mt-8 flex justify-center md:hidden">
          <Link href="/blog" className="inline-flex items-center gap-2 bg-primary text-white px-8 py-3 rounded-full text-sm font-bold hover:bg-primary-hover transition-all shadow-lg shadow-primary/20">
            {viewAllLabel} →
          </Link>
        </div>
      </div>
    </section>
  );
}

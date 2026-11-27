import s from "@/app/(app)/(home)/_components/landing/landing.module.css";
import { img, useReveal } from "./hooks";
import { useLandingData } from "./landingData";
import { LandingTrackedLink } from "./analytics";

/**
 * "From the blog": the three most recent real posts, in this page's card
 * grammar rather than homepage-v7's hover-reveal rows. Sits directly above the
 * closing band, so the last thing before the CTA is something to read.
 */
export function BlogSection() {
  const [introRef, introIn] = useReveal<HTMLDivElement>();
  const [rowRef, rowIn] = useReveal<HTMLDivElement>();
  const { blogPosts } = useLandingData();

  return (
    <section className={s.section} id="blog">
      <div className={s.container}>
        <div ref={introRef} className={`${s.sectionIntro} ${introIn ? s.sectionIntroIn : ""}`}>
          {/* No eyebrow: the heading already names the blog, and a "From the
              blog" pill directly above "From the blog of Dialogos" said it
              twice. */}
          <h2 className={s.sectionHead}>From the blog of Dialogos</h2>
          <p className={s.bodyText} style={{ maxWidth: 520 }}>
            What the demand data says about the conversations nobody has booked yet. The three most
            recent posts.
          </p>
        </div>

        <div ref={rowRef} className={`${s.blogRow} ${s.reveal} ${rowIn ? s.revealIn : ""}`}>
          {blogPosts.map((post) => (
            <LandingTrackedLink
              key={post.slug}
              className={s.blogCard}
              href={post.href}
              trackingAction="view_blog"
              trackingSurface="blog"
              trackingProperties={{ blog_slug: post.slug }}
            >
              <img className={s.blogArt} src={img(post.coverImageUrl)} alt="" loading="lazy" />
              <div className={s.blogMeta}>
                <div className={s.blogPills}>
                  <span className={s.blogPill}>{post.category}</span>
                  <span className={s.blogPillRead}>{post.readLabel}</span>
                </div>
                <h3 className={s.blogTitle}>{post.title}</h3>
                <p className={s.blogDek}>{post.dek}</p>
                <div className={s.blogStamp}>
                  <span>{post.dateLabel}</span>
                  <span className={s.blogMore}>Read more</span>
                </div>
              </div>
            </LandingTrackedLink>
          ))}
        </div>

        <div className={s.blogCtaRow}>
          <LandingTrackedLink
            className={s.btnSecondary}
            href="/blog"
            trackingAction="view_blog"
            trackingSurface="blog"
          >
            Read the blog
          </LandingTrackedLink>
        </div>
      </div>
    </section>
  );
}

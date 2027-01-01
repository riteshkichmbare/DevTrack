import { lazy, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, GitPullRequestArrow } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { HeroBoard } from '@/components/landing/HeroBoard';
import { LazyMount } from '@/components/landing/inView';
import { prefersReducedMotion } from '@/lib/motion';

// Everything below the hero is its own download, fetched as the visitor heads towards it.
const LandingSections = lazy(() => import('@/components/landing/LandingSections'));

const HEADLINE = 'Project tracking that knows what your code is doing';

export function LandingPage() {
  return (
    <>
      <Hero />
      <LazyMount>
        <LandingSections />
      </LazyMount>
    </>
  );
}

/** The board starts tilted back and straightens as it scrolls up into view. */
function useScrollTilt() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const top = el.getBoundingClientRect().top;
      const vh = window.innerHeight;
      // 1 while the board sits low in the window, 0 once its top reaches the upper fifth.
      const t = Math.min(1, Math.max(0, (top - vh * 0.2) / (vh * 0.6)));
      el.style.setProperty('--lp-tilt', t.toFixed(3));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);
  return ref;
}

function Hero() {
  const tiltRef = useScrollTilt();
  const words = HEADLINE.split(' ');
  return (
    <section className="relative overflow-hidden">
      <div className="mx-auto max-w-6xl px-6 pt-16 sm:pt-24">
        <a
          href="#github"
          className="lp-fade-up inline-flex items-center gap-2 rounded-full border bg-card/60 py-1 pr-3 pl-1.5 text-[13px] text-muted-foreground transition-colors hover:text-foreground"
        >
          <span className="flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-xs font-medium text-primary">
            <GitPullRequestArrow className="size-3" aria-hidden />
            New
          </span>
          Pull requests now move tasks on their own
          <ArrowRight className="size-3.5" aria-hidden />
        </a>
        <h1 className="mt-6 max-w-4xl text-[2.7rem] leading-[1.03] font-semibold tracking-[-0.045em] text-balance sm:text-[4.4rem]" aria-label={HEADLINE}>
          {words.map((w, i) => (
            <span key={i} aria-hidden className="lp-word" style={{ animationDelay: `${120 + i * 55}ms` }}>
              {w}
              {i < words.length - 1 ? ' ' : ''}
            </span>
          ))}
        </h1>
        <p className="lp-fade-up mt-6 max-w-xl text-[1.1rem] leading-relaxed text-muted-foreground" style={{ animationDelay: '600ms' }}>
          Boards, GitHub pull requests and team insights in one workspace, so everyone can see what was planned, what shipped
          and what is stuck.
        </p>
        <div className="lp-fade-up mt-8 flex flex-wrap items-center gap-2" style={{ animationDelay: '720ms' }}>
          <Button size="lg" asChild className="group">
            <Link to="/register">
              Create your workspace
              <ArrowRight className="transition-transform group-hover:translate-x-0.5" />
            </Link>
          </Button>
          <Button size="lg" variant="ghost" asChild>
            <Link to="/app">Open the dashboard</Link>
          </Button>
        </div>
      </div>

      <div id="boards" className="relative mx-auto mt-16 max-w-6xl scroll-mt-20 px-3 pb-10 sm:mt-20 sm:px-6">
        <div aria-hidden className="lp-hero-light" />
        <div className="lp-perspective lp-fade-up" style={{ animationDelay: '850ms' }}>
          <div ref={tiltRef} className="lp-tilt">
            <div className="lp-frame-edge" aria-hidden />
            <HeroBoard />
          </div>
        </div>
      </div>
    </section>
  );
}

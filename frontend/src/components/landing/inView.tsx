import { Suspense, useEffect, useRef, useState, type CSSProperties, type ElementType, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * True once the element comes near the viewport (or stays in sync with it when `once` is false).
 * Without IntersectionObserver it reports true straight away.
 */
export function useInView<T extends Element>({ rootMargin = '0px 0px -10% 0px', once = true } = {}) {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setInView(true);
          if (once) io.disconnect();
        } else if (!once) {
          setInView(false);
        }
      },
      { rootMargin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [rootMargin, once]);
  return [ref, inView] as const;
}

/** Fades and lifts its content in the first time it scrolls into view. */
export function Reveal({
  children,
  className,
  delay = 0,
  as: Tag = 'div',
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  as?: ElementType;
}) {
  const [ref, inView] = useInView<HTMLElement>();
  const style: CSSProperties | undefined = delay ? { transitionDelay: `${delay}ms` } : undefined;
  return (
    <Tag ref={ref} className={cn('lp-reveal', inView && 'is-in', className)} style={style}>
      {children}
    </Tag>
  );
}

const MOUNT_EVENT = 'landing:mount';

/**
 * Renders its (lazy) children only when the visitor scrolls near it, the browser is idle, the URL
 * points at a section inside it, or a navbar link asks for it. Until then a tall placeholder keeps
 * the page length stable.
 */
export function LazyMount({ children, placeholderHeight = '120vh' }: { children: ReactNode; placeholderHeight?: string }) {
  const [ref, near] = useInView<HTMLDivElement>({ rootMargin: '900px 0px' });
  const [forced, setForced] = useState(() => typeof window !== 'undefined' && window.location.hash.length > 1);

  useEffect(() => {
    const force = () => setForced(true);
    window.addEventListener(MOUNT_EVENT, force);
    // Fetch it anyway a little after the first paint, so links and scrolling never wait.
    const idle = window.setTimeout(force, 2500);
    return () => {
      window.removeEventListener(MOUNT_EVENT, force);
      window.clearTimeout(idle);
    };
  }, []);

  const placeholder = <div style={{ minHeight: placeholderHeight }} aria-hidden />;
  return <div ref={ref}>{near || forced ? <Suspense fallback={placeholder}>{children}</Suspense> : placeholder}</div>;
}

/** Smooth-scrolls to a section, mounting the lazy part of the page first if it is not there yet. */
export function scrollToSection(id: string) {
  window.dispatchEvent(new Event(MOUNT_EVENT));
  const started = performance.now();
  const tryScroll = () => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      history.replaceState(null, '', `#${id}`);
    } else if (performance.now() - started < 3000) {
      requestAnimationFrame(tryScroll);
    }
  };
  tryScroll();
}

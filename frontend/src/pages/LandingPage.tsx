import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  ArrowUpRight,
  BellRing,
  ChartPie,
  CircleCheck,
  GitMerge,
  GitPullRequestArrow,
  Megaphone,
  Moon,
  SquareKanban,
  Sun,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Logo, LogoWithName } from '@/components/Logo';
import { Reveal } from '@/components/Reveal';
import { useTheme } from '@/hooks/useTheme';
import { api } from '@/services/api';
import { cn } from '@/lib/utils';

type Health = { status: string; database: string };

const FEATURES: { icon: LucideIcon; title: string; text: string; tone: string }[] = [
  {
    icon: SquareKanban,
    title: 'Boards that keep up',
    text: 'Drag tasks across Backlog to Done, filter by person, priority or label, and open any task without losing your place.',
    tone: 'bg-blue-500/10 text-blue-600 dark:text-blue-400',
  },
  {
    icon: GitPullRequestArrow,
    title: 'Linked to GitHub',
    text: 'Connect your GitHub organization once. Pull requests that mention a task key are linked to it, and the team hears when they merge or need changes.',
    tone: 'bg-violet-500/10 text-violet-600 dark:text-violet-400',
  },
  {
    icon: ChartPie,
    title: 'Insights at a glance',
    text: 'Project progress, workload per person, tasks by status and two weeks of finished work, updated as the team moves.',
    tone: 'bg-pink-500/10 text-pink-600 dark:text-pink-400',
  },
  {
    icon: BellRing,
    title: 'Notified, not nagged',
    text: 'In-app notifications for assignments, comments and reviews, with email only for what each person turns on.',
    tone: 'bg-amber-500/10 text-amber-600 dark:text-amber-400',
  },
  {
    icon: Megaphone,
    title: 'Announcements',
    text: 'Send one message to the whole organization or just a project team, in the app and by email.',
    tone: 'bg-sky-500/10 text-sky-600 dark:text-sky-400',
  },
  {
    icon: UsersRound,
    title: 'Teams and roles',
    text: 'Owners, admins, project managers and developers, with invitations by email and a project lead for every board.',
    tone: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400',
  },
];

const STEPS = [
  { title: 'Create your organization', text: 'Invite your team by email and give everyone the right role.' },
  { title: 'Plan on a board', text: 'Add projects and tasks, set owners, priorities and due dates.' },
  { title: 'Ship and see it', text: 'Connect GitHub, and watch progress and workload update on the dashboard.' },
];

export function LandingPage() {
  return (
    <div className="overflow-x-clip">
      <Hero />

      <section id="features" aria-labelledby="features-title" className="scroll-mt-6 mx-auto max-w-6xl px-6 py-24">
        <Reveal className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-semibold tracking-wide text-primary uppercase">Everything in one place</p>
          <h2 id="features-title" className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
            Plan the work, follow the code, see the whole picture
          </h2>
        </Reveal>
        <ul className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f, i) => (
            <Reveal as="li" key={f.title} delay={(i % 3) * 90}>
              <div className="lift group h-full rounded-2xl border bg-card p-6 shadow-card">
                <span
                  className={cn(
                    'grid size-11 place-items-center rounded-xl transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6',
                    f.tone,
                  )}
                >
                  <f.icon className="size-5" aria-hidden />
                </span>
                <h3 className="mt-5 text-lg font-semibold">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.text}</p>
              </div>
            </Reveal>
          ))}
        </ul>
      </section>

      <section id="how-it-works" aria-labelledby="steps-title" className="scroll-mt-6 border-y bg-muted/40">
        <div className="mx-auto max-w-6xl px-6 py-20">
          <Reveal>
            <h2 id="steps-title" className="text-center text-3xl font-bold tracking-tight">
              Up and running in minutes
            </h2>
          </Reveal>
          <ol className="mt-12 grid gap-8 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <Reveal as="li" key={s.title} delay={i * 120} className="relative flex gap-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground shadow-[0_8px_20px_-8px_var(--primary)]">
                  {i + 1}
                </span>
                <div>
                  <h3 className="font-semibold">{s.title}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{s.text}</p>
                </div>
              </Reveal>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-24">
        <Reveal className="cta-panel relative overflow-hidden rounded-3xl px-8 py-14 text-center text-white sm:px-14">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Give your team one place to look</h2>
          <p className="mx-auto mt-4 max-w-xl text-white/80">
            Free to start. Bring your team and your repositories, and see what needs attention today.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Button size="lg" variant="secondary" asChild className="group">
              <Link to="/register">
                Create your workspace
                <ArrowRight className="transition-transform group-hover:translate-x-1" />
              </Link>
            </Button>
            <Button size="lg" variant="ghost" asChild className="text-white hover:bg-white/15 hover:text-white">
              <Link to="/login">I already have an account</Link>
            </Button>
          </div>
        </Reveal>
      </section>

      <Footer />
    </div>
  );
}

function Hero() {
  return (
    <section className="hero relative">
      <div className="hero-glow" aria-hidden />
      <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-6 pt-16 pb-20 lg:grid-cols-[1.05fr_1fr] lg:pt-24">
        <div className="stagger-in flex flex-col items-center text-center lg:items-start lg:text-left">
          <Logo size={96} glow motion="lively" intro className="mb-8" />
          <span className="inline-flex items-center gap-2 rounded-full border bg-card/70 px-3 py-1 text-xs font-medium text-muted-foreground backdrop-blur">
            <span className="size-1.5 rounded-full bg-primary" aria-hidden />
            Project management that knows what your code is doing
          </span>
          <h1 className="mt-5 text-4xl font-bold tracking-tight text-balance sm:text-5xl lg:text-6xl">
            Your development team's <span className="text-gradient">intelligence layer</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg text-muted-foreground">
            Know what your team planned, what actually happened, and what needs attention, all in one workspace.
          </p>
          <div className="mt-9 flex flex-wrap justify-center gap-3 lg:justify-start">
            <Button size="lg" asChild className="group shadow-[0_10px_30px_-12px_var(--primary)]">
              <Link to="/register">
                Get started free
                <ArrowRight className="transition-transform group-hover:translate-x-1" />
              </Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <Link to="/app">View dashboard</Link>
            </Button>
          </div>
          <ul className="mt-8 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-muted-foreground lg:justify-start">
            {['Kanban boards', 'GitHub linked', 'Live insights'].map((t) => (
              <li key={t} className="flex items-center gap-1.5">
                <CircleCheck className="size-4 text-primary" aria-hidden /> {t}
              </li>
            ))}
          </ul>
        </div>
        <ProductPreview />
      </div>
    </section>
  );
}

const PREVIEW_COLUMNS: { title: string; dot: string; cards: { key: string; title: string; tag: string; tone: string; who: string }[] }[] = [
  {
    title: 'To Do',
    dot: 'bg-pink-500',
    cards: [
      { key: 'WEB-14', title: 'Testimonials carousel', tag: 'frontend', tone: 'bg-blue-500/10 text-blue-600 dark:text-blue-400', who: 'KR' },
      { key: 'API-3', title: 'Rate limiting per key', tag: 'security', tone: 'bg-rose-500/10 text-rose-600 dark:text-rose-400', who: 'AS' },
    ],
  },
  {
    title: 'In Progress',
    dot: 'bg-amber-500',
    cards: [
      { key: 'WEB-6', title: 'Build the pricing section', tag: 'frontend', tone: 'bg-blue-500/10 text-blue-600 dark:text-blue-400', who: 'NP' },
      { key: 'MOB-1', title: 'Login screen', tag: 'mobile', tone: 'bg-violet-500/10 text-violet-600 dark:text-violet-400', who: 'RK' },
    ],
  },
  {
    title: 'Done',
    dot: 'bg-blue-500',
    cards: [{ key: 'WEB-12', title: 'Set up preview deploys', tag: 'devops', tone: 'bg-amber-500/10 text-amber-700 dark:text-amber-400', who: 'RK' }],
  },
];

/** A decorative, non-interactive mini board with floating activity chips. */
function ProductPreview() {
  return (
    <div className="preview-stage relative mx-auto w-full max-w-xl rise-in" aria-hidden>
      <div className="preview-tilt rounded-3xl border bg-card/80 p-4 shadow-[0_40px_80px_-40px_rgb(23_32_54/0.45)] backdrop-blur">
        <div className="mb-3 flex items-center gap-1.5 px-1">
          <span className="size-2.5 rounded-full bg-rose-400" />
          <span className="size-2.5 rounded-full bg-amber-400" />
          <span className="size-2.5 rounded-full bg-sky-400" />
          <span className="ml-3 text-xs font-semibold text-muted-foreground">Website · Board</span>
        </div>
        <div className="grid grid-cols-3 gap-2.5">
          {PREVIEW_COLUMNS.map((col, ci) => (
            <div key={col.title} className="flex flex-col gap-2 rounded-2xl bg-column p-2">
              <p className="flex items-center gap-1.5 px-1 pt-0.5 text-[11px] font-semibold">
                <span className={cn('size-1.5 rounded-full', col.dot)} /> {col.title}
              </p>
              {col.cards.map((card, i) => (
                <div
                  key={card.key}
                  className="preview-card rounded-xl bg-card p-2 shadow-card"
                  style={{ animationDelay: `${400 + ci * 140 + i * 90}ms` }}
                >
                  <span className={cn('rounded-full px-1.5 py-0.5 text-[9px] font-semibold', card.tone)}>{card.tag}</span>
                  <p className="mt-1.5 text-[11px] leading-snug font-medium">{card.title}</p>
                  <div className="mt-1.5 flex items-center justify-between">
                    <span className="font-mono text-[9px] text-muted-foreground">{card.key}</span>
                    <span className="grid size-4 place-items-center rounded-full bg-primary-soft text-[7px] font-bold text-accent-foreground">
                      {card.who}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className="preview-chip preview-chip-a">
        <span className="grid size-7 place-items-center rounded-full bg-violet-500/15 text-violet-600 dark:text-violet-400">
          <GitMerge className="size-3.5" />
        </span>
        <span>
          <span className="block text-xs font-semibold">PR #42 merged</span>
          <span className="block text-[10px] text-muted-foreground">WEB-12 · Set up preview deploys</span>
        </span>
      </div>
      <div className="preview-chip preview-chip-b">
        <span className="grid size-7 place-items-center rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400">
          <BellRing className="size-3.5" />
        </span>
        <span>
          <span className="block text-xs font-semibold">Neha commented</span>
          <span className="block text-[10px] text-muted-foreground">“Fixed the spacing!”</span>
        </span>
      </div>
      <div className="preview-chip preview-chip-c">
        <span className="text-lg font-bold text-primary tabular-nums">26</span>
        <span className="text-[10px] leading-tight text-muted-foreground">
          tasks done
          <br />
          in 14 days
        </span>
      </div>
    </div>
  );
}

const FOOTER_LINKS: { title: string; links: { label: string; to: string; external?: boolean }[] }[] = [
  {
    title: 'Product',
    links: [
      { label: 'Features', to: '#features' },
      { label: 'How it works', to: '#how-it-works' },
      { label: 'Dashboard', to: '/app' },
    ],
  },
  {
    title: 'Account',
    links: [
      { label: 'Create account', to: '/register' },
      { label: 'Log in', to: '/login' },
      { label: 'Reset your password', to: '/forgot-password' },
    ],
  },
  {
    title: 'Project',
    links: [{ label: 'Source on GitHub', to: 'https://github.com/riteshkichmbare/DevTrack', external: true }],
  },
];

const linkClass = 'text-muted-foreground transition-colors hover:text-foreground';

function FooterLink({ label, to, external }: { label: string; to: string; external?: boolean }) {
  if (external) {
    return (
      <a href={to} target="_blank" rel="noreferrer" className={cn(linkClass, 'inline-flex items-center gap-1')}>
        {label}
        <ArrowUpRight className="size-3.5" aria-hidden />
      </a>
    );
  }
  if (to.startsWith('#')) {
    return (
      <a href={to} className={linkClass}>
        {label}
      </a>
    );
  }
  return (
    <Link to={to} className={linkClass}>
      {label}
    </Link>
  );
}

/** Live API status, as a small pill. */
function StatusPill() {
  const health = useQuery({ queryKey: ['health'], queryFn: () => api<Health>('/health'), retry: false });
  const ok = health.data?.status === 'ok';
  return (
    <span
      className="inline-flex items-center gap-2 rounded-full border bg-card/70 px-3 py-1 text-xs font-medium text-muted-foreground"
      title={health.isError ? 'The API cannot be reached' : undefined}
    >
      <span
        className={cn(
          'size-2 rounded-full',
          health.isLoading
            ? 'bg-muted-foreground/40'
            : ok
              ? 'bg-emerald-500 shadow-[0_0_0_3px_rgb(16_185_129/0.2)]'
              : 'bg-rose-500',
        )}
        aria-hidden
      />
      {health.isLoading ? 'Checking status…' : ok ? 'All systems normal' : 'Service unavailable'}
    </span>
  );
}

/** Light / dark switch, so visitors can pick before they have an account. */
function ThemeSwitch() {
  const { resolvedMode, setTheme } = useTheme();
  const options = [
    { mode: 'light' as const, label: 'Light', icon: Sun },
    { mode: 'dark' as const, label: 'Dark', icon: Moon },
  ];
  return (
    <div role="group" aria-label="Theme" className="inline-flex rounded-full border bg-card/70 p-0.5">
      {options.map(({ mode, label, icon: Icon }) => (
        <button
          key={mode}
          type="button"
          aria-pressed={resolvedMode === mode}
          onClick={() => setTheme({ mode })}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
            resolvedMode === mode ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <Icon className="size-3.5" aria-hidden />
          {label}
        </button>
      ))}
    </div>
  );
}

function Footer() {
  return (
    <footer className="site-footer relative overflow-hidden border-t">
      <div className="relative mx-auto max-w-6xl px-6 pt-16">
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-[1.4fr_repeat(3,1fr)] md:gap-12">
          <div className="col-span-2 flex flex-col items-start gap-4 md:col-span-1">
            <Link to="/" aria-label="DevTrack home">
              <LogoWithName size={36} />
            </Link>
            <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
              Boards, GitHub activity and team insights in one workspace, so everyone can see what needs attention
              today.
            </p>
            <StatusPill />
          </div>

          {FOOTER_LINKS.map((group) => (
            <nav key={group.title} aria-label={group.title}>
              <h2 className="text-sm font-semibold">{group.title}</h2>
              <ul className="mt-4 flex flex-col gap-3 text-sm">
                {group.links.map((link) => (
                  <li key={link.label}>
                    <FooterLink {...link} />
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="mt-14 flex flex-col-reverse items-center justify-between gap-4 border-t pt-6 text-sm text-muted-foreground sm:flex-row">
          <p>© {new Date().getFullYear()} DevTrack. Built for development teams.</p>
          <ThemeSwitch />
        </div>
      </div>

      {/* The oversized wordmark the page signs off with. */}
      <p
        aria-hidden
        className="footer-wordmark pointer-events-none mt-6 text-center leading-[0.78] font-bold tracking-tighter select-none"
      >
        DevTrack
      </p>
    </footer>
  );
}

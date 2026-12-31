import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowUpRight,
  BellRing,
  ChartPie,
  CircleDashed,
  GitMerge,
  GitPullRequestArrow,
  LayoutDashboard,
  Megaphone,
  MessageSquare,
  Moon,
  SquareKanban,
  Sun,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { LogoWithName } from '@/components/Logo';
import { PriorityIcon } from '@/components/board/PriorityIcon';
import { useTheme } from '@/hooks/useTheme';
import { api } from '@/services/api';
import { cn } from '@/lib/utils';
import type { TaskPriority } from '@/types/task';

type Health = { status: string; database: string };

const FEATURES: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: SquareKanban,
    title: 'Boards that keep up',
    text: 'Drag tasks from Backlog to Done, filter by person, priority or label, and open any task without losing your place.',
  },
  {
    icon: GitPullRequestArrow,
    title: 'Linked to GitHub',
    text: 'Pull requests that mention a task key are linked to it, and the team hears when they merge or need changes.',
  },
  {
    icon: ChartPie,
    title: 'Insights at a glance',
    text: 'Project progress, workload per person, tasks by status and two weeks of finished work, updated as the team moves.',
  },
  {
    icon: BellRing,
    title: 'Notified, not nagged',
    text: 'In-app notifications for assignments, comments and reviews, with email only for what each person turns on.',
  },
  {
    icon: Megaphone,
    title: 'Announcements',
    text: 'Send one message to the whole organization or just a project team, in the app and by email.',
  },
  {
    icon: UsersRound,
    title: 'Teams and roles',
    text: 'Owners, admins, project managers and developers, with email invitations and a lead for every project.',
  },
];

const STEPS = [
  { title: 'Create your organization', text: 'Invite your team by email and give everyone the right role.' },
  { title: 'Plan on a board', text: 'Add projects and tasks, with owners, priorities and due dates.' },
  { title: 'Connect GitHub', text: 'Mention a task key in a pull request, and progress shows up on its own.' },
];

export function LandingPage() {
  return (
    <div className="overflow-x-clip">
      <Hero />

      <section id="features" aria-labelledby="features-title" className="mx-auto max-w-6xl scroll-mt-16 px-6 py-24">
        <div className="max-w-xl">
          <h2 id="features-title" className="text-[2rem] leading-tight font-semibold tracking-[-0.03em]">
            Plan the work, follow the code, see the whole picture
          </h2>
          <p className="mt-3 text-muted-foreground">
            Everything a development team checks during the day, in one place instead of five tabs.
          </p>
        </div>
        <ul className="mt-12 grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <li key={f.title} className="flex flex-col gap-2 bg-background p-6">
              <f.icon className="size-4 text-muted-foreground" aria-hidden />
              <h3 className="mt-2 font-medium">{f.title}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{f.text}</p>
            </li>
          ))}
        </ul>
      </section>

      <GitHubSection />

      <section id="how-it-works" aria-labelledby="steps-title" className="mx-auto max-w-6xl scroll-mt-16 px-6 py-24">
        <h2 id="steps-title" className="text-[2rem] leading-tight font-semibold tracking-[-0.03em]">
          Set up in an afternoon
        </h2>
        <ol className="mt-10 grid gap-8 border-t pt-8 md:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step.title} className="flex flex-col gap-2">
              <span className="text-sm text-muted-foreground tabular-nums">{i + 1}</span>
              <h3 className="font-medium">{step.title}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="border-t">
        <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-6 py-24 md:flex-row md:items-end md:justify-between">
          <div className="max-w-xl">
            <h2 className="text-[2rem] leading-tight font-semibold tracking-[-0.03em]">Give your team one place to look</h2>
            <p className="mt-3 text-muted-foreground">Free to start. Bring your team and your repositories.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="lg" asChild>
              <Link to="/register">Create your workspace</Link>
            </Button>
            <Button size="lg" variant="outline" asChild>
              <Link to="/login">Log in</Link>
            </Button>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}

function Hero() {
  return (
    <section className="relative">
      <div className="mx-auto max-w-6xl px-6 pt-20 sm:pt-28">
        <h1 className="max-w-3xl text-[2.6rem] leading-[1.05] font-semibold tracking-[-0.045em] text-balance sm:text-[3.9rem]">
          Project tracking that knows what your code is doing
        </h1>
        <p className="mt-6 max-w-xl text-[1.05rem] leading-relaxed text-muted-foreground">
          Boards, GitHub pull requests and team insights in one workspace, so everyone can see what was planned,
          what shipped and what is stuck.
        </p>
        <div className="mt-8 flex flex-wrap gap-2">
          <Button size="lg" asChild>
            <Link to="/register">Create your workspace</Link>
          </Button>
          <Button size="lg" variant="outline" asChild>
            <Link to="/app">Open the dashboard</Link>
          </Button>
        </div>
      </div>
      <div className="mx-auto mt-16 max-w-6xl px-3 sm:px-6">
        <HeroBoard />
      </div>
    </section>
  );
}

type MockCard = { key: string; title: string; priority: TaskPriority; label: string; dot: string; who: string; due?: string; comments?: number; pr?: boolean };

const BOARD: { title: string; dot: string; cards: MockCard[] }[] = [
  {
    title: 'To Do',
    dot: 'bg-[var(--status-todo)]',
    cards: [
      { key: 'WEB-14', title: 'Testimonials carousel', priority: 'medium', label: 'frontend', dot: 'bg-blue-500', who: 'KR', due: '7 Jan' },
      { key: 'API-3', title: 'Rate limiting per API key', priority: 'urgent', label: 'security', dot: 'bg-rose-500', who: 'AS', due: '2 Jan' },
      { key: 'WEB-18', title: 'Cookie consent banner', priority: 'low', label: 'legal', dot: 'bg-violet-500', who: 'NP' },
    ],
  },
  {
    title: 'In Progress',
    dot: 'bg-[var(--status-in_progress)]',
    cards: [
      { key: 'WEB-6', title: 'Build the pricing section', priority: 'high', label: 'frontend', dot: 'bg-blue-500', who: 'NP', comments: 3, pr: true },
      { key: 'MOB-1', title: 'Login screen with biometrics', priority: 'high', label: 'mobile', dot: 'bg-emerald-500', who: 'RK', due: '5 Jan' },
    ],
  },
  {
    title: 'In Review',
    dot: 'bg-[var(--status-in_review)]',
    cards: [
      { key: 'API-9', title: 'Webhook retries with backoff', priority: 'medium', label: 'backend', dot: 'bg-amber-500', who: 'SD', comments: 1, pr: true },
      { key: 'DS-4', title: 'Button and input tokens', priority: 'low', label: 'design', dot: 'bg-pink-500', who: 'PM' },
    ],
  },
  {
    title: 'Done',
    dot: 'bg-[var(--status-completed)]',
    cards: [
      { key: 'WEB-12', title: 'Set up preview deploys', priority: 'medium', label: 'devops', dot: 'bg-cyan-500', who: 'RK', pr: true },
      { key: 'API-2', title: 'Pagination on list endpoints', priority: 'low', label: 'backend', dot: 'bg-amber-500', who: 'AS' },
    ],
  },
];

/** A still picture of the product: the board as it really looks, inside a window frame. Decorative. */
function HeroBoard() {
  return (
    <div
      aria-hidden
      className="relative overflow-hidden rounded-xl border bg-background shadow-[0_30px_80px_-30px_rgb(0_0_0/0.5)] [mask-image:linear-gradient(to_bottom,black_70%,transparent)]"
    >
      <div className="flex h-[30rem] text-left">
        <div className="hidden w-48 shrink-0 flex-col gap-3 border-r bg-sidebar p-3 md:flex">
          <div className="flex items-center gap-2 px-1.5 text-sm font-medium">
            <span className="grid size-4 place-items-center rounded-[3px] bg-primary text-[9px] font-semibold text-primary-foreground">A</span>
            Acme Labs
          </div>
          <div className="flex flex-col gap-px text-[13px] text-muted-foreground">
            {[
              { icon: LayoutDashboard, label: 'Dashboard' },
              { icon: SquareKanban, label: 'Projects' },
              { icon: UsersRound, label: 'Members' },
            ].map(({ icon: Icon, label }) => (
              <span key={label} className="flex h-7 items-center gap-2 rounded-md px-1.5">
                <Icon className="size-3.5" />
                {label}
              </span>
            ))}
          </div>
          <div className="flex flex-col gap-px text-[13px] text-muted-foreground">
            <span className="px-1.5 pb-1 text-[11px]">Boards</span>
            {[
              { name: 'API Platform', dot: 'bg-emerald-500' },
              { name: 'Mobile App', dot: 'bg-sky-500' },
              { name: 'Website', dot: 'bg-orange-500', active: true },
            ].map((b) => (
              <span key={b.name} className={cn('flex h-7 items-center gap-2 rounded-md px-1.5', b.active && 'bg-sidebar-accent text-foreground')}>
                <span className={cn('size-2 rounded-[3px]', b.dot)} />
                {b.name}
              </span>
            ))}
          </div>
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-11 items-center gap-2 border-b px-4 text-[13px]">
            <span className="font-medium">Website</span>
            <span className="rounded-sm border px-1 text-[10px] text-muted-foreground">WEB</span>
            <span className="ml-auto flex items-center gap-1.5 text-muted-foreground">
              <span className="rounded-md border px-2 py-0.5">Anyone</span>
              <span className="rounded-md border px-2 py-0.5">Any priority</span>
            </span>
          </div>
          <div className="grid flex-1 grid-cols-2 gap-2 overflow-hidden p-2 lg:grid-cols-4">
            {BOARD.map((col, ci) => (
              <div key={col.title} className={cn('flex flex-col gap-1.5 rounded-lg bg-column p-1.5', ci > 1 && 'hidden lg:flex')}>
                <p className="flex items-center gap-2 px-1.5 pt-1 pb-0.5 text-[13px] font-medium">
                  <span className={cn('size-2 rounded-full', col.dot)} />
                  {col.title}
                  <span className="font-normal text-muted-foreground">{col.cards.length}</span>
                </p>
                {col.cards.map((card) => (
                  <MockTaskCard key={card.key} card={card} />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function MockTaskCard({ card }: { card: MockCard }) {
  return (
    <div className="flex flex-col gap-2 rounded-md border bg-card px-2.5 py-2">
      <div className="flex items-center text-[11px] text-muted-foreground">
        <span className="tabular-nums">{card.key}</span>
        <span className="ml-auto grid size-4 place-items-center rounded-full bg-muted text-[7.5px] font-medium text-foreground">{card.who}</span>
      </div>
      <p className="text-[13px] leading-snug font-medium">{card.title}</p>
      <div className="flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">
        <span className="grid size-[18px] place-items-center rounded border">
          <PriorityIcon priority={card.priority} className="size-3" />
        </span>
        <span className="flex h-[18px] items-center gap-1 rounded border px-1">
          <span className={cn('size-1.5 rounded-full', card.dot)} />
          {card.label}
        </span>
        {card.due && <span className="flex h-[18px] items-center rounded border px-1">{card.due}</span>}
        {card.pr && <GitPullRequestArrow className="ml-0.5 size-3" />}
        {card.comments ? (
          <span className="flex items-center gap-0.5">
            <MessageSquare className="size-3" />
            {card.comments}
          </span>
        ) : null}
      </div>
    </div>
  );
}

const ACTIVITY: { icon: LucideIcon; tone: string; text: string; meta: string }[] = [
  { icon: GitMerge, tone: 'text-violet-500', text: 'Pull request #42 merged', meta: 'WEB-12 Set up preview deploys moved to Done' },
  { icon: GitPullRequestArrow, tone: 'text-emerald-500', text: 'Pull request #45 opened', meta: 'WEB-6 Build the pricing section' },
  { icon: CircleDashed, tone: 'text-amber-500', text: 'Changes requested on #41', meta: 'API-9 Webhook retries with backoff' },
  { icon: MessageSquare, tone: 'text-muted-foreground', text: 'Neha commented', meta: 'WEB-6 "Pricing toggle is in, ready for a look."' },
];

/** What linking GitHub looks like from a task's point of view. */
function GitHubSection() {
  return (
    <section aria-labelledby="github-title" className="border-y bg-sidebar">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 py-24 lg:grid-cols-2">
        <div className="max-w-md">
          <h2 id="github-title" className="text-[2rem] leading-tight font-semibold tracking-[-0.03em]">
            Your pull requests update the board
          </h2>
          <p className="mt-3 leading-relaxed text-muted-foreground">
            Write the task key in a branch, a commit or a pull request title. DevTrack links it to the task, and the
            people on it hear when it is opened, reviewed and merged.
          </p>
          <p className="mt-5 text-sm text-muted-foreground">
            For example: <code className="rounded border bg-background px-1.5 py-0.5 text-foreground">WEB-12 Set up preview deploys</code>
          </p>
        </div>
        <ul aria-label="Example activity" className="divide-y overflow-hidden rounded-xl border bg-background">
          {ACTIVITY.map((a) => (
            <li key={a.text} className="flex items-start gap-3 px-4 py-3.5">
              <a.icon className={cn('mt-0.5 size-4 shrink-0', a.tone)} aria-hidden />
              <div className="min-w-0">
                <p className="text-sm font-medium">{a.text}</p>
                <p className="truncate text-sm text-muted-foreground">{a.meta}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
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
      className="inline-flex items-center gap-2 text-xs text-muted-foreground"
      title={health.isError ? 'The API cannot be reached' : undefined}
    >
      <span
        className={cn(
          'size-2 rounded-full',
          health.isLoading
            ? 'bg-muted-foreground/40'
            : ok
              ? 'bg-emerald-500'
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
    <div role="group" aria-label="Theme" className="inline-flex rounded-md border p-0.5">
      {options.map(({ mode, label, icon: Icon }) => (
        <button
          key={mode}
          type="button"
          aria-pressed={resolvedMode === mode}
          onClick={() => setTheme({ mode })}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-[4px] px-2.5 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
            resolvedMode === mode ? 'bg-accent text-foreground' : 'text-muted-foreground hover:text-foreground',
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
    <footer className="border-t">
      <div className="mx-auto max-w-6xl px-6 py-14">
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-[1.4fr_repeat(3,1fr)] md:gap-12">
          <div className="col-span-2 flex flex-col items-start gap-4 md:col-span-1">
            <Link to="/" aria-label="DevTrack home">
              <LogoWithName size={24} />
            </Link>
            <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
              Boards, GitHub activity and team insights for development teams.
            </p>
            <StatusPill />
          </div>

          {FOOTER_LINKS.map((group) => (
            <nav key={group.title} aria-label={group.title}>
              <h2 className="text-sm font-medium">{group.title}</h2>
              <ul className="mt-3 flex flex-col gap-2.5 text-sm">
                {group.links.map((link) => (
                  <li key={link.label}>
                    <FooterLink {...link} />
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="mt-12 flex flex-col-reverse items-center justify-between gap-4 border-t pt-6 text-sm text-muted-foreground sm:flex-row">
          <p>© {new Date().getFullYear()} DevTrack</p>
          <ThemeSwitch />
        </div>
      </div>
    </footer>
  );
}

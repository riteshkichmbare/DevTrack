import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { GitPullRequestArrow, LayoutDashboard, MessageSquare, SquareKanban, UsersRound } from 'lucide-react';
import { PriorityIcon } from '@/components/board/PriorityIcon';
import { prefersReducedMotion } from '@/lib/motion';
import { cn } from '@/lib/utils';
import type { TaskPriority } from '@/types/task';
import { useInView } from './inView';

type MockCard = {
  id: string;
  title: string;
  priority: TaskPriority;
  label: string;
  dot: string;
  who: string;
  due?: string;
  comments?: number;
  pr?: boolean;
};

const PEOPLE: Record<string, string> = { KR: 'Kabir', AS: 'Arjun', NP: 'Neha', RK: 'Ritesh', SD: 'Shreya', PM: 'Priya' };

const COLUMNS = [
  { title: 'To Do', dot: 'bg-[var(--status-todo)]' },
  { title: 'In Progress', dot: 'bg-[var(--status-in_progress)]' },
  { title: 'In Review', dot: 'bg-[var(--status-in_review)]' },
  { title: 'Done', dot: 'bg-[var(--status-completed)]' },
] as const;

const START: MockCard[][] = [
  [
    { id: 'WEB-14', title: 'Testimonials carousel', priority: 'medium', label: 'frontend', dot: 'bg-blue-500', who: 'KR', due: '7 Jan' },
    { id: 'API-3', title: 'Rate limiting per API key', priority: 'urgent', label: 'security', dot: 'bg-rose-500', who: 'AS', due: '2 Jan' },
    { id: 'WEB-18', title: 'Cookie consent banner', priority: 'low', label: 'legal', dot: 'bg-violet-500', who: 'NP' },
  ],
  [
    { id: 'WEB-6', title: 'Build the pricing section', priority: 'high', label: 'frontend', dot: 'bg-blue-500', who: 'NP', comments: 3, pr: true },
    { id: 'MOB-1', title: 'Login screen with biometrics', priority: 'high', label: 'mobile', dot: 'bg-emerald-500', who: 'RK', due: '5 Jan' },
  ],
  [
    { id: 'API-9', title: 'Webhook retries with backoff', priority: 'medium', label: 'backend', dot: 'bg-amber-500', who: 'SD', comments: 1, pr: true },
    { id: 'DS-4', title: 'Button and input tokens', priority: 'low', label: 'design', dot: 'bg-pink-500', who: 'PM' },
  ],
  [
    { id: 'WEB-12', title: 'Set up preview deploys', priority: 'medium', label: 'devops', dot: 'bg-cyan-500', who: 'RK', pr: true },
    { id: 'API-2', title: 'Pagination on list endpoints', priority: 'low', label: 'backend', dot: 'bg-amber-500', who: 'AS' },
  ],
];

/** New work that arrives in To Do as finished work leaves Done, so the board never runs dry. */
const INCOMING: Omit<MockCard, 'id'>[] = [
  { title: 'Dark mode for emails', priority: 'medium', label: 'design', dot: 'bg-pink-500', who: 'PM' },
  { title: 'Search by task key', priority: 'high', label: 'backend', dot: 'bg-amber-500', who: 'AS', due: '9 Jan' },
  { title: 'Onboarding checklist', priority: 'low', label: 'frontend', dot: 'bg-blue-500', who: 'KR' },
  { title: 'Crash on slow networks', priority: 'urgent', label: 'mobile', dot: 'bg-emerald-500', who: 'RK', due: '3 Jan' },
  { title: 'Invite links that expire', priority: 'medium', label: 'security', dot: 'bg-rose-500', who: 'SD' },
];

/** Which column hands a card on, in turn: review to done, progress to review, to-do to progress. */
const ORDER = [2, 1, 0];
const TICK_MS = 2600;

type Toast = { n: number; who: string; text: string };

/** A still-looking window that is quietly alive: the board as it really looks, with a team at work. */
export function HeroBoard() {
  const [columns, setColumns] = useState(START);
  const [moved, setMoved] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [frameRef, visible] = useInView<HTMLDivElement>({ rootMargin: '0px', once: false });
  const columnsRef = useRef(START);
  const step = useRef(0);
  const nextNumber = useRef(19);

  // Move one card along every few seconds while the board is on screen.
  useEffect(() => {
    if (!visible || prefersReducedMotion()) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const cols = columnsRef.current;
      const from = ORDER[step.current % ORDER.length]!;
      step.current += 1;
      const card = cols[from]![0];
      if (!card) return;
      const next = cols.map((c) => [...c]);
      next[from]!.shift();
      next[from + 1]!.unshift(card);
      if (next[3]!.length > 3) next[3]!.pop();
      if (next[0]!.length < 2) {
        const incoming = INCOMING[nextNumber.current % INCOMING.length]!;
        next[0]!.push({ ...incoming, id: `WEB-${nextNumber.current++}` });
      }
      columnsRef.current = next;
      setColumns(next);
      setMoved(card.id);
      setToast((t) => ({ n: (t?.n ?? 0) + 1, who: card.who, text: `moved ${card.id} to ${COLUMNS[from + 1]!.title}` }));
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [visible]);

  // FLIP: each card glides from where it was to where it is now.
  const nodes = useRef(new Map<string, HTMLElement>());
  const rects = useRef(new Map<string, { x: number; y: number }>());
  useLayoutEffect(() => {
    // Layout offsets (not screen rects), so the 3D tilt of the hero never counts as movement.
    nodes.current.forEach((el, id) => {
      const now = { x: el.offsetLeft, y: el.offsetTop };
      const before = rects.current.get(id);
      if (before && (before.x !== now.x || before.y !== now.y) && !prefersReducedMotion()) {
        el.animate([{ transform: `translate(${before.x - now.x}px, ${before.y - now.y}px)` }, { transform: 'none' }], {
          duration: 650,
          easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
        });
      }
      rects.current.set(id, now);
    });
  }, [columns]);

  const track = (id: string) => (el: HTMLElement | null) => {
    if (el) nodes.current.set(id, el);
    else {
      nodes.current.delete(id);
      rects.current.delete(id);
    }
  };

  return (
    <div ref={frameRef} aria-hidden className="lp-frame relative overflow-hidden rounded-xl border bg-background text-left select-none shadow-[0_40px_120px_-40px_rgb(0_0_0/0.6)]">
      <div className="flex h-[32rem]">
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
          <div className="flex h-11 shrink-0 items-center gap-2 border-b px-4 text-[13px]">
            <span className="font-medium">Website</span>
            <span className="rounded-sm border px-1 text-[10px] text-muted-foreground">WEB</span>
            <span className="ml-auto hidden items-center gap-1.5 text-muted-foreground sm:flex">
              <span className="rounded-md border px-2 py-0.5">Anyone</span>
              <span className="rounded-md border px-2 py-0.5">Any priority</span>
            </span>
          </div>
          <div className="grid flex-1 grid-cols-2 gap-2 overflow-hidden p-2 lg:grid-cols-4">
            {COLUMNS.map((col, ci) => (
              <div key={col.title} className={cn('flex flex-col gap-1.5 rounded-lg bg-column p-1.5', ci > 1 && 'hidden lg:flex')}>
                <p className="flex items-center gap-2 px-1.5 pt-1 pb-0.5 text-[13px] font-medium">
                  <span className={cn('size-2 rounded-full', col.dot)} />
                  {col.title}
                  <span className="font-normal text-muted-foreground tabular-nums">{columns[ci]!.length}</span>
                </p>
                {columns[ci]!.map((card) => (
                  <div key={card.id} ref={track(card.id)} className={cn(nodes.current.has(card.id) ? undefined : 'lp-card-enter')}>
                    <MockTaskCard card={card} highlight={moved === card.id} />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>

      {toast && (
        <div key={toast.n} className="lp-toast absolute right-4 bottom-4 flex items-center gap-2.5 rounded-lg border bg-popover/95 px-3 py-2 text-xs shadow-xl backdrop-blur">
          <span className="grid size-5 place-items-center rounded-full bg-muted text-[8px] font-medium">{toast.who}</span>
          <span>
            <span className="font-medium">{PEOPLE[toast.who]}</span> <span className="text-muted-foreground">{toast.text}</span>
          </span>
        </div>
      )}
    </div>
  );
}

function MockTaskCard({ card, highlight }: { card: MockCard; highlight: boolean }) {
  return (
    <div className={cn('flex flex-col gap-2 rounded-md border bg-card px-2.5 py-2 transition-[border-color,box-shadow] duration-1000', highlight && 'lp-moved')}>
      <div className="flex items-center text-[11px] text-muted-foreground">
        <span className="tabular-nums">{card.id}</span>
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

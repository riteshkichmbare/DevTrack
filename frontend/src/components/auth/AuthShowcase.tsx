import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import {
  ChartPie,
  GitMerge,
  GitPullRequestArrow,
  MessageSquare,
  MousePointerClick,
  Play,
  Plus,
  SquareKanban,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuthPreview } from './authPreview';

type Variant = 'login' | 'register';

const COPY: Record<Variant, { title: string; text: string; points: { icon: LucideIcon; title: string; text: string }[] }> = {
  login: {
    title: 'Pick up right where your team left off.',
    text: 'Your boards, pull requests and progress are waiting, exactly as the team left them.',
    points: [
      { icon: SquareKanban, title: 'Boards', text: 'Backlog to Done' },
      { icon: GitPullRequestArrow, title: 'GitHub', text: 'PRs on every task' },
      { icon: ChartPie, title: 'Insights', text: 'Progress at a glance' },
    ],
  },
  register: {
    title: 'Give your team one place to plan and ship.',
    text: 'Create your organization, invite your team and see what needs attention today.',
    points: [
      { icon: UsersRound, title: 'Invite your team', text: 'By email, with roles' },
      { icon: SquareKanban, title: 'Plan on boards', text: 'Drag work to Done' },
      { icon: GitPullRequestArrow, title: 'Connect GitHub', text: 'PRs linked to tasks' },
    ],
  },
};

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The brand panel beside the auth forms: shades of the accent colour, a light that follows the
 * pointer, and a live board that plays a short story and can be clicked.
 */
export function AuthShowcase({ variant }: { variant: Variant }) {
  const copy = COPY[variant];
  const panelRef = useRef<HTMLElement>(null);
  const tiltRef = useRef<HTMLDivElement>(null);

  // The spotlight and the tilt are written straight to the DOM (no re-render on every mouse move).
  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    const panel = panelRef.current;
    if (!panel) return;
    const box = panel.getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width;
    const y = (e.clientY - box.top) / box.height;
    panel.style.setProperty('--mx', `${x * 100}%`);
    panel.style.setProperty('--my', `${y * 100}%`);
    if (tiltRef.current && !reducedMotion()) {
      tiltRef.current.style.transform = `perspective(1100px) rotateX(${(0.5 - y) * 6}deg) rotateY(${(x - 0.5) * 8}deg)`;
    }
  };
  const onPointerLeave = () => {
    if (tiltRef.current) tiltRef.current.style.transform = '';
  };

  return (
    <aside
      ref={panelRef}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      className="auth-panel relative m-3 hidden overflow-hidden rounded-3xl text-white lg:sticky lg:top-3 lg:flex lg:h-[calc(100svh-1.5rem)] lg:flex-col lg:self-start lg:p-10 xl:p-14"
    >
      <div className="auth-panel-grid" aria-hidden />
      <div className="auth-spotlight" aria-hidden />

      <div key={variant} className="page-enter relative z-10 max-w-md">
        <h2 className="text-[2.1rem] leading-[1.15] font-semibold text-balance xl:text-[2.5rem] [@media(max-height:760px)]:text-[1.9rem]">{copy.title}</h2>
        <p className="mt-4 text-[1.02rem] leading-relaxed text-white/72">{copy.text}</p>
      </div>

      <div className="relative z-10 flex min-h-0 flex-1 items-center justify-center py-12 [@media(max-height:760px)]:pt-14 [@media(max-height:760px)]:pb-10">
        <div ref={tiltRef} className="auth-tilt w-full max-w-[480px]">
          <LiveBoard variant={variant} />
        </div>
      </div>

      {/* Short screens: skip these so the board keeps its room. */}
      <ul key={`${variant}-points`} className="stagger-in relative z-10 grid grid-cols-3 gap-3 [@media(max-height:760px)]:hidden">
        {copy.points.map((pt) => (
          <li key={pt.title} className="auth-point rounded-xl bg-white/[0.07] p-3.5 ring-1 ring-white/10">
            <pt.icon className="size-4 text-white/85" aria-hidden />
            <p className="mt-2.5 text-sm font-medium">{pt.title}</p>
            <p className="mt-0.5 text-xs text-white/60">{pt.text}</p>
          </li>
        ))}
      </ul>
    </aside>
  );
}

// ------------------------------------------------------------------ the live board

type Status = 'todo' | 'in_progress' | 'completed';
type Card = { key: string; title: string; who: string; status: Status; pr?: boolean; you?: boolean };
type Toast = { id: number; icon: LucideIcon; tone: string; title: string; text: string };

const COLUMNS: { status: Status; title: string }[] = [
  { status: 'todo', title: 'To do' },
  { status: 'in_progress', title: 'In progress' },
  { status: 'completed', title: 'Done' },
];
const NEXT: Record<Status, Status> = { todo: 'in_progress', in_progress: 'completed', completed: 'completed' };
const LABEL: Record<Status, string> = { todo: 'To do', in_progress: 'In progress', completed: 'Done' };

const START: Card[] = [
  { key: 'WEB-14', title: 'Testimonials carousel', who: 'KR', status: 'todo' },
  { key: 'API-3', title: 'Rate limit per key', who: 'AS', status: 'todo' },
  { key: 'MOB-1', title: 'Login screen', who: 'RK', status: 'todo' },
  { key: 'WEB-6', title: 'Pricing section', who: 'NP', status: 'in_progress', pr: true },
  { key: 'WEB-12', title: 'Preview deploys', who: 'SD', status: 'completed' },
];
/** Finished and total tasks in the whole project (the board shows only a few of them). */
const START_DONE = 17;
const START_TOTAL = 25;

const move = (cards: Card[], key: string, status: Status) => {
  const card = cards.find((c) => c.key === key);
  if (!card) return cards;
  // A moved card goes to the top of its new column.
  return [{ ...card, status }, ...cards.filter((c) => c.key !== key)];
};

/** The story the board plays, one step every few seconds. */
const STORY: { apply: (cards: Card[]) => Card[]; toast: Omit<Toast, 'id'> }[] = [
  {
    apply: (c) => move(c, 'MOB-1', 'in_progress'),
    toast: { icon: Play, tone: 'in_progress', title: 'RK started MOB-1', text: 'Login screen is in progress' },
  },
  {
    apply: (c) => move(c, 'WEB-6', 'completed'),
    toast: { icon: GitMerge, tone: 'completed', title: 'PR #43 merged', text: 'WEB-6 moved to Done' },
  },
  {
    apply: (c) => [{ key: 'WEB-15', title: 'Dark mode polish', who: 'AS', status: 'todo' }, ...c],
    toast: { icon: Plus, tone: 'in_review', title: 'New task WEB-15', text: 'Dark mode polish' },
  },
  {
    apply: (c) => move(c, 'API-3', 'in_progress'),
    toast: { icon: MessageSquare, tone: 'backlog', title: 'Comment on API-3', text: '“Looks good, starting now.”' },
  },
  {
    apply: (c) => move(c, 'MOB-1', 'completed'),
    toast: { icon: GitMerge, tone: 'completed', title: 'PR #44 merged', text: 'MOB-1 moved to Done' },
  },
];

const STEP_MS = 2800;
const PAUSE_AFTER_CLICK_MS = 7000;

function initials(first: string, last: string) {
  return `${first.trim().charAt(0)}${last.trim().charAt(0)}`.toUpperCase();
}

function LiveBoard({ variant }: { variant: Variant }) {
  const { preview } = useAuthPreview();
  const [cards, setCards] = useState<Card[]>(START);
  const cardsRef = useRef<Card[]>(START); // the latest cards, for counting changes outside render
  const [done, setDone] = useState(START_DONE);
  const [total, setTotal] = useState(START_TOTAL);
  const [toast, setToast] = useState<Toast>({ id: 0, ...STORY[1]!.toast, title: 'PR #42 merged', text: 'WEB-12 moved to Done' });
  const [fading, setFading] = useState(false);
  const step = useRef(0);
  const hovering = useRef(false);
  const pausedUntil = useRef(0);
  const boardRef = useRef<HTMLDivElement>(null);
  useFlip(boardRef, cards);

  const showToast = (t: Omit<Toast, 'id'>) => setToast((prev) => ({ ...t, id: prev.id + 1 }));

  /** Puts a new board on screen and keeps the done / total counts in step with it. */
  const commit = useCallback((next: Card[]) => {
    const prev = cardsRef.current;
    const doneOf = (list: Card[]) => list.filter((c) => c.status === 'completed').length;
    const doneDelta = doneOf(next) - doneOf(prev);
    const added = next.length - prev.length;
    cardsRef.current = next;
    setCards(next);
    if (doneDelta) setDone((d) => d + doneDelta);
    if (added > 0) setTotal((t) => t + added);
  }, []);

  const advance = useCallback(() => {
    if (step.current >= STORY.length) {
      // End of the story: fade out, start again.
      setFading(true);
      window.setTimeout(() => {
        step.current = 0;
        cardsRef.current = START;
        setCards(START);
        setDone(START_DONE);
        setTotal(START_TOTAL);
        setFading(false);
      }, 450);
      return;
    }
    const s = STORY[step.current]!;
    step.current += 1;
    commit(s.apply(cardsRef.current));
    setToast((prev) => ({ ...s.toast, id: prev.id + 1 }));
  }, [commit]);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (hovering.current || document.hidden || Date.now() < pausedUntil.current) return;
      advance();
    }, STEP_MS);
    return () => window.clearInterval(id);
  }, [advance]);

  /** Clicking a card moves it one column to the right. */
  const onCardClick = (card: Card) => {
    pausedUntil.current = Date.now() + PAUSE_AFTER_CLICK_MS;
    if (card.status === 'completed') {
      showToast({ icon: MousePointerClick, tone: 'completed', title: `${card.key} is already done`, text: 'Try a card in To do' });
      return;
    }
    const to = NEXT[card.status];
    commit(move(cardsRef.current, card.key, to));
    showToast({ icon: MousePointerClick, tone: to, title: `You moved ${card.key}`, text: `${card.title} is now ${LABEL[to]}` });
  };

  // Sign-up: the board belongs to the organization being typed, with a card assigned to "you".
  const orgName = preview.organizationName.trim();
  const you = initials(preview.firstName, preview.lastName);
  const shown: Card[] =
    variant === 'register'
      ? [{ key: 'YOU-1', title: 'Invite your team', who: you || 'You', status: 'todo', you: true }, ...cards]
      : cards;

  const percent = Math.round((done / total) * 100);

  return (
    <div
      className="relative"
      onPointerEnter={() => (hovering.current = true)}
      onPointerLeave={() => (hovering.current = false)}
    >
      <div className={cn('auth-scene-card rounded-2xl p-3.5 shadow-[0_30px_60px_-30px_rgb(0_0_0/0.55)] transition-opacity duration-400', fading && 'opacity-0')}>
        <div className="mb-3 flex items-center justify-between gap-3 px-1">
          {variant === 'register' ? (
            <span className="flex min-w-0 items-center gap-2">
              <span key={orgName.charAt(0)} className="auth-pop grid size-6 shrink-0 place-items-center rounded-md bg-[var(--scene-avatar)] text-[11px] font-bold text-[var(--scene-avatar-text)]">
                {orgName.charAt(0).toUpperCase() || '?'}
              </span>
              <span className="truncate text-xs font-semibold">{orgName || 'Your organization'}</span>
              <span className="auth-scene-muted shrink-0 text-[10px]">/ Website</span>
            </span>
          ) : (
            <span className="text-xs font-semibold">Website board</span>
          )}
          <span className="auth-scene-muted flex shrink-0 items-center gap-1 text-[10px]">
            <span className="auth-live-dot size-1.5 rounded-full bg-[var(--status-completed)]" /> Live
          </span>
        </div>

        {/* The columns are not positioned, so this grid is each card's offsetParent (see useFlip). */}
        <div ref={boardRef} className="relative grid grid-cols-3 gap-2">
          {COLUMNS.map((col) => (
            <div key={col.status} className="auth-scene-column flex min-h-[190px] flex-col gap-2 rounded-xl p-2">
              <p className="flex items-center justify-between px-0.5 text-[10px] font-semibold">
                <span className="flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full" style={{ background: `var(--status-${col.status})` }} />
                  {col.title}
                </span>
                <span className="auth-scene-muted tabular-nums">{shown.filter((c) => c.status === col.status).length}</span>
              </p>
              {shown
                .filter((c) => c.status === col.status)
                .map((card) => (
                  <div
                    key={card.key}
                    data-flip={card.key}
                    onClick={card.you ? undefined : () => onCardClick(card)}
                    className={cn(
                      'auth-scene-card auth-card relative overflow-hidden rounded-lg py-2 pr-2 pl-2.5 ring-1 ring-black/[0.05]',
                      !card.you && 'cursor-pointer',
                      card.you && 'ring-2 ring-[var(--scene-avatar-text)]/40',
                    )}
                  >
                    <span className="absolute inset-y-0 left-0 w-[3px]" style={{ background: `var(--status-${card.status})` }} />
                    <p className="text-[10.5px] leading-snug font-medium">{card.title}</p>
                    <div className="mt-1.5 flex items-center justify-between">
                      <span className="auth-scene-muted font-mono text-[9px]">{card.you ? 'Just now' : card.key}</span>
                      <span className="flex items-center gap-1">
                        {card.pr && card.status !== 'completed' && (
                          <span className="rounded bg-[var(--status-backlog)]/15 px-1 text-[8.5px] font-semibold text-[var(--status-backlog)]">PR</span>
                        )}
                        <span
                          key={card.who}
                          className={cn(
                            'auth-scene-avatar grid h-4 min-w-4 place-items-center rounded-full px-1 text-[7px] font-bold',
                            card.you && 'auth-pop',
                          )}
                        >
                          {card.who}
                        </span>
                      </span>
                    </div>
                  </div>
                ))}
            </div>
          ))}
        </div>
      </div>

      {/* Activity toast: a new one slides in for every step. */}
      <div className="absolute -top-[3.9rem] -right-4 xl:-right-9">
        <div key={toast.id} className="auth-toast auth-scene-card flex items-center gap-2.5 rounded-xl px-3 py-2.5 shadow-[0_18px_40px_-18px_rgb(0_0_0/0.6)]">
          <span
            className="grid size-7 place-items-center rounded-full"
            style={{ background: `color-mix(in oklab, var(--status-${toast.tone}) 16%, transparent)`, color: `var(--status-${toast.tone})` }}
          >
            <toast.icon className="size-3.5" />
          </span>
          <span className="max-w-[190px]">
            <span className="block truncate text-[11px] font-semibold">{toast.title}</span>
            <span className="auth-scene-muted block truncate text-[10px]">{toast.text}</span>
          </span>
        </div>
      </div>

      <div className="auth-float absolute -bottom-9 -left-4 flex items-center gap-3 rounded-xl px-3 py-2.5 shadow-[0_18px_40px_-18px_rgb(0_0_0/0.6)] auth-scene-card xl:-left-9">
        <ProgressRing value={percent} />
        <span>
          <span className="block text-[11px] font-semibold">Sprint progress</span>
          <span className="auth-scene-muted block text-[10px] tabular-nums">
            {done} of {total} tasks done
          </span>
        </span>
      </div>

      <p className="auth-hint absolute -bottom-9 right-0 flex items-center gap-1.5 text-[11px] text-white/60">
        <MousePointerClick className="size-3.5" aria-hidden /> Click a card to move it
      </p>
    </div>
  );
}

/**
 * Smoothly moves cards to their new place when the board changes (measure, then animate from the
 * old position). Uses offsetLeft/Top, which ignore the panel's tilt transform.
 */
function useFlip(boardRef: RefObject<HTMLDivElement | null>, trigger: unknown) {
  const last = useRef(new Map<string, { x: number; y: number }>());
  useLayoutEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const next = new Map<string, { x: number; y: number }>();
    const animate = !reducedMotion();
    board.querySelectorAll<HTMLElement>('[data-flip]').forEach((el) => {
      const key = el.dataset.flip!;
      const pos = { x: el.offsetLeft, y: el.offsetTop };
      next.set(key, pos);
      if (!animate) return;
      const prev = last.current.get(key);
      if (!prev) {
        if (last.current.size) {
          el.animate([{ opacity: 0, transform: 'scale(0.85)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' });
        }
        return;
      }
      const dx = prev.x - pos.x;
      const dy = prev.y - pos.y;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      const moved = Math.abs(dx) > 10; // changed column: lift it while it travels
      el.animate(
        [
          { transform: `translate(${dx}px, ${dy}px)`, zIndex: 5 },
          ...(moved ? [{ transform: `translate(${dx / 2}px, ${dy / 2 - 10}px) scale(1.06) rotate(-2deg)`, zIndex: 5, offset: 0.45 }] : []),
          { transform: 'none', zIndex: 5 },
        ],
        { duration: moved ? 720 : 420, easing: 'cubic-bezier(.2,.8,.2,1)' },
      );
    });
    last.current = next;
  }, [boardRef, trigger]);
}

function ProgressRing({ value }: { value: number }) {
  const r = 14;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative grid size-9 place-items-center">
      <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90">
        <circle cx="18" cy="18" r={r} fill="none" strokeWidth="4" className="stroke-[var(--chart-track)]" />
        <circle
          cx="18"
          cy="18"
          r={r}
          fill="none"
          strokeWidth="4"
          strokeLinecap="round"
          stroke="var(--status-in_review)"
          strokeDasharray={`${(value / 100) * c} ${c}`}
          className="transition-[stroke-dasharray] duration-700 ease-out"
        />
      </svg>
      <span key={value} className="auth-pop text-[9px] font-bold tabular-nums">
        {value}%
      </span>
    </span>
  );
}

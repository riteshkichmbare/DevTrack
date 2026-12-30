import { Check, Monitor, Moon, Sun } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useTheme } from '@/hooks/useTheme';
import { ACCENTS, type ThemeMode } from '@/lib/theme';
import { cn } from '@/lib/utils';

const MODES: { id: ThemeMode; label: string; icon: typeof Sun }[] = [
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'system', label: 'System', icon: Monitor },
];

/** A tiny board drawn in the chosen colours, so people see the result before leaving the page. */
function MiniBoard({ dark, color }: { dark: boolean; color: string }) {
  const canvas = dark ? '#0d1322' : '#f4f6fb';
  const column = dark ? '#151c2f' : '#e6eaf2';
  const card = dark ? '#1f2840' : '#ffffff';
  return (
    <div className="flex h-16 gap-1.5 rounded-lg p-2" style={{ background: canvas }} aria-hidden>
      {[2, 1, 2].map((cards, i) => (
        <div key={i} className="flex flex-1 flex-col gap-1 rounded-md p-1" style={{ background: column }}>
          {Array.from({ length: cards }, (_, j) => (
            <div key={j} className="h-3 rounded-sm" style={{ background: card }}>
              <div className="m-0.5 h-1 w-1/2 rounded-full" style={{ background: i === 0 && j === 0 ? color : column }} />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** My profile > Personalization: light, dark or follow the device, plus an accent colour. Saved in this browser. */
export function PersonalizationCard() {
  const { mode, accent, resolvedMode, setTheme } = useTheme();
  const current = ACCENTS.find((a) => a.id === accent) ?? ACCENTS[0];
  const systemIsDark = mode === 'system' ? resolvedMode === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Personalization</CardTitle>
        <CardDescription>Make DevTrack yours: pick a theme and an accent colour for this device.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-3 text-sm font-medium">Theme</legend>
          <div className="grid grid-cols-3 gap-3">
            {MODES.map(({ id, label, icon: Icon }) => {
              const selected = mode === id;
              const previewDark = id === 'dark' || (id === 'system' && systemIsDark);
              return (
                <label
                  key={id}
                  className={cn(
                    'flex cursor-pointer flex-col gap-2 rounded-xl border-2 p-2 transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50',
                    selected ? 'border-primary bg-primary-soft' : 'border-border hover:border-primary/40',
                  )}
                >
                  <input
                    type="radio"
                    name="theme-mode"
                    value={id}
                    checked={selected}
                    onChange={() => setTheme({ mode: id })}
                    className="sr-only"
                  />
                  <MiniBoard dark={previewDark} color={previewDark ? current.dark : current.light} />
                  <span className="flex items-center gap-1.5 px-1 text-sm font-medium">
                    <Icon className="size-4" aria-hidden />
                    {label}
                  </span>
                </label>
              );
            })}
          </div>
          {mode === 'system' && (
            <p className="text-xs text-muted-foreground">Follows your device setting (now {resolvedMode}).</p>
          )}
        </fieldset>

        <fieldset>
          <legend className="mb-3 text-sm font-medium">Accent colour</legend>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {ACCENTS.map((a) => {
              const selected = accent === a.id;
              const swatch = resolvedMode === 'dark' ? a.dark : a.light;
              return (
                <label
                  key={a.id}
                  className={cn(
                    'flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 px-2 py-3 transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50',
                    selected ? 'border-primary bg-primary-soft' : 'border-transparent hover:bg-muted',
                  )}
                >
                  <input
                    type="radio"
                    name="theme-accent"
                    value={a.id}
                    checked={selected}
                    onChange={() => setTheme({ accent: a.id })}
                    className="sr-only"
                  />
                  <span className="grid size-9 place-items-center rounded-full shadow-sm" style={{ background: swatch }} aria-hidden>
                    {selected && <Check className="size-4" style={{ color: resolvedMode === 'dark' ? '#0d1322' : '#fff' }} />}
                  </span>
                  <span className="text-xs font-medium">{a.name}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      </CardContent>
    </Card>
  );
}

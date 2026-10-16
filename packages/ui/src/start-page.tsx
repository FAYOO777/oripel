import { DEFAULT_GREETING } from '@fff/core/defaults';
import { cn } from './lib/utils';

export function StartPage({ className }: { className?: string }) {
  return (
    <main
      className={cn(
        'flex min-h-svh flex-col items-center justify-center gap-3 p-6 text-center',
        className,
      )}
    >
      <h1 className="text-2xl font-semibold">FFF Start</h1>
      <p className="text-muted-foreground">{DEFAULT_GREETING}</p>
    </main>
  );
}

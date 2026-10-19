import { Check } from 'lucide-react';
import { cn } from '../lib/utils';

export function SelectionCheck({
  tone = 'image',
  className,
}: {
  tone?: 'image' | 'theme';
  className?: string;
}) {
  return (
    <Check
      aria-hidden
      className={cn(
        tone === 'image'
          ? 'size-4 rounded-full bg-black/60 text-white'
          : 'size-3.5 text-muted-foreground',
        className,
      )}
    />
  );
}

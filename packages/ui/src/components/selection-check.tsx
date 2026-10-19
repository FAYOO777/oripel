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
        'size-4 rounded-full text-white',
        tone === 'image' ? 'bg-black/60' : 'bg-[#863030] dark:bg-[#C94E4E]',
        className,
      )}
    />
  );
}

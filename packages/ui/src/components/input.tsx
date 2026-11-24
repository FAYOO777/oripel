import * as React from 'react';
import { cn } from 'cn';

function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1 type-input shadow-[inset_0_1px_2px_rgb(0_0_0/5%)] transition-[color,border-color,box-shadow] outline-none selection:bg-primary selection:text-primary-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:type-label file:text-foreground placeholder:text-muted-foreground hover:border-foreground/20 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30 dark:shadow-[inset_0_1px_2px_rgb(0_0_0/22%)] dark:hover:border-foreground/25',
        'focus-visible:border-foreground/40 focus-visible:ring-1 focus-visible:ring-foreground/15',
        'aria-invalid:border-destructive aria-invalid:ring-1 aria-invalid:ring-destructive/25 dark:aria-invalid:ring-destructive/35',
        className,
      )}
      {...props}
    />
  );
}

export { Input };

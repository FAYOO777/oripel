import * as Popover from '@radix-ui/react-popover';
import { ArrowUpRight, Check, Image, SlidersHorizontal } from 'lucide-react';
import type { BackgroundId } from '@fff/core/preferences';

const COLORS = [
  { id: 'ink', name: '墨黑' },
  { id: 'slate', name: '深海' },
  { id: 'pine', name: '松林' },
] as const;

export function BackgroundPicker({
  background,
  onChange,
}: {
  background: BackgroundId;
  onChange: (background: BackgroundId) => void;
}) {
  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <button
          className="appearance-trigger"
          type="button"
          aria-label="更换背景"
          title="更换背景"
        >
          <SlidersHorizontal size={15} aria-hidden="true" />
          <span>外观</span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="popover background-popover"
          side="top"
          align="end"
          sideOffset={12}
          aria-label="画布背景"
        >
          <p className="popover-heading">画布背景</p>
          <button
            className="photo-option"
            type="button"
            aria-label="使用雾隐山湖背景"
            aria-pressed={background === 'lake'}
            onClick={() => onChange('lake')}
          >
            <span className="photo-preview" aria-hidden="true" />
            <span className="photo-label">
              <Image size={15} aria-hidden="true" />
              <span>雾隐山湖</span>
              {background === 'lake' && (
                <Check className="option-check" size={15} aria-hidden="true" />
              )}
            </span>
          </button>
          <p className="color-label">纯色</p>
          <div className="color-options">
            {COLORS.map((color) => (
              <button
                type="button"
                className="color-option"
                key={color.id}
                aria-label={`使用${color.name}背景`}
                aria-pressed={background === color.id}
                onClick={() => onChange(color.id)}
              >
                <span
                  className={`color-preview background--${color.id}`}
                  aria-hidden="true"
                >
                  {background === color.id && <Check size={16} />}
                </span>
                <span>{color.name}</span>
              </button>
            ))}
          </div>
          <a
            className="photo-credit"
            href="https://unsplash.com/photos/aM8XcigNdDg"
            target="_blank"
            rel="noreferrer"
          >
            摄影 Raymond / Unsplash
            <ArrowUpRight size={12} aria-hidden="true" />
          </a>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

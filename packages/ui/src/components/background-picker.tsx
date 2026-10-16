import { ArrowUpRight, Circle, Image, SlidersHorizontal } from 'lucide-react';
import type { BackgroundId } from '@fff/core/preferences';
import mistyLake from '../assets/misty-lake.webp';
import { AspectRatio } from './aspect-ratio';
import { Button } from './button';
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from './popover';
import { ToggleGroup, ToggleGroupItem } from './toggle-group';

const OPTIONS = [
  { id: 'lake', name: '雾隐山湖' },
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
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" aria-label="更换背景">
          <SlidersHorizontal />
          外观
        </Button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        className="space-y-4"
        aria-label="画布背景"
      >
        <PopoverHeader>
          <PopoverTitle>画布背景</PopoverTitle>
        </PopoverHeader>
        <AspectRatio ratio={16 / 9}>
          <img
            src={mistyLake}
            alt="雾隐山湖背景预览"
            className="size-full rounded-md object-cover"
          />
        </AspectRatio>
        <ToggleGroup
          type="single"
          variant="outline"
          spacing={2}
          orientation="vertical"
          value={background}
          onValueChange={(value) => {
            if (value) onChange(value as BackgroundId);
          }}
          className="w-full flex-col items-stretch"
          aria-label="背景选项"
        >
          {OPTIONS.map((option) => (
            <ToggleGroupItem
              className="justify-start"
              value={option.id}
              key={option.id}
              aria-label={`使用${option.name}背景`}
            >
              {option.id === 'lake' ? <Image /> : <Circle />} {option.name}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Button variant="link" size="sm" asChild>
          <a
            href="https://unsplash.com/photos/aM8XcigNdDg"
            target="_blank"
            rel="noreferrer"
          >
            摄影 Raymond / Unsplash
            <ArrowUpRight />
          </a>
        </Button>
      </PopoverContent>
    </Popover>
  );
}

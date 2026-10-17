import { ArrowUpRight, Circle, Image, Settings2 } from 'lucide-react';
import type { BackgroundId } from '@fff/core/preferences';
import mistyLake from '../assets/misty-lake.webp';
import { AspectRatio } from './aspect-ratio';
import { Button } from './button';
import { SidebarMenuButton } from './sidebar';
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
        <SidebarMenuButton aria-label="设置">
          <Settings2 className="text-muted-foreground" />
          <span>设置</span>
        </SidebarMenuButton>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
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

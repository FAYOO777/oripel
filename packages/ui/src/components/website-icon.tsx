import {
  Code2,
  Globe,
  NotebookPen,
  PenTool,
  Play,
  Triangle,
  type LucideIcon,
} from 'lucide-react';
import type { Website } from '@fff/core/navigation';

const icons: Record<string, LucideIcon> = {
  GitHub: Code2,
  Notion: NotebookPen,
  Figma: PenTool,
  YouTube: Play,
  Vercel: Triangle,
};

export function WebsiteIcon({
  site,
  className = 'text-muted-foreground',
}: {
  site: Pick<Website, 'name' | 'icon'>;
  className?: string;
}) {
  const Icon = icons[site.icon ?? site.name] ?? Globe;
  return (
    <Icon
      className={className}
      data-website-icon={site.icon ?? site.name}
      aria-hidden="true"
    />
  );
}

import {
  Code2,
  Globe,
  NotebookPen,
  PenTool,
  Play,
  Triangle,
  type LucideIcon,
} from 'lucide-react';
import type { Website } from '@oripel/core/navigation';
import { isWebsiteLogo } from '@oripel/core/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { brandPath, genericLogo } from '../lib/website-logos';
import { useWebsiteIcon } from '../hooks/use-website-icon';

const icons: Record<string, LucideIcon> = {
  GitHub: Code2,
  Notion: NotebookPen,
  Figma: PenTool,
  YouTube: Play,
  Vercel: Triangle,
};

export function WebsiteIcon({
  site,
  className = 'size-4 shrink-0 text-muted-foreground',
}: {
  site: Pick<Website, 'name' | 'icon' | 'logo'>;
  className?: string;
}) {
  const Icon = icons[site.icon ?? site.name] ?? Globe;
  const fallback = (
    <Icon
      className={className}
      data-website-icon={site.icon ?? site.name}
      aria-hidden="true"
    />
  );
  if (!isWebsiteLogo(site.logo)) return fallback;
  const { type, id } = site.logo;
  if (type === 'brand')
    return (
      <BrandLogo key={id} id={id} className={className} fallback={fallback} />
    );
  if (type === 'upload')
    return (
      <UploadedLogo
        key={id}
        id={id}
        className={className}
        fallback={fallback}
      />
    );
  const Generic = genericLogo(id)?.Icon;
  return Generic ? (
    <Generic
      className={className}
      aria-hidden="true"
      data-website-logo={`lucide:${id}`}
    />
  ) : (
    fallback
  );
}

function BrandLogo({
  id,
  className,
  fallback,
}: {
  id: string;
  className: string;
  fallback: ReactNode;
}) {
  const [path, setPath] = useState('');
  useEffect(() => {
    let active = true;
    void brandPath(id).then((value) => {
      if (active) setPath(value ?? '');
    });
    return () => {
      active = false;
    };
  }, [id]);
  return path ? (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
      data-website-logo={`brand:${id}`}
    >
      <path d={path} />
    </svg>
  ) : (
    fallback
  );
}

function UploadedLogo({
  id,
  className,
  fallback,
}: {
  id: string;
  className: string;
  fallback: ReactNode;
}) {
  const resource = useWebsiteIcon(id);
  return resource.url ? (
    <img
      src={resource.url}
      alt=""
      aria-hidden="true"
      className={`${className} object-contain`}
      data-website-logo={`upload:${id}`}
    />
  ) : (
    fallback
  );
}

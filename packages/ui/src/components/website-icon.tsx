import { Globe } from 'lucide-react';
import type { Website } from '@oripel/core/navigation';
import { isWebsiteLogo, websiteLogoImageId } from '@oripel/core/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { brandGeometry, genericLogo } from '../lib/website-logos';
import type { BrandGeometry } from 'virtual:oripel-brand-loader';
import { useWebsiteIcon } from '../hooks/use-website-icon';

export function WebsiteIcon({
  site,
  className = 'size-4 shrink-0 text-muted-foreground',
}: {
  site: Pick<Website, 'name' | 'icon' | 'logo'>;
  className?: string;
}) {
  const logo = site.logo;
  const initial =
    site.name.match(/\p{L}/u)?.[0] ?? site.name.match(/\p{N}/u)?.[0];
  const fallback = initial ? (
    <Monogram
      text={initial.toLocaleUpperCase()}
      className={className}
      name={site.icon ?? site.name}
    />
  ) : (
    <Globe
      className={className}
      data-website-icon={site.icon ?? site.name}
      aria-hidden="true"
    />
  );
  if (!isWebsiteLogo(logo) || logo.type === 'default') return fallback;
  if (logo.type === 'monogram')
    return <Monogram text={logo.text} className={className} />;
  if (logo.type === 'brand')
    return (
      <BrandLogo
        key={logo.id}
        id={logo.id}
        className={className}
        fallback={fallback}
      />
    );
  if (logo.type === 'upload') {
    const id = websiteLogoImageId(logo);
    return (
      <UploadedLogo
        key={id}
        id={id}
        monochrome={logo.monochrome === true}
        className={className}
        fallback={fallback}
      />
    );
  }
  const { id, type } = logo;
  const Generic = genericLogo(id)?.Icon;
  return Generic ? (
    <Generic
      className={className}
      aria-hidden="true"
      data-website-logo={`${type}:${id}`}
    />
  ) : (
    fallback
  );
}

function Monogram({
  text,
  className,
  name,
}: {
  text: string;
  className: string;
  name?: string;
}) {
  return (
    <span
      className={`${className} @container inline-grid place-items-center rounded bg-current/10 font-semibold leading-none`}
      aria-hidden="true"
      data-website-icon={name}
      data-website-logo="monogram"
    >
      <span
        className={
          Array.from(text).length === 1 ? 'text-[62cqi]' : 'text-[42cqi]'
        }
      >
        {text}
      </span>
    </span>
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
  const [geometry, setGeometry] = useState<BrandGeometry | null>(null);
  useEffect(() => {
    let active = true;
    void brandGeometry(id).then((value) => {
      if (active) setGeometry(value);
    });
    return () => {
      active = false;
    };
  }, [id]);
  return geometry ? (
    <svg
      viewBox={typeof geometry === 'string' ? '0 0 24 24' : geometry.viewBox}
      fill="currentColor"
      className={className}
      aria-hidden="true"
      data-website-logo={`brand:${id}`}
    >
      {typeof geometry === 'string' ? (
        <path d={geometry} />
      ) : (
        geometry.paths.map((path, index) => (
          <path key={index} d={path} fillRule="evenodd" />
        ))
      )}
    </svg>
  ) : (
    fallback
  );
}

function UploadedLogo({
  id,
  monochrome,
  className,
  fallback,
}: {
  id: string;
  monochrome: boolean;
  className: string;
  fallback: ReactNode;
}) {
  const resource = useWebsiteIcon(id);
  if (!resource.url) return fallback;
  if (monochrome || resource.hasTransparency)
    return (
      <span
        aria-hidden="true"
        className={`${className} inline-block bg-current mask-contain mask-center mask-no-repeat`}
        style={{ maskImage: `url("${resource.url}")` }}
        data-website-logo={`upload:${id}`}
      />
    );
  return (
    <img
      src={resource.url}
      alt=""
      aria-hidden="true"
      className={`${className} rounded object-contain`}
      data-website-logo={`upload:${id}`}
    />
  );
}

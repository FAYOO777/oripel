import * as React from 'react';

export const DESKTOP_MEDIA_QUERY = '(min-width: 768px)';

export function useIsMobile() {
  const [isMobile, setIsMobile] = React.useState<boolean | undefined>(
    undefined,
  );

  React.useEffect(() => {
    const mql = window.matchMedia(DESKTOP_MEDIA_QUERY);
    const onChange = (event: MediaQueryListEvent) => {
      setIsMobile(!event.matches);
    };
    mql.addEventListener('change', onChange);
    setIsMobile(!mql.matches);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  return !!isMobile;
}

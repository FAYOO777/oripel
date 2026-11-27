export function revealHorizontalItem(list: HTMLElement, item: HTMLElement) {
  const inset = list.scrollWidth > list.clientWidth ? 12 : 0;
  const end = item.offsetLeft + item.offsetWidth;
  let left = list.scrollLeft;
  if (item.offsetLeft < list.scrollLeft + inset)
    left = Math.max(0, item.offsetLeft - inset);
  else if (end > list.scrollLeft + list.clientWidth - inset)
    left = end - list.clientWidth + inset;
  // A new selection takes over an unfinished scroll even if already visible.
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  list.scrollTo({ left, behavior: reduce ? 'auto' : 'smooth' });
}

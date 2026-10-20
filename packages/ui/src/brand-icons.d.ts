declare module 'virtual:fff-brand-index' {
  const entries: { id: string; title: string }[];
  export default entries;
}
declare module 'virtual:fff-brand-loader' {
  export function loadBrandIcon(id: string): Promise<string | null>;
}

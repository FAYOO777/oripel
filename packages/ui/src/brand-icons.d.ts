declare module 'virtual:oripel-brand-index' {
  const entries: { id: string; title: string }[];
  export default entries;
}
declare module 'virtual:oripel-brand-loader' {
  export type BrandGeometry = string | { viewBox: string; paths: string[] };
  export function loadBrandIcon(id: string): Promise<BrandGeometry | null>;
}

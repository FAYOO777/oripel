export const styles = [
  {
    id: 'current',
    name: '当前 · 基线',
    description: '保留现状的中性表面与标准控件。',
  },
  {
    id: 'facet',
    name: 'A · 棱面',
    description: '细边勾勒连续表面，紧凑、清楚，带一点利落。',
  },
  {
    id: 'soft',
    name: 'B · 软屿',
    description: '双层柔和轮廓与轻微厚度，安静中带一点俏皮。',
  },
] as const;
export type LabStyle = (typeof styles)[number]['id'];
export function isLabStyle(value: unknown): value is LabStyle {
  return styles.some((style) => style.id === value);
}

export const initialSample = {
  query: '',
  name: '灵感收集',
  url: 'example',
  segment: 'daily',
  enabled: true,
  selected: 'react',
  feedback: '点击、输入或用 Tab 体验；演示操作可随时复原。',
};
export type SampleState = typeof initialSample;
// Messages cross only task-owned, same-origin frames. Still validate the full
// state before accepting it; no arbitrary preference or product writes.
export function isSampleState(value: unknown): value is SampleState {
  if (!value || typeof value !== 'object') return false;
  const state = value as Record<string, unknown>;
  return (
    ['query', 'name', 'url', 'feedback'].every(
      (key) => typeof state[key] === 'string' && state[key].length <= 2000,
    ) &&
    ['daily', 'design', 'saved'].includes(String(state.segment)) &&
    ['react', 'bookmark', 'search'].includes(String(state.selected)) &&
    typeof state.enabled === 'boolean'
  );
}

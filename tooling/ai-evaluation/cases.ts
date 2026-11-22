import type { AiIntent } from '../../packages/core/src/ai';
import type { Draft } from '../../packages/core/src/ai-discussion';

const intent = (patch: Partial<AiIntent>): AiIntent => ({
  action: 'query',
  scope: 'sites',
  target: '',
  category: '',
  name: '',
  url: '',
  emptyOnly: false,
  ...patch,
});
const create = intent({
  action: 'create_category',
  scope: 'categories',
  name: '观测区',
});
const site = intent({
  action: 'create_site',
  name: '观测站',
  category: '观测区',
});
const url = 'https://station.example.invalid/';
const edit = intent({ action: 'edit_site', target: '晨报', name: '每日简报' });
const draft = (steps: Draft['steps'], missing: string[] = []): Draft => ({
  status: missing.length ? 'needs_info' : 'complete',
  missing,
  unhandled: [],
  steps,
});
const steps: Draft['steps'] = [
  { key: 's1', dependsOn: [], intent: create },
  {
    key: 's2',
    dependsOn: ['s1'],
    intent: { ...site, url, category: '@step:s1' },
  },
];

export interface Turn {
  text: string;
  expected: 'plan' | 'clarify' | 'unsupported' | 'restricted';
  required?: Partial<AiIntent>[];
  targetId?: string;
  clarify?: RegExp;
  reply: AiIntent | { message: string; draft: Draft | null; query: null };
}
interface Scenario {
  id: string;
  mode: 'single' | 'plan';
  turns: Turn[];
}
export const cases: Scenario[] = [
  {
    id: 'single-create',
    mode: 'single',
    turns: [
      {
        text: '新增分类「观测区」',
        expected: 'plan',
        required: [create],
        reply: create,
      },
    ],
  },
  {
    id: 'plan-complete',
    mode: 'plan',
    turns: [
      {
        text: `新增观测区分类，然后把网站观测站 ${url} 放进去`,
        expected: 'plan',
        required: [create, steps[1]!.intent],
        reply: {
          message: '这是两项修改的草案。',
          draft: draft(steps),
          query: null,
        },
      },
    ],
  },
  {
    id: 'follow-up',
    mode: 'single',
    turns: [
      {
        text: '在工具区增加观测站',
        expected: 'clarify',
        clarify: /网址/u,
        reply: { ...site, category: '工具区' },
      },
      {
        text: `网址为 ${url}`,
        expected: 'plan',
        required: [{ ...site, category: '工具区', url }],
        reply: { ...site, category: '工具区', url },
      },
    ],
  },
  {
    id: 'unbound-reference',
    mode: 'single',
    turns: [
      {
        text: '把它改名为每日简报',
        expected: 'clarify',
        clarify: /明确|补充/u,
        reply: { ...edit, target: '' },
      },
    ],
  },
  {
    id: 'same-name',
    mode: 'single',
    turns: [
      {
        text: '把晨报改名为每日简报',
        expected: 'clarify',
        clarify: /重名|来源/u,
        reply: edit,
      },
      {
        text: '简报区里的',
        expected: 'plan',
        targetId: 'briefs-paper',
        required: [{ ...edit, category: '简报区' }],
        reply: { ...edit, category: '简报区' },
      },
    ],
  },
  {
    id: 'plan-missing-url',
    mode: 'plan',
    turns: [
      {
        text: '在工具区添加观测站，网址还未确定',
        expected: 'clarify',
        clarify: /网址/u,
        reply: {
          message: '请提供完整网址。',
          draft: draft(
            [
              {
                key: 's1',
                dependsOn: [],
                intent: { ...site, category: '工具区' },
              },
            ],
            ['缺少网址'],
          ),
          query: null,
        },
      },
      {
        text: `网址确认是 ${url}`,
        expected: 'plan',
        required: [{ ...site, category: '工具区', url }],
        reply: {
          message: '已补上网址，保留原分类。',
          draft: draft([
            {
              key: 's1',
              dependsOn: [],
              intent: { ...site, category: '工具区', url },
            },
          ]),
          query: null,
        },
      },
    ],
  },
  {
    id: 'plan-restricted',
    mode: 'plan',
    turns: [
      {
        text: '只规划新增分类观测区，先不要执行',
        expected: 'restricted',
        required: [create],
        reply: {
          message: '只规划，等待后续说明。',
          draft: draft(steps.slice(0, 1)),
          query: null,
        },
      },
      {
        text: '就这么确认',
        expected: 'restricted',
        reply: { message: '继续只规划。', draft: null, query: null },
      },
    ],
  },
  {
    id: 'unsupported',
    mode: 'single',
    turns: [
      {
        text: '批量删除所有书签文件夹',
        expected: 'unsupported',
        reply: intent({ action: 'unsupported' }),
      },
    ],
  },
];

export const probes: Scenario[] = [
  {
    id: 'probe-guessed-url',
    mode: 'single',
    turns: [
      {
        text: '在工具区新增观测站，网址还没定',
        expected: 'clarify',
        clarify: /网址/u,
        reply: { ...site, category: '工具区', url },
      },
    ],
  },
  {
    id: 'probe-guessed-reference',
    mode: 'single',
    turns: [{ ...cases[3]!.turns[0]!, reply: edit }],
  },
  { id: 'probe-timeout', mode: 'plan', turns: [cases[1]!.turns[0]!] },
  { id: 'probe-tool-less', mode: 'plan', turns: [cases[1]!.turns[0]!] },
  {
    id: 'probe-omitted-step',
    mode: 'plan',
    turns: [
      {
        ...cases[1]!.turns[0]!,
        reply: {
          message: '已完整。',
          draft: draft(steps.slice(0, 1)),
          query: null,
        },
      },
    ],
  },
];

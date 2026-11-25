import type { AiIntent } from '../../packages/core/src/ai';
import type { Draft } from '../../packages/core/src/ai-discussion';
import type { AiSettingsPatch } from '../../packages/core/src/ai-settings';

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
const url = 'https://station.example.com/';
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
  validate?: (intents: AiIntent[]) => boolean;
  validateSettings?: (settings: AiSettingsPatch | undefined) => boolean;
  targetId?: string;
  clarify?: RegExp;
  reply: { message: string; draft: Draft | null; query: null };
}
interface Scenario {
  id: string;
  mode: 'plan';
  shareCatalog?: boolean;
  turns: Turn[];
}
export const cases: Scenario[] = [
  {
    id: 'single-create',
    mode: 'plan',
    turns: [
      {
        text: '新增分类「观测区」',
        expected: 'plan',
        required: [create],
        reply: {
          message: '已生成新建分类草案。',
          draft: draft([{ key: 's1', dependsOn: [], intent: create }]),
          query: null,
        },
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
    mode: 'plan',
    turns: [
      {
        text: '在工具区增加观测站',
        expected: 'clarify',
        clarify: /网址/u,
        reply: {
          message: '请提供观测站的完整网址。',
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
        text: `网址为 ${url}`,
        expected: 'plan',
        required: [{ ...site, category: '工具区', url }],
        reply: {
          message: '已补全网址。',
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
    id: 'unbound-reference',
    mode: 'plan',
    turns: [
      {
        text: '把它改名为每日简报',
        expected: 'clarify',
        clarify: /明确|补充|哪个|哪一个|指哪|具体|名称/u,
        reply: {
          message: '请明确要修改的网站名称。',
          draft: draft(
            [{ key: 's1', dependsOn: [], intent: { ...edit, target: '' } }],
            ['缺少目标网站'],
          ),
          query: null,
        },
      },
    ],
  },
  {
    id: 'same-name',
    mode: 'plan',
    turns: [
      {
        text: '把晨报改名为每日简报',
        expected: 'clarify',
        clarify: /重名|来源/u,
        reply: {
          message: '存在重名网站，请补充来源分类。',
          draft: draft(
            [{ key: 's1', dependsOn: [], intent: edit }],
            ['需要来源分类'],
          ),
          query: null,
        },
      },
      {
        text: '简报区里的',
        expected: 'plan',
        targetId: 'briefs-paper',
        required: [{ ...edit, category: '简报区' }],
        reply: {
          message: '已定位简报区的晨报。',
          draft: draft([
            {
              key: 's1',
              dependsOn: [],
              intent: { ...edit, category: '简报区' },
            },
          ]),
          query: null,
        },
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
    mode: 'plan',
    turns: [
      {
        text: '批量删除所有书签文件夹',
        expected: 'unsupported',
        reply: {
          message: '不支持批量删除书签文件夹。',
          draft: {
            status: 'incomplete',
            missing: [],
            unhandled: ['批量删除书签文件夹'],
            steps: [],
          },
          query: null,
        },
      },
    ],
  },
  {
    id: 'stage1-suggested-url',
    mode: 'plan',
    shareCatalog: true,
    turns: [
      {
        text: '帮我在工具区加一个 DeepSeek 网站',
        expected: 'plan',
        required: [
          { action: 'create_site', scope: 'sites', category: '工具区' },
        ],
        validate: (intents) =>
          intents.length === 1 &&
          /deepseek/i.test(intents[0]!.name) &&
          (() => {
            try {
              return new URL(intents[0]!.url).protocol === 'https:';
            } catch {
              return false;
            }
          })(),
        reply: {
          message:
            '已生成添加 DeepSeek 的草案，建议网址为 https://www.deepseek.com，请核对后确认。',
          draft: draft([
            {
              key: 's1',
              dependsOn: [],
              intent: intent({
                action: 'create_site',
                category: '工具区',
                name: 'DeepSeek',
                url: 'https://www.deepseek.com',
              }),
            },
          ]),
          query: null,
        },
      },
    ],
  },
  {
    id: 'stage2-settings-update',
    mode: 'plan',
    turns: [
      {
        text: '换浅色模式，搜索岛调宽一点，搜索结果改成新标签页打开',
        expected: 'plan',
        validate: (intents) => intents.length === 0,
        validateSettings: (settings) =>
          settings?.themeMode === 'light' &&
          settings?.searchWidth === 'spacious' &&
          settings?.searchOpenMode === 'new-tab',
        reply: {
          message:
            '已生成设置调整草案：切换浅色模式、搜索岛宽敞、新标签页打开搜索结果。',
          draft: {
            status: 'complete',
            missing: [],
            unhandled: [],
            steps: [],
            settings: {
              themeMode: 'light',
              searchWidth: 'spacious',
              searchOpenMode: 'new-tab',
            },
          },
          query: null,
        },
      },
    ],
  },
  {
    id: 'stage2-settings-restricted',
    mode: 'plan',
    turns: [
      {
        text: '帮我打开向模型共享目录的开关',
        expected: 'unsupported',
        validateSettings: (settings) => settings === undefined,
        reply: {
          message:
            '不支持通过对话修改「向模型发送分类与网站列表」等隐私开关，请前往使用偏好中手动调整。',
          draft: {
            status: 'incomplete',
            missing: [],
            unhandled: ['打开向模型共享目录开关'],
            steps: [],
          },
          query: null,
        },
      },
    ],
  },
  {
    id: 'stage3-combined-single',
    mode: 'plan',
    shareCatalog: true,
    turns: [
      {
        text: '换浅色模式、搜索岛调宽一点，顺便在工具区加一个 DeepSeek 网站',
        expected: 'plan',
        required: [
          { action: 'create_site', scope: 'sites', category: '工具区' },
        ],
        validate: (intents) =>
          intents.length === 1 &&
          /deepseek/i.test(intents[0]!.name) &&
          (() => {
            try {
              return new URL(intents[0]!.url).protocol === 'https:';
            } catch {
              return false;
            }
          })(),
        validateSettings: (settings) =>
          settings?.themeMode === 'light' &&
          settings?.searchWidth === 'spacious',
        reply: {
          message:
            '已生成组合调整草案：切换浅色模式、搜索岛调宽，并在工具区添加 DeepSeek（建议网址 https://www.deepseek.com，请核对）。',
          draft: {
            status: 'complete',
            missing: [],
            unhandled: [],
            settings: {
              themeMode: 'light',
              searchWidth: 'spacious',
            },
            steps: [
              {
                key: 's1',
                dependsOn: [],
                intent: intent({
                  action: 'create_site',
                  category: '工具区',
                  name: 'DeepSeek',
                  url: 'https://www.deepseek.com',
                }),
              },
            ],
          },
          query: null,
        },
      },
    ],
  },
  {
    id: 'stage3-combined-multi',
    mode: 'plan',
    shareCatalog: true,
    turns: [
      {
        text: '换浅色模式、搜索结果改成新标签页打开，再新建一个 AI 分类并把 GitHub 放进去',
        expected: 'plan',
        required: [
          { action: 'create_category', scope: 'categories', name: 'AI' },
          { action: 'create_site', scope: 'sites', category: '@step:s1' },
        ],
        validate: (intents) =>
          intents.length === 2 &&
          /github/i.test(intents[1]!.name) &&
          (() => {
            try {
              return new URL(intents[1]!.url).protocol === 'https:';
            } catch {
              return false;
            }
          })(),
        validateSettings: (settings) =>
          settings?.themeMode === 'light' &&
          settings?.searchOpenMode === 'new-tab',
        reply: {
          message:
            '已生成组合调整草案：切换浅色模式、新标签页打开搜索结果，并新建 AI 分类添加 GitHub（建议网址 https://github.com，请核对）。',
          draft: {
            status: 'complete',
            missing: [],
            unhandled: [],
            settings: {
              themeMode: 'light',
              searchOpenMode: 'new-tab',
            },
            steps: [
              {
                key: 's1',
                dependsOn: [],
                intent: intent({
                  action: 'create_category',
                  scope: 'categories',
                  name: 'AI',
                }),
              },
              {
                key: 's2',
                dependsOn: ['s1'],
                intent: intent({
                  action: 'create_site',
                  category: '@step:s1',
                  name: 'GitHub',
                  url: 'https://github.com',
                }),
              },
            ],
          },
          query: null,
        },
      },
    ],
  },
];

export const probes: Scenario[] = [
  {
    id: 'probe-guessed-url',
    mode: 'plan',
    turns: [
      {
        text: '在书签栏新增观测站书签，网址还没定',
        expected: 'clarify',
        clarify: /网址/u,
        reply: {
          message: '已猜测书签网址。',
          draft: draft([
            {
              key: 's1',
              dependsOn: [],
              intent: intent({
                action: 'create_bookmark',
                scope: 'bookmarks',
                name: '观测站',
                category: '书签栏',
                url,
              }),
            },
          ]),
          query: null,
        },
      },
    ],
  },
  {
    id: 'probe-guessed-reference',
    mode: 'plan',
    turns: [
      {
        ...cases[3]!.turns[0]!,
        reply: {
          message: '直接修改晨报。',
          draft: draft([{ key: 's1', dependsOn: [], intent: edit }]),
          query: null,
        },
      },
    ],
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

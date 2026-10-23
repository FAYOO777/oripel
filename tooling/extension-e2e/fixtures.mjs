// Only synthetic data; used inside disposable, real extension profiles.
export const preferencesKey = 'fff-start:preferences:v2';
export const fakeKey = 'fff-e2e-fake-key-never-send';
export const preferences = {
  schemaVersion: 2,
  onlineSuggestions: false,
  themeMode: 'dark',
  navigation: {
    catalog: {
      categories: [{ id: 'dev', name: '开发', order: 0 }],
      sites: ['DeepSeek', 'ChatGPT', 'Example'].map((name, order) => ({
        id: `fixture-${order}`,
        name,
        url: `https://example.invalid/${order}`,
        category: 'dev',
        mark: name[0],
        tone: 'neutral',
        order,
      })),
    },
  },
};
const intent = (patch) => ({
  action: 'create_category',
  scope: 'categories',
  target: '',
  category: '',
  name: '',
  url: '',
  emptyOnly: false,
  ...patch,
});
export function multiFixture(count) {
  const clauses = [
    '新建 AI 工具分类',
    '新增 A 网站网址 https://example.com/a',
    '把新建网站改名为 B',
    '将 DeepSeek 改名为 DS',
    '把开发分类改名为工具',
  ];
  const intents = [
    intent({ name: 'AI 工具' }),
    intent({
      action: 'create_site',
      scope: 'sites',
      category: '@step:s1',
      name: 'A',
      url: 'https://example.com/a',
    }),
    intent({
      action: 'edit_site',
      scope: 'sites',
      target: '@step:s2',
      name: 'B',
    }),
    intent({
      action: 'edit_site',
      scope: 'sites',
      target: 'DeepSeek',
      name: 'DS',
    }),
    intent({ action: 'rename_category', target: '开发', name: '工具' }),
  ];
  return {
    request: clauses.slice(0, count).join('，然后'),
    result: {
      kind: 'multi_preview',
      complete: true,
      unhandled: [],
      steps: intents.slice(0, count).map((value, i) => ({
        key: `s${i + 1}`,
        source: clauses[i],
        dependsOn: i === 1 ? ['s1'] : i === 2 ? ['s2'] : [],
        intent: value,
      })),
    },
  };
}
export const singleFixture = {
  request: '新建单步测试分类',
  result: intent({ name: '单步测试' }),
};
export function completion(value) {
  return {
    choices: [
      {
        finish_reason: 'tool_calls',
        message: {
          tool_calls: [
            {
              type: 'function',
              function: {
                name:
                  value.kind === 'multi_preview'
                    ? 'preview_navigation_steps'
                    : 'interpret_navigation',
                arguments: JSON.stringify(value),
              },
            },
          ],
        },
      },
    ],
  };
}

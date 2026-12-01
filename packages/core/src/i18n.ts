export type AppLanguage = 'zh-CN' | 'en';
export type LanguagePreference = 'system' | AppLanguage;

export const DEFAULT_LANGUAGE_PREFERENCE: LanguagePreference = 'system';

export function parseLanguagePreference(value: unknown): LanguagePreference {
  return value === 'zh-CN' || value === 'en' || value === 'system'
    ? value
    : DEFAULT_LANGUAGE_PREFERENCE;
}

export function resolveLanguage(
  preference: LanguagePreference | undefined,
  navigatorLanguage: string,
): AppLanguage {
  if (preference === 'zh-CN' || preference === 'en') return preference;
  return navigatorLanguage.trim().toLowerCase().startsWith('zh')
    ? 'zh-CN'
    : 'en';
}

/**
 * One flat dictionary keeps every screen on the same key. The English object
 * is annotated with the Chinese key union, so a missing or extra translation
 * fails `tsc` instead of silently falling back at runtime.
 */
export const zhCN = {
  'search.aria': '搜索或输入网址',
  'search.placeholder': '搜索，或输入网址',
  'search.clear': '清空搜索内容',
  'search.submit': '开始搜索或前往网址',
  'search.switchEngineAria': '切换搜索引擎，当前 {name}',
  'search.switchEngineTooltip': '切换搜索引擎 · {name}',
  'search.suggestions': '搜索建议',
  'search.results': '搜索结果',
  'search.engines': '搜索引擎',
  'search.currentEngine': '当前引擎',
  'search.group.online': '在线搜索建议',
  'search.group.favorites': '常用网站',
  'search.group.bookmarks': '书签',
  'search.emptyTitle': '没有匹配的本地结果',
  'search.emptyHint': '按 Enter 使用 {engine} 搜索“{query}”',
  'search.openError': '无法打开搜索结果，请重试或使用链接菜单打开。',

  'nav.sidebarAria': '资源侧边栏',
  'nav.boardAria': '常用网站看板',
  'nav.expand': '展开导航',
  'nav.collapse': '收起导航',
  'nav.emptyFavorites': '暂无常用网站',
  'nav.settings': '前往设置',
  'nav.resize': '调整网站与书签区域高度',
  'nav.bookmarksAria': '书签文件夹',
  'nav.bookmarks': '书签',
  'nav.close': '关闭资源导航',
  'nav.open': '打开资源导航',
  'nav.categoriesAria': '常用网站分类',
  'nav.emptyCategory': '该分类还没有网站。',
  'nav.skipSettings': '跳到设置内容',
  'nav.skipAi': '跳到 Pel 对话',
  'nav.skipSearch': '跳到搜索',
  'nav.bookmarkMenuOnly': '{url}（请通过浏览器书签菜单使用）',

  'mode.settings': '设置',
  'mode.ai': 'Pel',
  'mode.search': '搜索',

  'bookmarks.unavailable': '浏览器书签仅在扩展中可用，Web 版无法读取。',
  'bookmarks.permission': '授权后显示当前浏览器的书签。',
  'bookmarks.loading': '正在读取浏览器书签…',
  'bookmarks.error': '浏览器书签读取失败，请重试。',
  'bookmarks.empty': '浏览器中还没有书签。',
  'bookmarks.connected': '已连接浏览器书签，共 {count} 条。',
  'bookmarks.mock': 'Mock 测试书签 · 非浏览器数据',
  'bookmarks.authorize': '授权读取书签',
  'bookmarks.retry': '重试读取',

  'wallpaper.retry': '重试读取壁纸',

  'language.title': '语言 / Language',
  'language.description': '界面语言会立即切换，并保存在本地。',
  'language.aria': '界面语言',
  'language.quickAria': '快速切换语言',
  'language.system': '跟随系统 / System',
  'language.zh': '简体中文',
  'language.en': 'English',

  'theme.mode.dark': '深色',
  'theme.mode.light': '浅色',
  'theme.mode.system': '跟随系统',
  'theme.palette.default': '默认',
  'theme.palette.flexoki': '纸墨',
  'theme.palette.rose-pine': '松玫',
  'theme.palette.everforest': '苍林',
  'theme.palette.nord': '极北',
  'theme.palette.catppuccin': '拿铁',
  'theme.palette.kanagawa': '神奈川',
  'theme.palette.tokyo-night': '东京夜',
  'theme.palette.gruvbox': '复古陶',
  'theme.palette.solarized': '日光',
  'theme.palette.ayu': '晨雾',
  'theme.palette.one': '深空',

  'onboarding.welcomeTitle': '欢迎使用',
  'onboarding.welcomeDescription': '本地优先、安静克制的浏览器起始页。',
  'onboarding.themeGroup': '外观模式',
  'onboarding.paletteGroup': '精选配色',
  'onboarding.directStart': '直接开始',
  'onboarding.startTour': '开始 30 秒导览',
  'onboarding.stepAria': '第 {step} 步，共 {total} 步',
  'onboarding.skip': '跳过',
  'onboarding.previous': '上一步',
  'onboarding.next': '下一步',
  'onboarding.finish': '开始使用',
  'onboarding.step1.title': '搜索岛',
  'onboarding.step1.description':
    '切换搜索引擎后输入关键词，或直接输入网址跳转。',
  'onboarding.step2.title': '导航岛与展开看板',
  'onboarding.step2.description':
    '在这里收纳常用网站分类和浏览器原生书签。点击导航岛顶部的展开按钮，即可打开半屏全分类看板。',
  'onboarding.step3.title': '外观与设置',
  'onboarding.step3.description':
    '选择 12 套主题、底纹、壁纸和字标字体，调整导航岛左右布局。也可以导出本地备份和检查备份文件。',
  'onboarding.step4.title': 'Pel 助手',
  'onboarding.step4.description':
    'Pel 可帮你查找和整理本机网站与书签。它完全可选，填入自己的 DeepSeek API Key 即可启用，未配置时起始页照常使用。',

  'greeting.daily.0': '欢迎回来。',
  'greeting.daily.1': '今天想做点什么？',
  'greeting.daily.2': '新的一页。',
  'greeting.daily.0.nickname': '欢迎回来，{name}。',
  'greeting.daily.1.nickname': '{name}，今天想做点什么？',
  'greeting.daily.2.nickname': '新的一页。',
  'greeting.time.night': '夜深了',
  'greeting.time.morning': '早上好',
  'greeting.time.afternoon': '下午好',
  'greeting.time.evening': '晚上好',
  'greeting.accent.plain': '{greeting}。',
  'greeting.accent.nickname': '{greeting}，{name}。',
  'greeting.accent.birthday': '生日快乐',
  'greeting.accent.newYear': '新年好',
  'greeting.accent.doubleFestival': '双节快乐',
  'greeting.accent.nationalDay': '国庆节快乐',
  'greeting.accent.laborDay': '劳动节快乐',
  'greeting.accent.springFestival': '新春快乐',
  'greeting.accent.lanternFestival': '元宵快乐',
  'greeting.accent.dragonBoat': '端午安康',
  'greeting.accent.midAutumn': '中秋快乐',
  'greeting.accent.newYearsEve': '除夕快乐',
} as const;

export type MessageKey = keyof typeof zhCN;

const en: Record<MessageKey, string> = {
  'search.aria': 'Search or enter a URL',
  'search.placeholder': 'Search or enter a URL',
  'search.clear': 'Clear search',
  'search.submit': 'Search or open URL',
  'search.switchEngineAria': 'Switch search engine, current {name}',
  'search.switchEngineTooltip': 'Switch search engine · {name}',
  'search.suggestions': 'Search suggestions',
  'search.results': 'Search results',
  'search.engines': 'Search engines',
  'search.currentEngine': 'Current engine',
  'search.group.online': 'Online suggestions',
  'search.group.favorites': 'Favorite sites',
  'search.group.bookmarks': 'Bookmarks',
  'search.emptyTitle': 'No local matches',
  'search.emptyHint': 'Press Enter to search “{query}” with {engine}',
  'search.openError':
    'Could not open the search result. Try again or use the link menu.',

  'nav.sidebarAria': 'Resource sidebar',
  'nav.boardAria': 'Favorite sites board',
  'nav.expand': 'Expand navigation',
  'nav.collapse': 'Collapse navigation',
  'nav.emptyFavorites': 'No favorite sites yet',
  'nav.settings': 'Open settings',
  'nav.resize': 'Resize sites and bookmarks area',
  'nav.bookmarksAria': 'Bookmark folders',
  'nav.bookmarks': 'Bookmarks',
  'nav.close': 'Close resource navigation',
  'nav.open': 'Open resource navigation',
  'nav.categoriesAria': 'Favorite site categories',
  'nav.emptyCategory': 'This category has no sites yet.',
  'nav.skipSettings': 'Skip to settings',
  'nav.skipAi': 'Skip to Pel chat',
  'nav.skipSearch': 'Skip to search',
  'nav.bookmarkMenuOnly': '{url} (use the browser bookmark menu)',

  'mode.settings': 'Settings',
  'mode.ai': 'Pel',
  'mode.search': 'Search',

  'bookmarks.unavailable':
    'Browser bookmarks are available only in the extension, not the web version.',
  'bookmarks.permission':
    'Authorize access to show bookmarks from this browser.',
  'bookmarks.loading': 'Reading browser bookmarks…',
  'bookmarks.error': 'Could not read browser bookmarks. Try again.',
  'bookmarks.empty': 'No bookmarks in this browser yet.',
  'bookmarks.connected': 'Connected to browser bookmarks · {count} items.',
  'bookmarks.mock': 'Mock test bookmarks · not browser data',
  'bookmarks.authorize': 'Authorize bookmarks',
  'bookmarks.retry': 'Try again',

  'wallpaper.retry': 'Retry wallpaper',

  'language.title': 'Language',
  'language.description':
    'Changes apply immediately and are saved on this device.',
  'language.aria': 'Interface language',
  'language.quickAria': 'Quick language switch',
  'language.system': 'System',
  'language.zh': '简体中文',
  'language.en': 'English',

  'theme.mode.dark': 'Dark',
  'theme.mode.light': 'Light',
  'theme.mode.system': 'System',
  'theme.palette.default': 'Default',
  'theme.palette.flexoki': 'Paper & Ink',
  'theme.palette.rose-pine': 'Rosé Pine',
  'theme.palette.everforest': 'Everforest',
  'theme.palette.nord': 'Nord',
  'theme.palette.catppuccin': 'Catppuccin Latte',
  'theme.palette.kanagawa': 'Kanagawa',
  'theme.palette.tokyo-night': 'Tokyo Night',
  'theme.palette.gruvbox': 'Gruvbox',
  'theme.palette.solarized': 'Solarized',
  'theme.palette.ayu': 'Ayu',
  'theme.palette.one': 'One Dark',

  'onboarding.welcomeTitle': 'Welcome to',
  'onboarding.welcomeDescription': 'A local-first, quiet browser start page.',
  'onboarding.themeGroup': 'Appearance mode',
  'onboarding.paletteGroup': 'Featured palettes',
  'onboarding.directStart': 'Start now',
  'onboarding.startTour': 'Take the 30-second tour',
  'onboarding.stepAria': 'Step {step} of {total}',
  'onboarding.skip': 'Skip',
  'onboarding.previous': 'Back',
  'onboarding.next': 'Next',
  'onboarding.finish': 'Get started',
  'onboarding.step1.title': 'Search island',
  'onboarding.step1.description':
    'Switch search engines, type a keyword, or enter a URL to jump straight there.',
  'onboarding.step2.title': 'Navigation island and board',
  'onboarding.step2.description':
    'Keep favorite site categories and native browser bookmarks here. Expand the navigation island to open the half-screen category board.',
  'onboarding.step3.title': 'Appearance and settings',
  'onboarding.step3.description':
    'Choose from 12 themes, textures, wallpapers, and wordmark fonts, and move the navigation island left or right. You can also export local backups and inspect backup files.',
  'onboarding.step4.title': 'Pel assistant',
  'onboarding.step4.description':
    'Pel helps you find and organize local sites and bookmarks. It is entirely optional: add your own DeepSeek API key to enable it, and the start page keeps working without it.',

  'greeting.daily.0': 'Welcome back.',
  'greeting.daily.1': 'What would you like to do today?',
  'greeting.daily.2': 'A fresh page.',
  'greeting.daily.0.nickname': 'Welcome back, {name}.',
  'greeting.daily.1.nickname': '{name}, what would you like to do today?',
  'greeting.daily.2.nickname': 'A fresh page.',
  'greeting.time.night': 'Late night',
  'greeting.time.morning': 'Good morning',
  'greeting.time.afternoon': 'Good afternoon',
  'greeting.time.evening': 'Good evening',
  'greeting.accent.plain': '{greeting}.',
  'greeting.accent.nickname': '{greeting}, {name}.',
  'greeting.accent.birthday': 'Happy birthday',
  'greeting.accent.newYear': 'Happy New Year',
  'greeting.accent.doubleFestival': 'Happy Mid-Autumn and National Day',
  'greeting.accent.nationalDay': 'Happy National Day',
  'greeting.accent.laborDay': 'Happy Labor Day',
  'greeting.accent.springFestival': 'Happy Lunar New Year',
  'greeting.accent.lanternFestival': 'Happy Lantern Festival',
  'greeting.accent.dragonBoat': 'Wishing you a peaceful Dragon Boat Festival',
  'greeting.accent.midAutumn': 'Happy Mid-Autumn Festival',
  'greeting.accent.newYearsEve': "Happy New Year's Eve",
};

const dictionaries: Record<AppLanguage, Record<MessageKey, string>> = {
  'zh-CN': zhCN,
  en,
};

export type TranslationParams = Record<string, string | number>;

/** Simple `{name}` placeholders; missing values leave the placeholder intact. */
export function translate(
  language: AppLanguage,
  key: MessageKey,
  params?: TranslationParams,
): string {
  const template = dictionaries[language][key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/gu, (placeholder, name: string) =>
    Object.hasOwn(params, name) ? String(params[name]) : placeholder,
  );
}

import type { MessageKey } from '@oripel/core/i18n';
import type { ThemeMode, ThemePalette } from '@oripel/core/theme';

export const THEME_MODE_LABEL_KEYS = {
  dark: 'theme.mode.dark',
  light: 'theme.mode.light',
  system: 'theme.mode.system',
} as const satisfies Record<ThemeMode, MessageKey>;

export const THEME_PALETTE_LABEL_KEYS = {
  default: 'theme.palette.default',
  flexoki: 'theme.palette.flexoki',
  'rose-pine': 'theme.palette.rose-pine',
  everforest: 'theme.palette.everforest',
  nord: 'theme.palette.nord',
  catppuccin: 'theme.palette.catppuccin',
  kanagawa: 'theme.palette.kanagawa',
  'tokyo-night': 'theme.palette.tokyo-night',
  gruvbox: 'theme.palette.gruvbox',
  solarized: 'theme.palette.solarized',
  ayu: 'theme.palette.ayu',
  one: 'theme.palette.one',
} as const satisfies Record<ThemePalette, MessageKey>;

export const THEME_MODES = [
  { id: 'dark', label: '深色' },
  { id: 'light', label: '浅色' },
  { id: 'system', label: '跟随系统' },
] as const;

export const THEME_PALETTE_OPTIONS: readonly {
  id: ThemePalette;
  label: string;
  swatches: {
    light: readonly [string, string, string];
    dark: readonly [string, string, string];
  };
}[] = [
  {
    id: 'default',
    label: '默认',
    swatches: {
      light: ['#ffffff', '#e5e5e5', '#171717'],
      dark: ['#171717', '#262626', '#e5e5e5'],
    },
  },
  {
    id: 'flexoki',
    label: '纸墨',
    swatches: {
      light: ['#fffcf0', '#e6e4d9', '#af3029'],
      dark: ['#1c1b1a', '#282726', '#d14d41'],
    },
  },
  {
    id: 'rose-pine',
    label: '松玫',
    swatches: {
      light: ['#fffaf3', '#ebe1d8', '#286983'],
      dark: ['#2a273f', '#393552', '#ea9a97'],
    },
  },
  {
    id: 'everforest',
    label: '苍林',
    swatches: {
      light: ['#fdf6e3', '#e6e2cc', '#4e6b1b'],
      dark: ['#343f44', '#424e54', '#a7c080'],
    },
  },
  {
    id: 'nord',
    label: '极北',
    swatches: {
      light: ['#f5f7fa', '#d8dee9', '#4c6f99'],
      dark: ['#3b4252', '#434c5e', '#88c0d0'],
    },
  },
  {
    id: 'catppuccin',
    label: '拿铁',
    swatches: {
      light: ['#f7f8fa', '#dce0e8', '#7830dc'],
      dark: ['#242438', '#313244', '#b4befe'],
    },
  },
  {
    id: 'kanagawa',
    label: '神奈川',
    swatches: {
      light: ['#f2ecbc', '#e5ddb0', '#3d598a'],
      dark: ['#2a2a37', '#363646', '#7e9cd8'],
    },
  },
  {
    id: 'tokyo-night',
    label: '东京夜',
    swatches: {
      light: ['#ebecf0', '#d5d7e0', '#215cb5'],
      dark: ['#24283b', '#323854', '#7aa2f7'],
    },
  },
  {
    id: 'gruvbox',
    label: '复古陶',
    swatches: {
      light: ['#f2e5bc', '#e5d5a7', '#af3a03'],
      dark: ['#32302f', '#45403d', '#fe8019'],
    },
  },
  {
    id: 'solarized',
    label: '日光',
    swatches: {
      light: ['#eee8d5', '#e2dbc7', '#166094'],
      dark: ['#073642', '#114552', '#33b5ab'],
    },
  },
  {
    id: 'ayu',
    label: '晨雾',
    swatches: {
      light: ['#ffffff', '#e9edf2', '#a34d00'],
      dark: ['#242936', '#323846', '#ffcc66'],
    },
  },
  {
    id: 'one',
    label: '深空',
    swatches: {
      light: ['#f0f0f1', '#e2e3e5', '#245ec7'],
      dark: ['#2c313c', '#3a404d', '#61afef'],
    },
  },
];

export const PRIMARY_PALETTES = THEME_PALETTE_OPTIONS.slice(0, 6);
export const EXTRA_PALETTES = THEME_PALETTE_OPTIONS.slice(6);

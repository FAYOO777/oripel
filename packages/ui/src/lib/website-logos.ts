import {
  BookOpen,
  Cloud,
  Code2,
  Database,
  FileText,
  Folder,
  Globe,
  Home,
  Image,
  Link,
  NotebookPen,
  PenTool,
  Play,
  Search,
  Server,
  Settings,
  Shield,
  Terminal,
  Triangle,
  Wrench,
} from 'lucide-react';
import type { BrandIndexEntry } from '@oripel/core/brand-match';
import { loadBrandIcon } from 'virtual:oripel-brand-loader';

export const genericLogos = {
  globe: { title: '网站 / Globe', Icon: Globe },
  code: { title: '代码 / Code', Icon: Code2 },
  book: { title: '阅读 / Book', Icon: BookOpen },
  cloud: { title: '云 / Cloud', Icon: Cloud },
  database: { title: '数据库 / Database', Icon: Database },
  file: { title: '文档 / File', Icon: FileText },
  folder: { title: '文件夹 / Folder', Icon: Folder },
  home: { title: '首页 / Home', Icon: Home },
  image: { title: '图片 / Image', Icon: Image },
  link: { title: '链接 / Link', Icon: Link },
  notebook: { title: '笔记 / Notebook', Icon: NotebookPen },
  design: { title: '设计 / Design', Icon: PenTool },
  play: { title: '影音 / Play', Icon: Play },
  search: { title: '搜索 / Search', Icon: Search },
  server: { title: '服务器 / Server', Icon: Server },
  settings: { title: '设置 / Settings', Icon: Settings },
  shield: { title: '安全 / Shield', Icon: Shield },
  terminal: { title: '终端 / Terminal', Icon: Terminal },
  triangle: { title: '三角 / Triangle', Icon: Triangle },
  tools: { title: '工具 / Tools', Icon: Wrench },
};
export function genericLogo(id: string) {
  return genericLogos[id as keyof typeof genericLogos];
}
const brands = new Map<string, Promise<string | null>>();
export function brandPath(id: string): Promise<string | null> {
  let promise = brands.get(id);
  if (!promise) {
    promise = loadBrandIcon(id).catch(() => {
      brands.delete(id);
      return null;
    });
    brands.set(id, promise);
  }
  return promise;
}
let brandIndexPromise: Promise<readonly BrandIndexEntry[]> | undefined;
export function loadBrandIndex(): Promise<readonly BrandIndexEntry[]> {
  if (!brandIndexPromise) {
    brandIndexPromise = import('virtual:oripel-brand-index')
      .then((module) => module.default)
      .catch(() => {
        brandIndexPromise = undefined;
        return [];
      });
  }
  return brandIndexPromise;
}

import {
  BookOpen,
  Table2,
  HardDrive,
  Network,
  Download,
  Wallet,
  LayoutDashboard,
  Video,
  Sparkles,
  MessageSquare,
  Users,
  Music,
  Mail,
  Calendar,
  Cpu,
  Wifi,
  Router,
  Newspaper,
  ShoppingBag,
  GraduationCap,
  Briefcase,
  Star,
  Camera,
  Gamepad2,
  Headphones,
  Heart,
  ChartNoAxesColumn,
  Map as MapIcon,
  Monitor,
  Palette,
  Bookmark,
  Compass,
  Lock,
  Package,
  type LucideIcon,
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
import { isWebsiteIconId, type WebsiteIconId } from '@oripel/core/navigation';
import type { BrandIndexEntry } from '@oripel/core/brand-match';
import { loadBrandIcon, type BrandGeometry } from 'virtual:oripel-brand-loader';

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
  'book-open': { title: 'Book open', Icon: BookOpen },
  wrench: { title: 'Wrench', Icon: Wrench },
  sparkles: { title: 'Sparkles', Icon: Sparkles },
  'message-square': { title: 'Messages', Icon: MessageSquare },
  users: { title: 'People', Icon: Users },
  music: { title: 'Music', Icon: Music },
  mail: { title: 'Mail', Icon: Mail },
  calendar: { title: 'Calendar', Icon: Calendar },
  cpu: { title: 'Processor', Icon: Cpu },
  wifi: { title: 'Wi-Fi', Icon: Wifi },
  router: { title: 'Router', Icon: Router },
  newspaper: { title: 'News', Icon: Newspaper },
  'shopping-bag': { title: 'Shopping', Icon: ShoppingBag },
  'graduation-cap': { title: 'Education', Icon: GraduationCap },
  briefcase: { title: 'Work', Icon: Briefcase },
  star: { title: 'Star', Icon: Star },
  camera: { title: 'Camera', Icon: Camera },
  'gamepad-2': { title: 'Games', Icon: Gamepad2 },
  headphones: { title: 'Headphones', Icon: Headphones },
  heart: { title: 'Heart', Icon: Heart },
  'chart-no-axes-column': { title: 'Statistics', Icon: ChartNoAxesColumn },
  map: { title: 'Map', Icon: MapIcon },
  monitor: { title: 'Monitor', Icon: Monitor },
  palette: { title: 'Palette', Icon: Palette },
  bookmark: { title: 'Bookmark', Icon: Bookmark },
  compass: { title: 'Explore', Icon: Compass },
  lock: { title: 'Lock', Icon: Lock },
  package: { title: 'Package', Icon: Package },
  'table-2': { title: 'Table', Icon: Table2 },
  'hard-drive': { title: 'Hard drive', Icon: HardDrive },
  network: { title: 'Network', Icon: Network },
  download: { title: 'Download', Icon: Download },
  wallet: { title: 'Wallet', Icon: Wallet },
  'layout-dashboard': { title: 'Dashboard', Icon: LayoutDashboard },
  video: { title: 'Video', Icon: Video },
} satisfies Record<WebsiteIconId, { title: string; Icon: LucideIcon }>;
export function genericLogo(id: string) {
  return isWebsiteIconId(id) ? genericLogos[id] : undefined;
}
const brands = new Map<string, Promise<BrandGeometry | null>>();
export function brandGeometry(id: string): Promise<BrandGeometry | null> {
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

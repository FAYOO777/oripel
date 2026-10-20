import { Dexie, type Table } from 'dexie';

export interface Setting {
  key: 'greeting';
  value: string;
}

export interface Wallpaper {
  id: string;
  name: string;
  createdAt: number;
  size: number;
  width: number;
  height: number;
  thumbnail: Blob;
}

export interface WallpaperImage {
  id: string;
  blob: Blob;
}
export interface WebsiteIconImage {
  id: string;
  blob: Blob;
}

// Binary images live separately so listing thumbnails never loads full images.
class StartDatabase extends Dexie {
  settings!: Table<Setting, Setting['key']>;

  wallpapers!: Table<Wallpaper, string>;
  wallpaperImages!: Table<WallpaperImage, string>;
  websiteIcons!: Table<WebsiteIconImage, string>;

  constructor() {
    super('fff-start');
    this.version(1).stores({ settings: 'key' });
    this.version(2).stores({
      settings: 'key',
      wallpapers: 'id, createdAt',
      wallpaperImages: 'id',
    });
    this.version(3).stores({
      settings: 'key',
      wallpapers: 'id, createdAt',
      wallpaperImages: 'id',
      websiteIcons: 'id',
    });
  }
}

// IndexedDB opens lazily on the first query; importing this module writes no data.
export const db = new StartDatabase();

export { liveQuery } from 'dexie';

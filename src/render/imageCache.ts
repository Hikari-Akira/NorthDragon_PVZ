export type ImageLoadState =
  | { status: 'loading' }
  | { status: 'loaded'; image: HTMLImageElement }
  | { status: 'missing' };

export class AssetImageCache {
  private readonly cache = new Map<string, ImageLoadState>();

  get(path: string): ImageLoadState {
    const existing = this.cache.get(path);
    if (existing) {
      return existing;
    }

    const img = new Image();
    this.cache.set(path, { status: 'loading' });

    img.onload = () => {
      if (img.naturalWidth > 0) {
        this.cache.set(path, { status: 'loaded', image: img });
      } else {
        this.cache.set(path, { status: 'missing' });
      }
    };

    img.onerror = () => {
      this.cache.set(path, { status: 'missing' });
    };

    img.src = path;
    return { status: 'loading' };
  }
}

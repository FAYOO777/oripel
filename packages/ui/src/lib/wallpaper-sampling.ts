type RGB = readonly [number, number, number];
export type SamplingLayer = {
  mode: 'wallpaper' | 'solid';
  url: string;
  color: string;
  opacity: number;
};
export type GreetingArea = {
  width: number;
  height: number;
  x: number;
  y: number;
  textWidth: number;
  textHeight: number;
};
type Sample = {
  width: number;
  height: number;
  imageWidth: number;
  imageHeight: number;
  sums: Float32Array[];
};
const samples = new Map<string, Sample>();
const ink: RGB = [21, 24, 25];

// Called once on the already decoded resource, before publishing its URL.
// Summed-area tables make blur-neighbourhood sampling independent of image size.
export function rememberWallpaperSample(url: string, image: HTMLImageElement) {
  const canvas = document.createElement('canvas');
  try {
    const scale = Math.min(
      1,
      256 / Math.max(image.naturalWidth, image.naturalHeight),
    );
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return;
    context.drawImage(image, 0, 0, width, height);
    const { data } = context.getImageData(0, 0, width, height);
    const stride = width + 1;
    const sums = [0, 1, 2].map(() => new Float32Array(stride * (height + 1)));
    for (let y = 1; y <= height; y++) {
      const row = [0, 0, 0];
      for (let x = 1; x <= width; x++) {
        const pixel = ((y - 1) * width + x - 1) * 4;
        const alpha = data[pixel + 3]! / 255;
        for (let channel = 0; channel < 3; channel++) {
          row[channel]! +=
            data[pixel + channel]! * alpha + ink[channel]! * (1 - alpha);
          sums[channel]![y * stride + x] =
            sums[channel]![(y - 1) * stride + x]! + row[channel]!;
        }
      }
    }
    samples.set(url, {
      width,
      height,
      imageWidth: image.naturalWidth,
      imageHeight: image.naturalHeight,
      sums,
    });
  } catch {
    // A failed canvas read must never prevent the original wallpaper displaying.
  } finally {
    canvas.width = canvas.height = 0;
  }
}

export function forgetWallpaperSample(url: string) {
  samples.delete(url);
}

function rgb(hex: string): RGB {
  return [1, 3, 5].map((offset) =>
    parseInt(hex.slice(offset, offset + 2), 16),
  ) as unknown as RGB;
}
function luminance(color: RGB) {
  const linear = color.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return linear[0]! * 0.2126 + linear[1]! * 0.7152 + linear[2]! * 0.0722;
}

function pixel(
  sample: Sample,
  area: GreetingArea,
  x: number,
  y: number,
  blur: number,
): RGB {
  const pad = Math.ceil(blur * 3);
  const width = area.width + pad * 2,
    height = area.height + pad * 2;
  const cover = Math.max(
    width / sample.imageWidth,
    height / sample.imageHeight,
  );
  const sx =
    (((x + pad - (width - sample.imageWidth * cover) / 2) / cover) *
      sample.width) /
    sample.imageWidth;
  const sy =
    (((y + pad - (height - sample.imageHeight * cover) / 2) / cover) *
      sample.height) /
    sample.imageHeight;
  // A bounded box neighbourhood approximates the CSS Gaussian blur. Its
  // variance matches the requested radius; there is no full-image redraw.
  const rx =
    (((Math.sqrt(3) * blur) / cover) * sample.width) / sample.imageWidth;
  const ry =
    (((Math.sqrt(3) * blur) / cover) * sample.height) / sample.imageHeight;
  const x0 = Math.max(0, Math.min(sample.width - 1, Math.floor(sx - rx)));
  const y0 = Math.max(0, Math.min(sample.height - 1, Math.floor(sy - ry)));
  const x1 = Math.max(x0 + 1, Math.min(sample.width, Math.ceil(sx + rx + 1)));
  const y1 = Math.max(y0 + 1, Math.min(sample.height, Math.ceil(sy + ry + 1)));
  const stride = sample.width + 1;
  return sample.sums.map(
    (sum) =>
      (sum[y1 * stride + x1]! -
        sum[y0 * stride + x1]! -
        sum[y1 * stride + x0]! +
        sum[y0 * stride + x0]!) /
      ((x1 - x0) * (y1 - y0)),
  ) as unknown as RGB;
}

export function chooseGreetingColor(
  brightness: number,
  previous?: string,
): '#000000' | '#ffffff' {
  const black = (brightness + 0.05) / 0.05;
  const white = 1.05 / (brightness + 0.05);
  const best = black > white ? '#000000' : '#ffffff';
  if (previous === '#000000' || previous === '#ffffff') {
    const current = previous === '#000000' ? black : white;
    if (Math.max(black, white) <= current * 1.15) return previous;
  }
  return best;
}

export function sampleGreetingColor(
  layers: readonly SamplingLayer[],
  area: GreetingArea,
  overlay: number,
  blur: number,
  light: boolean,
  previous?: string,
) {
  let brightness = 0;
  const colors = layers.map((layer) => rgb(layer.color));
  for (let row = 0; row < 8; row++)
    for (let column = 0; column < 16; column++) {
      const x = area.x - 8 + ((column + 0.5) / 16) * (area.textWidth + 16);
      const y = area.y - 8 + ((row + 0.5) / 8) * (area.textHeight + 16);
      let color: RGB = ink;
      for (let index = 0; index < layers.length; index++) {
        const layer = layers[index]!;
        if (layer.opacity <= 0) continue;
        let next = colors[index]!;
        if (layer.mode === 'wallpaper') {
          const sample = samples.get(layer.url);
          if (!sample) return null;
          next = pixel(sample, area, x, y, blur).map(
            (value) => value * (1 - overlay) + (light ? 255 : 0) * overlay,
          ) as unknown as RGB;
        }
        color = color.map(
          (value, channel) =>
            value * (1 - layer.opacity) + next[channel]! * layer.opacity,
        ) as unknown as RGB;
      }
      brightness += luminance(color);
    }
  return chooseGreetingColor(brightness / 128, previous);
}

import type { ImageFormat, ProgressUpdate } from '../types';
import { getExtension } from '../utils/fileUtils';

const MAX_SIDE = 8192;
const MAX_PIXELS = 32_000_000;
const MIN_QUALITY = 0.05;
const MAX_QUALITY = 0.95;
const DEFAULT_PREFERRED_QUALITY = 0.85;
const DEFAULT_QUALITY_FLOOR = 0.3;
const MIN_SCALE = 0.05;
const MIN_PNG_SCALE = 0.005;
const QUALITY_ITERATIONS = 8;
const SCALE_ITERATIONS = 8;

const FORMAT_MIME: Record<ImageFormat, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

const ALPHA_CAPABLE_TYPES = new Set([
  'image/png',
  'image/webp',
  'image/gif',
  'image/svg+xml',
  'image/avif',
  'image/x-icon',
  'image/vnd.microsoft.icon',
]);

const ALPHA_CAPABLE_EXTENSIONS = new Set(['png', 'webp', 'gif', 'svg', 'avif', 'ico']);

export interface ImageCompressionResult {
  blob: Blob;
  mime: string;
  extension: ImageFormat;
  width: number;
  height: number;
  hitTarget: boolean;
  quality?: number;
  note?: string;
}

export interface ImageCompressionOptions {
  /** Never re-encode below this quality (0-1) in the final quality search. */
  qualityFloor?: number;
  /** Quality the resolution search aims for. Lowering it allows bigger images with more artifacts. */
  preferredQuality?: number;
  /** Never resize below this fraction of the original dimensions (0-1). */
  minScale?: number;
}

interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  dispose: () => void;
}

let webpSupport: boolean | null = null;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function supportsWebpEncoding(): boolean {
  if (webpSupport !== null) return webpSupport;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    webpSupport = canvas.toDataURL('image/webp').startsWith('data:image/webp');
  } catch {
    webpSupport = false;
  }
  return webpSupport;
}

function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(
        new Error(
          'This image could not be read. It may be corrupted, or your browser may not support this format.'
        )
      );
    image.src = url;
  });
}

async function decodeImage(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        dispose: () => bitmap.close(),
      };
    } catch {
      // Fall back to an <img> element for formats such as SVG.
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const image = await loadHtmlImage(url);
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    if (!width || !height) {
      throw new Error('This image has no readable dimensions. Try a JPG, PNG, or WebP file.');
    }
    return {
      source: image,
      width,
      height,
      dispose: () => URL.revokeObjectURL(url),
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Your browser could not create the compressed image.'));
      },
      mime,
      quality
    );
  });
}

/**
 * Draws the source into the target canvas using progressive halving. Browsers
 * produce noticeably cleaner edges from a large downscale this way than from a
 * single giant jump, which keeps small details and text looking sharp.
 */
function drawHighQuality(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  target: HTMLCanvasElement,
  targetContext: CanvasRenderingContext2D
): void {
  let current: CanvasImageSource = source;
  let currentWidth = sourceWidth;
  let currentHeight = sourceHeight;

  while (currentWidth > target.width * 2 || currentHeight > target.height * 2) {
    const nextWidth = Math.max(target.width, Math.round(currentWidth / 2));
    const nextHeight = Math.max(target.height, Math.round(currentHeight / 2));
    const step = document.createElement('canvas');
    step.width = nextWidth;
    step.height = nextHeight;
    const stepContext = step.getContext('2d');
    if (!stepContext) break;
    stepContext.imageSmoothingEnabled = true;
    stepContext.imageSmoothingQuality = 'high';
    stepContext.drawImage(current, 0, 0, nextWidth, nextHeight);
    current = step;
    currentWidth = nextWidth;
    currentHeight = nextHeight;
  }

  targetContext.drawImage(current, 0, 0, target.width, target.height);
}

function renderToCanvas(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  width: number,
  height: number,
  background: string | null
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Your browser could not prepare the image for compression.');

  if (background) {
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  drawHighQuality(source, sourceWidth, sourceHeight, canvas, context);
  return canvas;
}

function encodeAtSize(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  width: number,
  height: number,
  mime: string,
  quality: number
): Promise<Blob> {
  const canvas = renderToCanvas(
    source,
    sourceWidth,
    sourceHeight,
    width,
    height,
    mime === 'image/jpeg' ? '#ffffff' : null
  );
  return canvasToBlob(canvas, mime, quality);
}

/**
 * Finds the highest encoder quality that fits at a fixed size. The image is
 * scaled down only once, then encoded repeatedly, which avoids repeated
 * resampling and keeps every quality step identical.
 */
async function bestQualityAtSize(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  width: number,
  height: number,
  mime: string,
  targetBytes: number,
  minQuality: number,
  maxQuality: number,
  onStep?: (fraction: number) => void
): Promise<{ blob: Blob; quality: number } | null> {
  const floorQuality = clamp(minQuality, MIN_QUALITY, MAX_QUALITY);
  const ceilingQuality = clamp(maxQuality, floorQuality, MAX_QUALITY);
  const canvas = renderToCanvas(
    source,
    sourceWidth,
    sourceHeight,
    width,
    height,
    mime === 'image/jpeg' ? '#ffffff' : null
  );

  const floor = await canvasToBlob(canvas, mime, floorQuality);
  onStep?.(0);
  if (floor.size > targetBytes) return null;

  const ceiling = await canvasToBlob(canvas, mime, ceilingQuality);
  if (ceiling.size <= targetBytes) {
    onStep?.(1);
    return { blob: ceiling, quality: ceilingQuality };
  }

  let low = floorQuality;
  let high = ceilingQuality;
  let best: { blob: Blob; quality: number } = { blob: floor, quality: floorQuality };

  for (let i = 0; i < QUALITY_ITERATIONS; i += 1) {
    const mid = (low + high) / 2;
    const blob = await canvasToBlob(canvas, mime, mid);
    if (blob.size <= targetBytes) {
      best = { blob, quality: mid };
      low = mid;
    } else {
      high = mid;
    }
    onStep?.((i + 1) / QUALITY_ITERATIONS);
  }

  return best;
}

async function bestPngAtSize(
  source: CanvasImageSource,
  width: number,
  height: number,
  targetBytes: number,
  minScale: number,
  onStep?: (fraction: number) => void
): Promise<{ blob: Blob; width: number; height: number } | null> {
  const fullSize = await encodeAtSize(source, width, height, width, height, 'image/png', 1);
  onStep?.(0.08);
  if (fullSize.size <= targetBytes) {
    onStep?.(1);
    return { blob: fullSize, width, height };
  }

  const floorScale = Math.max(MIN_PNG_SCALE, Math.min(1, minScale));
  const floorWidth = Math.max(1, Math.round(width * floorScale));
  const floorHeight = Math.max(1, Math.round(height * floorScale));
  const floor = await encodeAtSize(source, width, height, floorWidth, floorHeight, 'image/png', 1);
  onStep?.(0.12);
  if (floor.size > targetBytes) return null;

  let low = floorScale;
  let high = 1;
  let best: { blob: Blob; width: number; height: number } = {
    blob: floor,
    width: floorWidth,
    height: floorHeight,
  };

  for (let i = 0; i < SCALE_ITERATIONS; i += 1) {
    const mid = (low + high) / 2;
    const nextWidth = Math.max(1, Math.round(width * mid));
    const nextHeight = Math.max(1, Math.round(height * mid));
    const blob = await encodeAtSize(
      source,
      width,
      height,
      nextWidth,
      nextHeight,
      'image/png',
      1
    );

    if (blob.size <= targetBytes) {
      best = { blob, width: nextWidth, height: nextHeight };
      low = mid;
    } else {
      high = mid;
    }

    onStep?.(0.12 + ((i + 1) / SCALE_ITERATIONS) * 0.88);
  }

  return best;
}

function sourceSupportsAlpha(file: File): boolean {
  return (
    ALPHA_CAPABLE_TYPES.has(file.type.toLowerCase()) ||
    ALPHA_CAPABLE_EXTENSIONS.has(getExtension(file.name))
  );
}

async function compressDecodedSource(
  decoded: DecodedImage,
  targetBytes: number,
  format: ImageFormat,
  notes: string[],
  report: (percent: number, stage: string) => void,
  options?: ImageCompressionOptions
): Promise<ImageCompressionResult> {
  const mime = FORMAT_MIME[format];
  const qualityFloor = clamp(
    options?.qualityFloor ?? DEFAULT_QUALITY_FLOOR,
    MIN_QUALITY,
    MAX_QUALITY
  );
  const minScale = clamp(options?.minScale ?? MIN_SCALE, MIN_SCALE, 1);
  const preferredQuality = clamp(
    options?.preferredQuality ?? DEFAULT_PREFERRED_QUALITY,
    qualityFloor,
    MAX_QUALITY
  );
  const qualityGuarded = minScale > MIN_SCALE + 0.001 || qualityFloor >= 0.8;

  let baseWidth = decoded.width;
  let baseHeight = decoded.height;
  const limitScale = Math.min(
    1,
    MAX_SIDE / Math.max(baseWidth, baseHeight),
    Math.sqrt(MAX_PIXELS / (baseWidth * baseHeight))
  );

  if (limitScale < 1) {
    baseWidth = Math.max(1, Math.round(baseWidth * limitScale));
    baseHeight = Math.max(1, Math.round(baseHeight * limitScale));
    notes.push('The image was scaled down to fit browser canvas limits.');
  }

  if (format === 'png') {
    report(8, 'Testing the original resolution…');
    const best = await bestPngAtSize(
      decoded.source,
      baseWidth,
      baseHeight,
      targetBytes,
      minScale,
      (fraction) => report(8 + fraction * 82, 'Finding the best lossless resolution…')
    );

    if (best) {
      report(100, 'Done');
      return {
        blob: best.blob,
        mime,
        extension: format,
        width: best.width,
        height: best.height,
        hitTarget: best.blob.size <= targetBytes,
        note: notes.length ? notes.join(' ') : undefined,
      };
    }

    const floorScale = Math.max(MIN_PNG_SCALE, Math.min(1, minScale));
    const fallbackWidth = Math.max(1, Math.round(baseWidth * floorScale));
    const fallbackHeight = Math.max(1, Math.round(baseHeight * floorScale));
    const fallback = await encodeAtSize(
      decoded.source,
      baseWidth,
      baseHeight,
      fallbackWidth,
      fallbackHeight,
      mime,
      1
    );

    if (fallback.size > targetBytes) {
      notes.push(
        qualityGuarded
          ? 'The target was too small to reach without shrinking the image further. This result keeps your quality setting; choose a larger target or switch to Fit size limit.'
          : 'The target was too small to reach. Try a larger size.'
      );
    }

    report(100, 'Done');
    return {
      blob: fallback,
      mime,
      extension: format,
      width: fallbackWidth,
      height: fallbackHeight,
      hitTarget: fallback.size <= targetBytes,
      note: notes.length ? notes.join(' ') : undefined,
    };
  }

  // Always encode from the original decoded source. Each step below reduces
  // dimensions by 10%, then repeats an eight-step binary search for quality.
  let scale = 1;
  let smallestFallback: {
    blob: Blob;
    width: number;
    height: number;
    quality: number;
  } | null = null;

  for (let step = 0; step <= 12 && scale >= minScale; step += 1) {
    const width = Math.max(1, Math.round(baseWidth * scale));
    const height = Math.max(1, Math.round(baseHeight * scale));
    const scalePercent = Math.round(scale * 100);
    report(
      8 + (step / 12) * 82,
      step === 0
        ? 'Testing the original resolution…'
        : `Trying ${scalePercent}% resolution…`
    );

    const candidate = await bestQualityAtSize(
      decoded.source,
      baseWidth,
      baseHeight,
      width,
      height,
      mime,
      targetBytes,
      qualityFloor,
      MAX_QUALITY,
      (fraction) =>
        report(
          8 + (step / 12) * 82 + (fraction / 12) * 82,
          step === 0
            ? 'Finding the best quality at the original resolution…'
            : `Finding quality at ${scalePercent}% resolution…`
        )
    );

    if (candidate) {
      if (!smallestFallback) {
        smallestFallback = { blob: candidate.blob, width, height, quality: candidate.quality };
      }
      if (candidate.blob.size <= targetBytes) {
        report(100, 'Done');
        return {
          blob: candidate.blob,
          mime,
          extension: format,
          width,
          height,
          hitTarget: true,
          quality: candidate.quality,
          note: notes.length ? notes.join(' ') : undefined,
        };
      }
    }

    scale = Math.max(minScale, scale * 0.9);
  }

  const fallbackWidth = Math.max(1, Math.round(baseWidth * minScale));
  const fallbackHeight = Math.max(1, Math.round(baseHeight * minScale));
  const fallback =
    smallestFallback ??
    (await (async () => {
      const blob = await encodeAtSize(
        decoded.source,
        baseWidth,
        baseHeight,
        fallbackWidth,
        fallbackHeight,
        mime,
        qualityFloor
      );
      return { blob, width: fallbackWidth, height: fallbackHeight, quality: qualityFloor };
    })());

  if (fallback.blob.size > targetBytes) {
    notes.push(
      qualityGuarded
        ? 'The target was too small to reach without heavy quality loss. This result protects the selected detail setting; choose a larger target or Fit size limit.'
        : 'The target was too small to reach. Try a larger size.'
    );
  }

  report(100, 'Done');
  return {
    blob: fallback.blob,
    mime,
    extension: format,
    width: fallback.width,
    height: fallback.height,
    hitTarget: fallback.blob.size <= targetBytes,
    quality: fallback.quality,
    note: notes.length ? notes.join(' ') : undefined,
  };
}

export async function compressImageToTarget(
  file: File,
  targetBytes: number,
  format: ImageFormat,
  onProgress?: (update: ProgressUpdate) => void,
  options?: ImageCompressionOptions
): Promise<ImageCompressionResult> {
  const report = (percent: number, stage: string) =>
    onProgress?.({ percent: Math.max(0, Math.min(100, percent)), stage });

  if (format === 'webp' && !supportsWebpEncoding()) {
    throw new Error('This browser cannot create WebP files. Choose JPG, JPEG, or PNG instead.');
  }

  report(3, 'Reading image…');
  const decoded = await decodeImage(file);
  const notes: string[] = [];
  const extension = getExtension(file.name);

  try {
    if (extension === 'gif') {
      notes.push('Animated GIFs are compressed to a still image.');
    } else if (extension === 'svg') {
      notes.push('The SVG was rasterized into a regular image.');
    }

    if ((format === 'jpg' || format === 'jpeg') && sourceSupportsAlpha(file)) {
      notes.push('Transparent areas were flattened onto white.');
    } else if (format === 'png') {
      notes.push('PNG is lossless; when needed, its size is reduced by lowering the resolution.');
    } else if (format === 'webp') {
      notes.push('WebP keeps transparency and usually compresses smaller than PNG.');
    }

    return await compressDecodedSource(decoded, targetBytes, format, notes, report, options);
  } finally {
    decoded.dispose();
  }
}

/**
 * Compresses a canvas that was already rendered elsewhere (for example a PDF
 * page). The canvas is read-only; the caller keeps ownership of it.
 */
export async function compressCanvasToTarget(
  canvas: HTMLCanvasElement,
  targetBytes: number,
  format: ImageFormat,
  onProgress?: (update: ProgressUpdate) => void,
  options?: ImageCompressionOptions
): Promise<ImageCompressionResult> {
  const report = (percent: number, stage: string) =>
    onProgress?.({ percent: Math.max(0, Math.min(100, percent)), stage });

  if (format === 'webp' && !supportsWebpEncoding()) {
    throw new Error('This browser cannot create WebP files. Choose JPG, JPEG, or PNG instead.');
  }

  report(2, 'Preparing page image…');
  return compressDecodedSource(
    {
      source: canvas,
      width: canvas.width,
      height: canvas.height,
      dispose: () => {},
    },
    targetBytes,
    format,
    [],
    report,
    options
  );
}

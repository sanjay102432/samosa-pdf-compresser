import { PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { ImageFormat, ProgressUpdate } from '../types';
import { formatFileSize } from '../utils/fileUtils';
import {
  compressCanvasToTarget,
  compressImageToTarget,
  type ImageCompressionOptions,
} from './imageEngine';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const MAX_RASTER_PAGES = 150;
const MIN_SCALE = 0.03;
const MIN_QUALITY = 0.05;
const MAX_QUALITY = 0.92;
const SCALE_SEARCH_QUALITY = 0.55;

export interface PdfCompressionResult {
  blob: Blob;
  pageCount: number;
  hitTarget: boolean;
  mode: 'optimized' | 'rasterized' | 'original';
  note?: string;
}

export interface ImageToPdfResult {
  blob: Blob;
  width: number;
  height: number;
  hitTarget: boolean;
  note?: string;
}

export interface PdfPageImageResult {
  pageNumber: number;
  blob: Blob;
  width: number;
  height: number;
  hitTarget: boolean;
  note?: string;
}

const MAX_PDF_PAGE_SIDE = 1440;
const PDF_IMAGE_ATTEMPTS = 4;
const PDF_OVERHEAD_BYTES = 2048;
const PDF_PAGE_IMAGE_SIDE_CAP = 2400;
const PDF_PAGE_IMAGE_MAX_SCALE = 2.5;

interface PageAsset {
  jpeg: Blob;
  pointWidth: number;
  pointHeight: number;
  pixelWidth: number;
  pixelHeight: number;
}

function toBlob(bytes: Uint8Array): Blob {
  return new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Your browser could not create a compressed PDF page.'));
      },
      mime,
      quality
    );
  });
}

async function optimizeStructure(file: File): Promise<{ blob: Blob; pageCount: number } | null> {
  try {
    const bytes = await file.arrayBuffer();
    const document = await PDFDocument.load(bytes, {
      ignoreEncryption: true,
      updateMetadata: false,
    });

    // Encrypted streams cannot be safely re-saved without the password.
    if (document.isEncrypted) return null;

    document.setTitle('');
    document.setAuthor('');
    document.setSubject('');
    document.setKeywords([]);
    document.setCreator('');
    document.setProducer('');

    const saved = await document.save({
      useObjectStreams: true,
      addDefaultPage: false,
    });

    return { blob: toBlob(saved), pageCount: document.getPageCount() };
  } catch {
    return null;
  }
}

function mapPdfError(error: unknown): Error {
  const name = (error as { name?: string } | null)?.name;
  if (name === 'PasswordException') {
    return new Error('This PDF is password-protected. Unlock it first, then try again.');
  }
  if (name === 'InvalidPDFException') {
    return new Error('This file is not a valid PDF, or it is corrupted.');
  }
  if (error instanceof Error) return error;
  return new Error('Could not read this PDF.');
}

async function renderPageAssets(
  pdf: Awaited<ReturnType<typeof pdfjsLib.getDocument>['promise']>,
  onProgress: (percent: number, stage: string) => void
): Promise<PageAsset[]> {
  const pageCount = pdf.numPages;
  const assets: PageAsset[] = [];
  const sideCap = pageCount > 40 ? 1400 : 2000;

  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const baseViewport = page.getViewport({ scale: 1 });
    const renderScale = Math.min(2, sideCap / Math.max(baseViewport.width, baseViewport.height));
    const viewport = page.getViewport({ scale: renderScale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(viewport.width));
    canvas.height = Math.max(1, Math.ceil(viewport.height));

    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Your browser could not prepare this PDF for compression.');

    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: context, viewport }).promise;

    const jpeg = await canvasToBlob(canvas, 'image/jpeg', 0.9);
    assets.push({
      jpeg,
      pointWidth: baseViewport.width,
      pointHeight: baseViewport.height,
      pixelWidth: canvas.width,
      pixelHeight: canvas.height,
    });

    page.cleanup();
    onProgress(
      10 + (pageNumber / pageCount) * 35,
      `Rendering page ${pageNumber} of ${pageCount}…`
    );
  }

  return assets;
}

async function buildRasterizedPdf(
  assets: PageAsset[],
  scale: number,
  quality: number,
  onPage?: (done: number, total: number) => void
): Promise<Blob> {
  const output = await PDFDocument.create();
  output.setTitle('');
  output.setAuthor('');
  output.setSubject('');
  output.setKeywords([]);
  output.setCreator('');
  output.setProducer('');

  for (let index = 0; index < assets.length; index += 1) {
    const asset = assets[index];
    const width = Math.max(1, Math.round(asset.pixelWidth * scale));
    const height = Math.max(1, Math.round(asset.pixelHeight * scale));
    const bitmap = await createImageBitmap(asset.jpeg);

    try {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d', { alpha: false });
      if (!context) throw new Error('Your browser could not prepare a PDF page.');

      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, width, height);
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      context.drawImage(bitmap, 0, 0, width, height);

      const jpeg = await canvasToBlob(canvas, 'image/jpeg', quality);
      const bytes = new Uint8Array(await jpeg.arrayBuffer());
      const image = await output.embedJpg(bytes);
      const page = output.addPage([asset.pointWidth, asset.pointHeight]);
      page.drawImage(image, {
        x: 0,
        y: 0,
        width: asset.pointWidth,
        height: asset.pointHeight,
      });
    } finally {
      bitmap.close();
    }

    onPage?.(index + 1, assets.length);
  }

  const saved = await output.save({ useObjectStreams: true, addDefaultPage: false });
  return toBlob(saved);
}

async function bestQualityAtScale(
  assets: PageAsset[],
  scale: number,
  targetBytes: number,
  iterations: number,
  onPage?: (done: number, total: number) => void
): Promise<{ blob: Blob; quality: number } | null> {
  const floor = await buildRasterizedPdf(assets, scale, MIN_QUALITY, onPage);
  if (floor.size > targetBytes) return null;

  let low = MIN_QUALITY;
  let high = MAX_QUALITY;
  let best: { blob: Blob; quality: number } = { blob: floor, quality: MIN_QUALITY };

  for (let i = 0; i < iterations; i += 1) {
    const mid = (low + high) / 2;
    const blob = await buildRasterizedPdf(assets, scale, mid, onPage);
    if (blob.size <= targetBytes) {
      best = { blob, quality: mid };
      low = mid;
    } else {
      high = mid;
    }
  }

  return best;
}

export async function compressPdfToTarget(
  file: File,
  targetBytes: number,
  onProgress?: (update: ProgressUpdate) => void
): Promise<PdfCompressionResult> {
  const report = (percent: number, stage: string) =>
    onProgress?.({ percent: Math.max(0, Math.min(100, percent)), stage });

  report(4, 'Optimizing PDF structure…');
  const structural = await optimizeStructure(file);

  if (structural && structural.blob.size <= targetBytes) {
    report(100, 'Done');
    return {
      blob: structural.blob,
      pageCount: structural.pageCount,
      hitTarget: true,
      mode: 'optimized',
      note: 'The PDF was optimized without rasterizing its pages, so text stays selectable.',
    };
  }

  report(8, 'Opening PDF…');
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false,
  });

  try {
    let pdf;
    try {
      pdf = await loadingTask.promise;
    } catch (error) {
      throw mapPdfError(error);
    }

    const pageCount = pdf.numPages;
    if (pageCount > MAX_RASTER_PAGES) {
      throw new Error(
        `This PDF has ${pageCount} pages. Target-size compression supports up to ${MAX_RASTER_PAGES} pages at a time. Split the PDF first, then try again.`
      );
    }

    const assets = await renderPageAssets(pdf, report);
    const qualityIterations = pageCount > 20 ? 4 : 6;
    const scaleIterations = pageCount > 20 ? 4 : 6;
    const totalPixels = assets.reduce(
      (sum, asset) => sum + asset.pixelWidth * asset.pixelHeight,
      0
    );

    const candidate: { smallest: Blob | null } = { smallest: null };
    const consider = (blob: Blob) => {
      if (!candidate.smallest || blob.size < candidate.smallest.size) {
        candidate.smallest = blob;
      }
    };

    if (structural) consider(structural.blob);

    // At full resolution a JPEG needs at least a small fraction of a byte per
    // pixel. Skip that expensive search when the target is clearly too small.
    if (totalPixels * 0.005 <= targetBytes) {
      report(48, 'Testing the best quality at full resolution…');
      const fullResolution = await bestQualityAtScale(
        assets,
        1,
        targetBytes,
        qualityIterations,
        (done, total) =>
          report(48, `Testing full-resolution quality — page ${done} of ${total}…`)
      );
      if (fullResolution) {
        report(100, 'Done');
        return {
          blob: fullResolution.blob,
          pageCount,
          hitTarget: true,
          mode: 'rasterized',
          note: 'Pages were re-rendered to reach your target size. Text may no longer be selectable.',
        };
      }
    }

    report(58, 'Checking the smallest usable resolution…');
    const smallestRaster = await buildRasterizedPdf(
      assets,
      MIN_SCALE,
      MIN_QUALITY,
      (done, total) => report(58, `Checking the smallest resolution — page ${done} of ${total}…`)
    );
    consider(smallestRaster);

    if (smallestRaster.size <= targetBytes) {
      report(64, 'Reducing page resolution to fit your target…');
      const minAtSearchQuality = await buildRasterizedPdf(
        assets,
        MIN_SCALE,
        SCALE_SEARCH_QUALITY,
        (done, total) =>
          report(64, `Reducing page resolution — page ${done} of ${total}…`)
      );
      consider(minAtSearchQuality);

      let bestScale = MIN_SCALE;
      if (minAtSearchQuality.size <= targetBytes) {
        let low = MIN_SCALE;
        let high = 1;

        for (let i = 0; i < scaleIterations; i += 1) {
          const mid = (low + high) / 2;
          const blob = await buildRasterizedPdf(
            assets,
            mid,
            SCALE_SEARCH_QUALITY,
            (done, total) =>
              report(
                64 + (i / scaleIterations) * 16,
                `Reducing page resolution — page ${done} of ${total}…`
              )
          );
          consider(blob);
          if (blob.size <= targetBytes) {
            bestScale = mid;
            low = mid;
          } else {
            high = mid;
          }
          report(
            64 + ((i + 1) / scaleIterations) * 16,
            'Reducing page resolution to fit your target…'
          );
        }
      }

      report(82, 'Fine-tuning PDF quality…');
      const best = await bestQualityAtScale(
        assets,
        bestScale,
        targetBytes,
        qualityIterations,
        (done, total) => report(82, `Fine-tuning PDF quality — page ${done} of ${total}…`)
      );
      if (best) {
        report(100, 'Done');
        return {
          blob: best.blob,
          pageCount,
          hitTarget: true,
          mode: 'rasterized',
          note: 'Pages were re-rendered to reach your target size. Text may no longer be selectable.',
        };
      }
    }

    report(90, 'Choosing the smallest result…');
    const fallback =
      candidate.smallest && candidate.smallest.size < file.size
        ? candidate.smallest
        : file;
    const hitTarget = fallback.size <= targetBytes;
    const keptOriginal = fallback === file;
    const keptStructure = !keptOriginal && structural && fallback === structural.blob;

    report(100, 'Done');
    return {
      blob: fallback,
      pageCount,
      hitTarget,
      mode: keptOriginal ? 'original' : keptStructure ? 'optimized' : 'rasterized',
      note: keptOriginal
        ? 'The target could not be reached, and recompression would have made the file larger. The original file was kept.'
        : hitTarget
          ? 'Pages were re-rendered at the smallest usable resolution to reach your target size. Text may no longer be selectable.'
          : `The target was too small to reach. The smallest result is ${formatFileSize(
              fallback.size
            )}. Try a larger size or split the PDF into fewer pages.`,
    };
  } finally {
    await loadingTask.destroy().catch(() => {});
  }
}

/**
 * Renders every page of a PDF to a separate image, compressing each page to the
 * target size. This powers PDF → JPG/PNG/WebP conversion.
 */
export async function renderPdfPagesToImages(
  file: File,
  format: ImageFormat,
  targetBytes: number,
  onProgress?: (update: ProgressUpdate) => void,
  options?: ImageCompressionOptions
): Promise<PdfPageImageResult[]> {
  const report = (percent: number, stage: string) =>
    onProgress?.({ percent: Math.max(0, Math.min(100, percent)), stage });

  report(2, 'Opening PDF…');
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    isEvalSupported: false,
  });

  try {
    let pdf;
    try {
      pdf = await loadingTask.promise;
    } catch (error) {
      throw mapPdfError(error);
    }

    const pageCount = pdf.numPages;
    if (pageCount > MAX_RASTER_PAGES) {
      throw new Error(
        `This PDF has ${pageCount} pages. PDF-to-image conversion supports up to ${MAX_RASTER_PAGES} pages at a time. Split the PDF first, then try again.`
      );
    }

    const results: PdfPageImageResult[] = [];

    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      const pageStart = 4 + ((pageNumber - 1) / pageCount) * 92;
      const pageSpan = 92 / pageCount;
      report(pageStart, `Rendering page ${pageNumber} of ${pageCount}…`);

      const page = await pdf.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const renderScale = Math.min(
        PDF_PAGE_IMAGE_MAX_SCALE,
        PDF_PAGE_IMAGE_SIDE_CAP / Math.max(baseViewport.width, baseViewport.height)
      );
      const viewport = page.getViewport({ scale: Math.max(0.1, renderScale) });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.ceil(viewport.width));
      canvas.height = Math.max(1, Math.ceil(viewport.height));
      const context = canvas.getContext('2d', { alpha: false });
      if (!context) throw new Error('Your browser could not prepare this PDF page.');

      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);

      try {
        await page.render({ canvasContext: context, viewport }).promise;
      } finally {
        page.cleanup();
      }

      const result = await compressCanvasToTarget(
        canvas,
        targetBytes,
        format,
        (update) =>
          report(
            pageStart + pageSpan * (0.15 + (update.percent / 100) * 0.85),
            `Page ${pageNumber} of ${pageCount} · ${update.stage}`
          ),
        options
      );

      results.push({
        pageNumber,
        blob: result.blob,
        width: result.width,
        height: result.height,
        hitTarget: result.hitTarget,
        note: result.note,
      });

      // Release the canvas backing store immediately; page results only keep
      // the encoded blob.
      canvas.width = 0;
      canvas.height = 0;
      report(pageStart + pageSpan, `Finished page ${pageNumber} of ${pageCount}`);
    }

    report(100, 'Done');
    return results;
  } finally {
    await loadingTask.destroy().catch(() => {});
  }
}

export async function compressImageToPdfTarget(
  file: File,
  targetBytes: number,
  onProgress?: (update: ProgressUpdate) => void,
  options?: ImageCompressionOptions
): Promise<ImageToPdfResult> {
  const report = (percent: number, stage: string) =>
    onProgress?.({ percent: Math.max(0, Math.min(100, percent)), stage });

  let imageTarget =
    targetBytes > PDF_OVERHEAD_BYTES * 4
      ? Math.max(512, targetBytes - PDF_OVERHEAD_BYTES)
      : Math.max(256, Math.floor(targetBytes * 0.8));
  let best: { blob: Blob; width: number; height: number } | null = null;

  for (let attempt = 0; attempt < PDF_IMAGE_ATTEMPTS; attempt += 1) {
    const bandStart = 5 + attempt * 18;
    report(
      bandStart,
      attempt === 0 ? 'Compressing the image for PDF…' : 'Shrinking the image to fit the PDF…'
    );

    const image = await compressImageToTarget(
      file,
      imageTarget,
      'jpg',
      (update) => {
        report(bandStart + (update.percent / 100) * 15, update.stage);
      },
      options
    );

    report(bandStart + 16, 'Building the PDF…');
    const document = await PDFDocument.create();
    document.setTitle('');
    document.setAuthor('');
    document.setSubject('');
    document.setKeywords([]);
    document.setCreator('');
    document.setProducer('');

    const bytes = new Uint8Array(await image.blob.arrayBuffer());
    const embedded = await document.embedJpg(bytes);
    const pageScale = Math.min(1, MAX_PDF_PAGE_SIDE / Math.max(image.width, image.height));
    const pageWidth = Math.max(1, image.width * pageScale);
    const pageHeight = Math.max(1, image.height * pageScale);
    const page = document.addPage([pageWidth, pageHeight]);
    page.drawImage(embedded, {
      x: 0,
      y: 0,
      width: pageWidth,
      height: pageHeight,
    });

    const saved = await document.save({ useObjectStreams: true, addDefaultPage: false });
    const blob = toBlob(saved);

    if (!best || blob.size < best.blob.size) {
      best = { blob, width: image.width, height: image.height };
    }

    if (blob.size <= targetBytes) {
      report(100, 'Done');
      return {
        blob,
        width: image.width,
        height: image.height,
        hitTarget: true,
        note: 'The image was embedded in a PDF as a compressed JPEG.',
      };
    }

    if (attempt < PDF_IMAGE_ATTEMPTS - 1) {
      imageTarget = Math.max(256, Math.floor(imageTarget * 0.7));
    }
  }

  if (!best) {
    throw new Error('Could not create a PDF from this image.');
  }

  report(100, 'Done');
  return {
    blob: best.blob,
    width: best.width,
    height: best.height,
    hitTarget: best.blob.size <= targetBytes,
    note: `The target was too small to reach. The smallest PDF is ${formatFileSize(
      best.blob.size
    )}. Try a larger size.`,
  };
}

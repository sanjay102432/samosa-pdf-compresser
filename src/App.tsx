import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import logo from './assets/logo.png';
import type {
  CompressionOutput,
  CompressorItem,
  ImageFormat,
  ImageOutputFormat,
  QualityMode,
  SizeUnit,
} from './types';
import {
  detectKind,
  downloadBlob,
  formatFileSize,
  generateId,
  getBaseName,
  getExtension,
  parseTargetBytes,
  targetLabel,
  uniqueName,
} from './utils/fileUtils';
import {
  compressImageToTarget,
  type ImageCompressionOptions,
} from './engines/imageEngine';
import {
  AlertIcon,
  CheckIcon,
  DownloadIcon,
  FileTextIcon,
  ImageIcon,
  PackageIcon,
  ShieldIcon,
  SparklesIcon,
  UploadIcon,
  XIcon,
} from './components/Icons';

const MAX_FILE_BYTES = 100 * 1024 * 1024;

const PRESETS = [
  { label: '20 KB', value: 20, unit: 'KB' as const },
  { label: '50 KB', value: 50, unit: 'KB' as const },
  { label: '100 KB', value: 100, unit: 'KB' as const },
  { label: '250 KB', value: 250, unit: 'KB' as const },
  { label: '500 KB', value: 500, unit: 'KB' as const },
  { label: '1 MB', value: 1, unit: 'MB' as const },
];

const ACCEPTED_TYPES =
  '.jpg,.jpeg,.png,.webp,.gif,.bmp,.avif,.svg,.ico,.pdf,image/*,application/pdf';

const IMAGE_FORMATS: ImageOutputFormat[] = ['jpg', 'jpeg', 'png', 'webp', 'pdf'];

const FORMAT_LABELS: Record<ImageOutputFormat, string> = {
  jpg: 'JPG',
  jpeg: 'JPEG',
  png: 'PNG',
  webp: 'WebP',
  pdf: 'PDF',
};

const FORMAT_MIME: Record<ImageFormat, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

let pdfEnginePromise: Promise<typeof import('./engines/pdfEngine')> | null = null;

async function loadPdfEngine(): Promise<typeof import('./engines/pdfEngine')> {
  if (!pdfEnginePromise) {
    pdfEnginePromise = import('./engines/pdfEngine').catch(async (firstError) => {
      pdfEnginePromise = null;
      await new Promise((resolve) => window.setTimeout(resolve, 500));
      try {
        return await import('./engines/pdfEngine');
      } catch {
        throw new Error(
          'The PDF tools could not load. Reload the page and try again; your file has not been uploaded.'
        );
      }
    });
  }
  return pdfEnginePromise;
}

function matchesImageFormat(file: File, format: ImageFormat): boolean {
  const extension = getExtension(file.name);
  const mime = file.type.toLowerCase();

  if (format === 'png') return mime === 'image/png' || extension === 'png';
  if (format === 'webp') return mime === 'image/webp' || extension === 'webp';
  return mime === 'image/jpeg' || extension === 'jpg' || extension === 'jpeg';
}

function clearResult(item: CompressorItem): CompressorItem {
  return {
    ...item,
    status: 'ready',
    progress: 0,
    stage: undefined,
    outputs: [],
    errors: [],
  };
}

function Spinner({ className = '' }: { className?: string }) {
  return (
    <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" className="opacity-25" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export default function App() {
  const [items, setItems] = useState<CompressorItem[]>([]);
  const [targetValue, setTargetValue] = useState('250');
  const [unit, setUnit] = useState<SizeUnit>('KB');
  const [imageFormats, setImageFormats] = useState<ImageOutputFormat[]>(['jpg']);
  const [qualityMode, setQualityMode] = useState<QualityMode>('balanced');
  const [exportPdfPages, setExportPdfPages] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [zipping, setZipping] = useState(false);
  const [error, setError] = useState('');
  const dragDepth = useRef(0);
  const lastTargetBytes = useRef<number | null>(null);
  const itemsRef = useRef<CompressorItem[]>([]);
  itemsRef.current = items;

  const numericTarget = Number.parseFloat(targetValue);
  const targetBytes = Number.isFinite(numericTarget) ? parseTargetBytes(numericTarget, unit) : 0;
  const targetValid = targetBytes >= 1024 && targetBytes <= MAX_FILE_BYTES;

  const hasPdf = items.some((item) => item.kind === 'pdf');
  const hasImage = items.some((item) => item.kind === 'image');
  const noImageFormats = hasImage && imageFormats.length === 0;
  const totalInputSize = items.reduce((sum, item) => sum + item.file.size, 0);

  const outputs = useMemo(
    () => items.flatMap((item) => item.outputs),
    [items]
  );
  const itemsWithOutputs = useMemo(
    () => items.filter((item) => item.outputs.length > 0),
    [items]
  );
  const errorEntries = useMemo(
    () =>
      items.flatMap((item) =>
        item.errors.map((message, index) => ({
          id: `${item.id}-${index}`,
          name: item.file.name,
          message,
        }))
      ),
    [items]
  );
  const workingItem = items.find((item) => item.status === 'working');
  const completedCount = items.filter(
    (item) => item.status === 'done' || item.status === 'error'
  ).length;
  const overallProgress = items.length
    ? Math.round(
        ((completedCount + (workingItem ? workingItem.progress / 100 : 0)) / items.length) * 100
      )
    : 0;

  const totalOriginal = itemsWithOutputs.reduce((sum, item) => sum + item.file.size, 0);
  const totalOutput = outputs.reduce((sum, output) => sum + output.blob.size, 0);
  const savedPercent =
    totalOriginal > 0 && totalOutput < totalOriginal
      ? Math.max(0, Math.round((1 - totalOutput / totalOriginal) * 100))
      : 0;

  useEffect(() => {
    if (lastTargetBytes.current === null) {
      lastTargetBytes.current = targetBytes;
      return;
    }
    if (lastTargetBytes.current === targetBytes) return;
    lastTargetBytes.current = targetBytes;
    setItems((previous) => previous.map(clearResult));
    setError('');
  }, [targetBytes]);

  useEffect(() => {
    if (hasPdf) void loadPdfEngine().catch(() => {});
  }, [hasPdf]);

  useEffect(
    () => () => {
      itemsRef.current.forEach((item) => {
        if (item.preview) URL.revokeObjectURL(item.preview);
      });
    },
    []
  );

  const addFiles = useCallback(
    (incoming: FileList | File[]) => {
      if (processing) return;

      const existing = new Set(
        items.map((item) => `${item.file.name}:${item.file.size}:${item.file.lastModified}`)
      );
      const accepted: CompressorItem[] = [];
      const messages: string[] = [];

      for (const file of Array.from(incoming)) {
        const kind = detectKind(file);
        if (!kind) {
          messages.push(`${file.name} is not an image or PDF.`);
          continue;
        }
        if (file.size > MAX_FILE_BYTES) {
          messages.push(`${file.name} is larger than 100 MB.`);
          continue;
        }

        const key = `${file.name}:${file.size}:${file.lastModified}`;
        if (existing.has(key)) {
          messages.push(`${file.name} is already in the list.`);
          continue;
        }
        existing.add(key);

        accepted.push({
          id: generateId(),
          file,
          kind,
          preview: kind === 'image' ? URL.createObjectURL(file) : undefined,
          status: 'ready',
          progress: 0,
          outputs: [],
          errors: [],
        });
      }

      if (accepted.length > 0) {
        setItems((previous) => [...previous.map(clearResult), ...accepted]);
      }
      setError(messages.join(' '));
    },
    [items, processing]
  );

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files?.length) addFiles(event.target.files);
    event.target.value = '';
  };

  const handleDragEnter = (event: React.DragEvent) => {
    event.preventDefault();
    dragDepth.current += 1;
    setDragging(true);
  };

  const handleDragOver = (event: React.DragEvent) => {
    event.preventDefault();
  };

  const handleDragLeave = (event: React.DragEvent) => {
    event.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  };

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    if (event.dataTransfer.files.length) addFiles(event.dataTransfer.files);
  };

  const removeItem = (id: string) => {
    if (processing) return;
    const item = items.find((entry) => entry.id === id);
    if (item?.preview) URL.revokeObjectURL(item.preview);
    setItems((previous) => previous.filter((entry) => entry.id !== id).map(clearResult));
    setError('');
  };

  const clearAll = () => {
    if (processing) return;
    items.forEach((item) => {
      if (item.preview) URL.revokeObjectURL(item.preview);
    });
    setItems([]);
    setError('');
  };

  const choosePreset = (value: number, presetUnit: SizeUnit) => {
    if (processing) return;
    setTargetValue(String(value));
    setUnit(presetUnit);
  };

  const changeUnit = (nextUnit: SizeUnit) => {
    if (processing || nextUnit === unit) return;
    const numeric = Number.parseFloat(targetValue);
    if (Number.isFinite(numeric) && numeric > 0) {
      const bytes = parseTargetBytes(numeric, unit);
      const converted = nextUnit === 'MB' ? bytes / (1024 * 1024) : bytes / 1024;
      setTargetValue(String(Number(converted.toFixed(2))));
    }
    setUnit(nextUnit);
  };

  const toggleImageFormat = (format: ImageOutputFormat) => {
    if (processing) return;
    setImageFormats((previous) =>
      previous.includes(format)
        ? previous.filter((entry) => entry !== format)
        : [...previous, format]
    );
    setItems((previous) => previous.map(clearResult));
    setError('');
  };

  const chooseQualityMode = (mode: QualityMode) => {
    if (processing || mode === qualityMode) return;
    setQualityMode(mode);
    setItems((previous) => previous.map(clearResult));
    setError('');
  };

  const toggleExportPdfPages = () => {
    if (processing) return;
    setExportPdfPages((previous) => !previous);
    setItems((previous) => previous.map(clearResult));
    setError('');
  };

  const handleCompress = async () => {
    if (processing || items.length === 0) return;
    if (!targetValid) {
      setError('Enter a target size between 1 KB and 100 MB.');
      return;
    }
    if (noImageFormats) {
      setError('Choose at least one output format for your images.');
      return;
    }

    setError('');
    setProcessing(true);
    setItems((previous) => previous.map(clearResult));

    const usedNames = new Set<string>();
    const queue = items;
    const imageOptions: ImageCompressionOptions | undefined =
      qualityMode === 'quality'
        ? { qualityFloor: 0.85, preferredQuality: 0.92, minScale: 0.5 }
        : undefined;

    for (const item of queue) {
      setItems((previous) =>
        previous.map((entry) =>
          entry.id === item.id
            ? {
                ...entry,
                status: 'working',
                progress: 0,
                stage: 'Preparing…',
                outputs: [],
                errors: [],
              }
            : entry
        )
      );

      const updateProgress = (percent: number, stage: string) => {
        setItems((previous) =>
          previous.map((entry) =>
            entry.id === item.id ? { ...entry, progress: percent, stage } : entry
          )
        );
      };

      const created: CompressionOutput[] = [];
      const problems: string[] = [];
      const base = getBaseName(item.file.name);
      const suffix = targetLabel(targetBytes);

      try {
        if (item.kind === 'pdf') {
          const rasterFormats = exportPdfPages
            ? imageFormats.filter((format): format is ImageFormat => format !== 'pdf')
            : [];
          const tasks: Array<'pdf' | ImageFormat> = ['pdf', ...rasterFormats];

          for (let taskIndex = 0; taskIndex < tasks.length; taskIndex += 1) {
            const task = tasks[taskIndex];
            const label = task === 'pdf' ? 'PDF' : FORMAT_LABELS[task];
            const taskProgress = (percent: number, stage: string) =>
              updateProgress(
                ((taskIndex + percent / 100) / tasks.length) * 100,
                `${label} · ${stage}`
              );

            try {
              if (task === 'pdf') {
                if (item.file.size <= targetBytes) {
                  created.push({
                    id: generateId(),
                    name: uniqueName(item.file.name, usedNames),
                    blob: item.file,
                    mime: 'application/pdf',
                    originalSize: item.file.size,
                    targetBytes,
                    hitTarget: true,
                    note: 'Already under your target, so the original file was kept.',
                  });
                  taskProgress(100, 'Done');
                } else {
                  const { compressPdfToTarget } = await loadPdfEngine();
                  const result = await compressPdfToTarget(item.file, targetBytes, (update) =>
                    taskProgress(update.percent, update.stage)
                  );

                  created.push({
                    id: generateId(),
                    name: uniqueName(`${base}-${suffix}.pdf`, usedNames),
                    blob: result.blob,
                    mime: 'application/pdf',
                    originalSize: item.file.size,
                    targetBytes,
                    hitTarget: result.hitTarget,
                    note: result.note,
                    pageCount: result.pageCount,
                  });
                }
                continue;
              }

              const { renderPdfPagesToImages } = await loadPdfEngine();
              const pages = await renderPdfPagesToImages(
                item.file,
                task,
                targetBytes,
                (update) => taskProgress(update.percent, update.stage),
                imageOptions
              );

              if (pages.length === 0) {
                problems.push(`${label}: This PDF has no pages to render.`);
                continue;
              }

              for (const page of pages) {
                created.push({
                  id: generateId(),
                  name: uniqueName(`${base}-page-${page.pageNumber}-${suffix}.${task}`, usedNames),
                  blob: page.blob,
                  mime: FORMAT_MIME[task],
                  originalSize: item.file.size,
                  targetBytes,
                  hitTarget: page.hitTarget,
                  note: `Page ${page.pageNumber} of ${pages.length} extracted from the PDF.${
                    page.note ? ` ${page.note}` : ''
                  }`,
                  width: page.width,
                  height: page.height,
                });
              }
              taskProgress(100, 'Done');
            } catch (caught) {
              const message =
                caught instanceof Error
                  ? caught.message
                  : 'Something went wrong while creating this output.';
              problems.push(`${label}: ${message}`);
            }
          }
        } else {
          const formats = imageFormats;

          for (let index = 0; index < formats.length; index += 1) {
            const format = formats[index];
            const label = FORMAT_LABELS[format];
            const formatProgress = (percent: number, stage: string) =>
              updateProgress(
                ((index + percent / 100) / formats.length) * 100,
                `${label} · ${stage}`
              );

            try {
              if (format === 'pdf') {
                const { compressImageToPdfTarget } = await loadPdfEngine();
                const result = await compressImageToPdfTarget(
                  item.file,
                  targetBytes,
                  (update) => formatProgress(update.percent, update.stage),
                  imageOptions
                );

                created.push({
                  id: generateId(),
                  name: uniqueName(`${base}-${suffix}.pdf`, usedNames),
                  blob: result.blob,
                  mime: 'application/pdf',
                  originalSize: item.file.size,
                  targetBytes,
                  hitTarget: result.hitTarget,
                  note: result.note,
                  width: result.width,
                  height: result.height,
                  pageCount: 1,
                });
                continue;
              }

              if (matchesImageFormat(item.file, format) && item.file.size <= targetBytes) {
                created.push({
                  id: generateId(),
                  name: uniqueName(
                    formats.length === 1 ? `${base}.${format}` : `${base}-${suffix}.${format}`,
                    usedNames
                  ),
                  blob: item.file,
                  mime: FORMAT_MIME[format],
                  originalSize: item.file.size,
                  targetBytes,
                  hitTarget: true,
                  note: 'Already under your target, so the original image was kept.',
                });
                formatProgress(100, 'Done');
                continue;
              }

              const result = await compressImageToTarget(
                item.file,
                targetBytes,
                format,
                (update) => formatProgress(update.percent, update.stage),
                imageOptions
              );
              const keepOriginal =
                matchesImageFormat(item.file, format) && result.blob.size >= item.file.size;

              created.push({
                id: generateId(),
                name: uniqueName(`${base}-${suffix}.${format}`, usedNames),
                blob: keepOriginal ? item.file : result.blob,
                mime: keepOriginal ? FORMAT_MIME[format] : result.mime,
                originalSize: item.file.size,
                targetBytes,
                hitTarget: keepOriginal ? item.file.size <= targetBytes : result.hitTarget,
                note: keepOriginal
                  ? 'Compression would have made the file larger, so the original was kept.'
                  : result.note,
                width: keepOriginal ? undefined : result.width,
                height: keepOriginal ? undefined : result.height,
                quality: keepOriginal ? undefined : result.quality,
              });
            } catch (caught) {
              const message =
                caught instanceof Error
                  ? caught.message
                  : 'Something went wrong while creating this format.';
              problems.push(`${label}: ${message}`);
            }
          }
        }
      } catch (caught) {
        const message =
          caught instanceof Error
            ? caught.message
            : 'Something went wrong while compressing this file.';
        problems.push(message);
      }

      const status = created.length > 0 ? 'done' : 'error';
      setItems((previous) =>
        previous.map((entry) =>
          entry.id === item.id
            ? {
                ...entry,
                status,
                progress: status === 'done' ? 100 : 0,
                stage: status === 'done' ? 'Done' : undefined,
                outputs: created,
                errors: problems,
              }
            : entry
        )
      );
    }

    setProcessing(false);
  };

  const handleDownloadAll = async () => {
    if (outputs.length === 0 || zipping) return;
    if (outputs.length === 1) {
      downloadBlob(outputs[0].blob, outputs[0].name);
      return;
    }

    setZipping(true);
    try {
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      outputs.forEach((output) => zip.file(output.name, output.blob));
      const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
      downloadBlob(blob, `samosafiles-${targetLabel(targetBytes)}-${outputs.length}-files.zip`);
    } catch {
      setError('Could not create the ZIP file. Download the files individually instead.');
    } finally {
      setZipping(false);
    }
  };

  const targetError =
    targetValue.trim() === ''
      ? 'Enter a target size to continue.'
      : !targetValid
        ? 'Use a target between 1 KB and 100 MB.'
        : '';

  return (
    <div className="min-h-screen bg-[#fbf8f4] text-stone-900">
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-40 left-1/2 h-[28rem] w-[52rem] -translate-x-1/2 rounded-full bg-orange-200/40 blur-3xl" />
        <div className="absolute bottom-0 right-0 h-80 w-80 translate-x-1/3 translate-y-1/3 rounded-full bg-amber-100/70 blur-3xl" />
      </div>

      <header className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-6">
        <div className="flex items-center gap-3">
          <img src={logo} alt="SamosaFiles logo" className="h-11 w-11 rounded-2xl object-contain shadow-lg shadow-orange-500/25" />
          <div>
            <p className="text-lg font-extrabold leading-none tracking-tight">
              Samosa<span className="text-orange-600">Files</span>
            </p>
            <p className="mt-1 text-xs font-medium text-stone-500">
              Image &amp; PDF size compressor
            </p>
          </div>
        </div>
        <div className="hidden items-center gap-2 rounded-full border border-stone-200 bg-white/80 px-3 py-1.5 text-xs font-semibold text-stone-600 shadow-sm sm:flex">
          <ShieldIcon className="h-4 w-4 text-emerald-600" />
          Runs entirely in your browser
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 pb-20">
        <section className="mx-auto max-w-3xl pb-10 pt-4 text-center sm:pt-8">
          <span className="inline-flex items-center gap-2 rounded-full border border-orange-200 bg-orange-50 px-3 py-1 text-xs font-bold text-orange-700">
            <SparklesIcon className="h-3.5 w-3.5" />
            One tool. One job. The size you need.
          </span>
          <h1 className="mt-5 text-4xl font-black tracking-tight text-stone-950 sm:text-5xl md:text-6xl">
            Make any image or PDF{' '}
            <span className="text-orange-600">fit your size limit.</span>
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-stone-600 sm:text-lg">
            Drop a file, choose a limit like{' '}
            <strong className="font-semibold text-stone-800">250 KB</strong> or{' '}
            <strong className="font-semibold text-stone-800">20 KB</strong>, and download the
            best-quality JPG, PNG, WebP, or PDF that fits. Pick one format or several — even an
            image and a PDF together. No accounts, no uploads, no extra tools.
          </p>
        </section>

        {error && (
          <div
            role="alert"
            className="mb-6 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="min-w-0 flex-1">{error}</p>
            <button
              type="button"
              onClick={() => setError('')}
              className="rounded-lg p-1 text-red-500 transition hover:bg-red-100"
              aria-label="Dismiss message"
            >
              <XIcon className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
          <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-[0_24px_70px_-40px_rgba(41,37,36,0.45)] sm:p-7">
            <div className="flex items-start gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-orange-100 text-sm font-black text-orange-700">
                1
              </span>
              <div>
                <h2 className="text-lg font-bold tracking-tight">Add your files</h2>
                <p className="mt-0.5 text-sm text-stone-500">
                  Images and PDFs, up to 100 MB each.
                </p>
              </div>
            </div>

            <label
              htmlFor="file-input"
              onDragEnter={handleDragEnter}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              className={`mt-5 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-5 py-9 text-center transition ${
                dragging
                  ? 'border-orange-400 bg-orange-50'
                  : 'border-stone-300 bg-stone-50/70 hover:border-orange-300 hover:bg-orange-50/40'
              }`}
            >
              <input
                id="file-input"
                type="file"
                multiple
                accept={ACCEPTED_TYPES}
                onChange={handleInputChange}
                disabled={processing}
                className="sr-only"
              />
              <span
                className={`flex h-14 w-14 items-center justify-center rounded-2xl transition ${
                  dragging
                    ? 'bg-orange-500 text-white'
                    : 'bg-white text-orange-600 shadow-sm ring-1 ring-stone-200'
                }`}
              >
                <UploadIcon className="h-6 w-6" />
              </span>
              <span className="mt-4 text-sm font-bold text-stone-800">
                {dragging ? 'Drop your files here' : 'Drag & drop files here'}
              </span>
              <span className="mt-1 text-xs text-stone-500">
                or <span className="font-semibold text-orange-600">browse from your device</span>
              </span>
              <span className="mt-4 flex flex-wrap justify-center gap-1.5">
                {['JPG', 'JPEG', 'PNG', 'WebP', 'GIF', 'BMP', 'AVIF', 'SVG', 'PDF'].map((format) => (
                  <span
                    key={format}
                    className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-bold text-stone-400 ring-1 ring-stone-200"
                  >
                    {format}
                  </span>
                ))}
              </span>
            </label>

            {items.length > 0 && (
              <div className="mt-5">
                <div className="flex items-center justify-between gap-3 px-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                    {items.length} file{items.length === 1 ? '' : 's'} ·{' '}
                    {formatFileSize(totalInputSize)}
                  </p>
                  <button
                    type="button"
                    onClick={clearAll}
                    disabled={processing}
                    className="rounded-lg px-2 py-1 text-xs font-semibold text-stone-500 transition hover:bg-stone-100 hover:text-stone-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Remove all
                  </button>
                </div>

                <ul className="mt-2 space-y-2">
                  {items.map((item) => (
                    <FileRow
                      key={item.id}
                      item={item}
                      disabled={processing}
                      onRemove={removeItem}
                    />
                  ))}
                </ul>
              </div>
            )}
          </section>

          <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-[0_24px_70px_-40px_rgba(41,37,36,0.45)] sm:p-7">
            <div className="flex items-start gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-orange-100 text-sm font-black text-orange-700">
                2
              </span>
              <div>
                <h2 className="text-lg font-bold tracking-tight">Choose a size and formats</h2>
                <p className="mt-0.5 text-sm text-stone-500">
                  Every generated file will be compressed to fit under this limit.
                </p>
              </div>
            </div>

            <div className="mt-5">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                  Quick presets
                </p>
                <p className="text-[11px] text-stone-400">Tap to select</p>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {PRESETS.map((preset) => {
                  const presetBytes = parseTargetBytes(preset.value, preset.unit);
                  const selected = targetValid && targetBytes === presetBytes;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => choosePreset(preset.value, preset.unit)}
                      disabled={processing}
                      aria-pressed={selected}
                      className={`rounded-xl border px-2 py-2.5 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                        selected
                          ? 'border-orange-600 bg-orange-600 text-white shadow-md shadow-orange-600/20'
                          : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-orange-300 hover:bg-orange-50 hover:text-orange-700'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mt-5">
              <label
                htmlFor="target-size"
                className="text-[11px] font-bold uppercase tracking-wider text-stone-500"
              >
                Custom limit
              </label>
              <div className="mt-2 flex items-center rounded-2xl border border-stone-300 bg-white p-1.5 transition focus-within:border-orange-400 focus-within:ring-2 focus-within:ring-orange-100">
                <input
                  id="target-size"
                  type="number"
                  min="1"
                  step="any"
                  inputMode="decimal"
                  value={targetValue}
                  onChange={(event) => setTargetValue(event.target.value)}
                  disabled={processing}
                  placeholder="250"
                  className="min-w-0 flex-1 rounded-xl border-0 bg-transparent px-3 py-2 text-lg font-black text-stone-900 outline-none placeholder:text-stone-300 disabled:opacity-60"
                />
                <div className="flex shrink-0 rounded-xl bg-stone-100 p-1">
                  {(['KB', 'MB'] as const).map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => changeUnit(option)}
                      disabled={processing}
                      aria-pressed={unit === option}
                      className={`rounded-lg px-3 py-1.5 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                        unit === option
                          ? 'bg-white text-stone-900 shadow-sm'
                          : 'text-stone-500 hover:text-stone-800'
                      }`}
                    >
                      {option}
                    </button>
                  ))}
                </div>
              </div>
              {targetError && (
                <p className="mt-1.5 text-xs font-medium text-red-600">{targetError}</p>
              )}
            </div>

            <div className="mt-5">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                  Output formats
                </p>
                <p className="text-[11px] text-stone-400">Pick one or more</p>
              </div>
              <div className="mt-2 grid grid-cols-5 gap-1.5">
                {IMAGE_FORMATS.map((format) => {
                  const selected = imageFormats.includes(format);
                  return (
                    <button
                      key={format}
                      type="button"
                      onClick={() => toggleImageFormat(format)}
                      disabled={processing}
                      aria-pressed={selected}
                      className={`rounded-xl border px-1 py-2 text-[11px] font-bold transition disabled:cursor-not-allowed disabled:opacity-50 sm:text-xs ${
                        selected
                          ? 'border-orange-600 bg-orange-600 text-white shadow-md shadow-orange-600/20'
                          : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-orange-300 hover:bg-orange-50 hover:text-orange-700'
                      }`}
                    >
                      {FORMAT_LABELS[format]}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-stone-400">
                Images can be saved in several formats at once. PDF files always produce a
                compressed PDF; use the PDF page option below to export JPG, PNG, or WebP pages.
              </p>
              {noImageFormats && (
                <p className="mt-1.5 text-xs font-medium text-red-600">
                  Choose at least one format for your images.
                </p>
              )}
            </div>

            {hasPdf && (
              <label
                htmlFor="pdf-page-images"
                className="mt-4 flex cursor-pointer items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-3 transition hover:border-amber-300"
              >
                <input
                  id="pdf-page-images"
                  type="checkbox"
                  checked={exportPdfPages}
                  onChange={toggleExportPdfPages}
                  disabled={processing}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-orange-600 disabled:cursor-not-allowed"
                />
                <span className="min-w-0">
                  <span className="block text-xs font-bold text-amber-900">
                    Also export each PDF page as an image
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-relaxed text-amber-800">
                    Uses the JPG, PNG, and WebP formats selected above — one file per page. Very
                    large PDFs take longer and create many files.
                  </span>
                </span>
              </label>
            )}
            {exportPdfPages && !imageFormats.some((format) => format !== 'pdf') && (
              <p className="mt-1.5 text-xs font-medium text-amber-700">
                Select JPG, PNG, or WebP above to create page images.
              </p>
            )}

            <div className="mt-5">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                  Image quality
                </p>
                <p className="text-[11px] text-stone-400">
                  {qualityMode === 'balanced' ? 'Size first' : 'Detail first'}
                </p>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'balanced', label: 'Fit size limit', hint: 'Smaller files' },
                    { id: 'quality', label: 'Keep quality', hint: 'May exceed limit' },
                  ] as const
                ).map((option) => {
                  const selected = qualityMode === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      onClick={() => chooseQualityMode(option.id)}
                      disabled={processing}
                      aria-pressed={selected}
                      className={`rounded-xl border px-2.5 py-2 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${
                        selected
                          ? 'border-orange-600 bg-orange-600 text-white shadow-md shadow-orange-600/20'
                          : 'border-stone-200 bg-stone-50 text-stone-700 hover:border-orange-300 hover:bg-orange-50 hover:text-orange-700'
                      }`}
                    >
                      <span className="block text-xs font-bold">{option.label}</span>
                      <span
                        className={`mt-0.5 block text-[10px] font-medium ${
                          selected ? 'text-orange-100' : 'text-stone-400'
                        }`}
                      >
                        {option.hint}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-stone-400">
                {qualityMode === 'balanced'
                  ? 'Images are resized and re-encoded as needed to stay under your limit.'
                  : 'Keeps more detail and avoids heavy resizing. If the limit is too small, the result is marked Best effort instead of being crushed.'}
              </p>
            </div>

            <div className="mt-4 rounded-2xl bg-stone-900 p-4 text-white">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400">
                    {qualityMode === 'balanced' ? 'Output limit' : 'Output target'}
                  </p>
                  <p className="mt-0.5 text-2xl font-black">
                    {qualityMode === 'balanced' ? '≤ ' : 'target '}
                    {targetValid ? formatFileSize(targetBytes) : '—'}
                  </p>
                </div>
                <div className="text-right text-[11px] leading-relaxed text-stone-400">
                  <p>{targetValid ? `${targetBytes.toLocaleString()} bytes` : 'Enter a valid size'}</p>
                  <p>{qualityMode === 'balanced' ? 'per output file' : 'may be exceeded'}</p>
                </div>
              </div>
            </div>

            {hasPdf && (
              <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-800">
                PDF pages are exported as raster images, so text is no longer selectable. Page
                images can be larger than a text-based PDF.
              </p>
            )}

            {hasImage && (
              <p className="mt-3 rounded-xl bg-sky-50 px-3 py-2 text-[11px] leading-relaxed text-sky-800">
                JPEG flattens transparency onto white. PNG and WebP keep it. PNG is lossless, so
                choose JPG or WebP if you need smaller file size. A PDF output embeds the image
                as a compressed JPEG.
              </p>
            )}

            <button
              type="button"
              onClick={handleCompress}
              disabled={processing || items.length === 0 || !targetValid || noImageFormats}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-orange-600 px-5 py-3.5 text-sm font-bold text-white shadow-lg shadow-orange-600/25 transition hover:bg-orange-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-stone-300 disabled:shadow-none"
            >
              {processing ? (
                <>
                  <Spinner className="h-4 w-4" />
                  Compressing…
                </>
              ) : (
                <>
                  <SparklesIcon className="h-4 w-4" />
                  {items.length === 0
                    ? 'Compress to target size'
                    : `Compress ${items.length} file${items.length === 1 ? '' : 's'} to ${
                        qualityMode === 'balanced' ? '≤ ' : 'target '
                      }${targetValid ? formatFileSize(targetBytes) : 'target'}`}
                </>
              )}
            </button>
            <p className="mt-2 text-center text-[11px] leading-relaxed text-stone-400">
              {qualityMode === 'balanced'
                ? 'Output is the highest quality that fits under your limit.'
                : 'Quality mode keeps more detail. Results that cannot fit are marked Best effort.'}
            </p>
          </section>
        </div>

        {processing && (
          <section className="mt-6 rounded-3xl border border-orange-200 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex items-center gap-3">
              <Spinner className="h-5 w-5 shrink-0 text-orange-600" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-stone-800">
                  {workingItem ? `Compressing ${workingItem.file.name}` : 'Getting ready…'}
                </p>
                <p className="truncate text-xs text-stone-500">
                  {workingItem?.stage || 'Preparing your files…'}
                </p>
              </div>
              <span className="text-sm font-black text-orange-600">{overallProgress}%</span>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-stone-100">
              <div
                className="h-full rounded-full bg-orange-500 transition-all duration-300"
                style={{ width: `${overallProgress}%` }}
              />
            </div>
            <p className="mt-2 text-xs text-stone-500">
              {completedCount} of {items.length} files finished
            </p>
          </section>
        )}

        {!processing && outputs.length > 0 && (
          <section className="mt-6 overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-[0_24px_70px_-40px_rgba(41,37,36,0.45)]">
            <div className="flex flex-col gap-4 border-b border-stone-100 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
              <div>
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-600">
                  <CheckIcon className="h-3.5 w-3.5" />
                  Compression complete
                </p>
                <h2 className="mt-1 text-xl font-bold tracking-tight">
                  {outputs.length} file{outputs.length === 1 ? '' : 's'} ready
                </h2>
                <p className="mt-1 text-sm text-stone-500">
                  {itemsWithOutputs.length} source{itemsWithOutputs.length === 1 ? '' : 's'} ·{' '}
                  {formatFileSize(totalOriginal)} in →{' '}
                  <span className="font-bold text-stone-800">{formatFileSize(totalOutput)}</span>{' '}
                  out
                  {savedPercent > 0 && (
                    <span className="ml-1 font-semibold text-emerald-600">
                      ({savedPercent}% smaller)
                    </span>
                  )}
                </p>
              </div>
              {outputs.length > 1 && (
                <button
                  type="button"
                  onClick={handleDownloadAll}
                  disabled={zipping}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-stone-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {zipping ? <Spinner className="h-4 w-4" /> : <PackageIcon className="h-4 w-4" />}
                  {zipping ? 'Creating ZIP…' : 'Download all (.zip)'}
                </button>
              )}
            </div>

            <ul className="divide-y divide-stone-100">
              {itemsWithOutputs.flatMap((item) =>
                item.outputs.map((output) => <ResultRow key={output.id} output={output} />)
              )}
            </ul>
          </section>
        )}

        {!processing && errorEntries.length > 0 && (
          <section className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:p-5">
            <p className="flex items-center gap-2 text-sm font-bold text-amber-900">
              <AlertIcon className="h-4 w-4" />
              {errorEntries.length} output{errorEntries.length === 1 ? '' : 's'} could not be
              created
            </p>
            <ul className="mt-2 space-y-1.5">
              {errorEntries.map((entry) => (
                <li key={entry.id} className="text-xs leading-relaxed text-amber-800">
                  <span className="font-semibold">{entry.name}:</span> {entry.message}
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="mt-12 grid gap-4 sm:grid-cols-3">
          {[
            {
              icon: <UploadIcon className="h-5 w-5" />,
              title: 'Drop a file',
              text: 'Add an image or PDF straight from your device.',
            },
            {
              icon: <SparklesIcon className="h-5 w-5" />,
              title: 'Pick a limit and formats',
              text: 'Choose 20 KB, 250 KB, or any size, plus one or more output formats.',
            },
            {
              icon: <DownloadIcon className="h-5 w-5" />,
              title: 'Download',
              text: 'Get every format you selected, each under your limit.',
            },
          ].map((step) => (
            <div
              key={step.title}
              className="rounded-2xl border border-stone-200 bg-white/70 p-4"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-100 text-orange-600">
                {step.icon}
              </div>
              <h3 className="mt-3 text-sm font-bold text-stone-800">{step.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-stone-500">{step.text}</p>
            </div>
          ))}
        </section>

        <div className="mt-8 flex flex-col items-center gap-3 rounded-3xl border border-emerald-200 bg-emerald-50/70 px-5 py-5 text-center sm:flex-row sm:text-left">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
            <ShieldIcon className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-emerald-900">
              Your files never leave your device
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-emerald-700">
              Compression runs with your browser&apos;s own image and PDF engines. No server, no
              upload, no tracking.
            </p>
          </div>
        </div>
      </main>

      <footer className="border-t border-stone-200/80 py-8 text-center text-xs text-stone-400">
        <p>SamosaFiles — a small, focused tool for image and PDF size limits.</p>
        <p className="mt-1">Local processing · No uploads · Free to use</p>
      </footer>
    </div>
  );
}

function FileRow({
  item,
  disabled,
  onRemove,
}: {
  item: CompressorItem;
  disabled: boolean;
  onRemove: (id: string) => void;
}) {
  return (
    <li className="rounded-2xl border border-stone-200 bg-stone-50/80 p-3">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white ring-1 ring-stone-200">
          {item.preview ? (
            <img src={item.preview} alt="" className="h-full w-full object-cover" />
          ) : item.kind === 'image' ? (
            <ImageIcon className="h-5 w-5 text-orange-500" />
          ) : (
            <FileTextIcon className="h-5 w-5 text-red-500" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-stone-800">{item.file.name}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-stone-500">
            <span>{formatFileSize(item.file.size)}</span>
            <span className="text-stone-300">•</span>
            <span>{item.kind === 'pdf' ? 'PDF' : 'Image'}</span>
            {item.status === 'done' && (
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-600">
                <CheckIcon className="h-3 w-3" /> {item.outputs.length} output
                {item.outputs.length === 1 ? '' : 's'}
              </span>
            )}
            {item.status === 'done' && item.errors.length > 0 && (
              <span className="font-semibold text-amber-600">
                {item.errors.length} failed
              </span>
            )}
            {item.status === 'error' && (
              <span className="font-semibold text-red-600">Failed</span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => onRemove(item.id)}
          disabled={disabled}
          aria-label={`Remove ${item.file.name}`}
          className="shrink-0 rounded-lg p-2 text-stone-400 transition hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <XIcon className="h-4 w-4" />
        </button>
      </div>

      {item.status === 'working' && (
        <div className="mt-3">
          <div className="flex items-center justify-between gap-3 text-[11px] font-medium text-stone-500">
            <span className="truncate">{item.stage || 'Compressing…'}</span>
            <span>{Math.round(item.progress)}%</span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-stone-200">
            <div
              className="h-full rounded-full bg-orange-500 transition-all duration-300"
              style={{ width: `${item.progress}%` }}
            />
          </div>
        </div>
      )}

      {item.errors.length > 0 && (
        <ul className="mt-2 space-y-1 rounded-lg bg-red-50 px-2.5 py-1.5 text-[11px] leading-relaxed text-red-700">
          {item.errors.map((message, index) => (
            <li key={index}>{message}</li>
          ))}
        </ul>
      )}
    </li>
  );
}

function ResultRow({ output }: { output: CompressionOutput }) {
  const [previewUrl, setPreviewUrl] = useState('');
  const savedPercent =
    output.originalSize > 0
      ? Math.max(0, Math.round((1 - output.blob.size / output.originalSize) * 100))
      : 0;
  const isPdf = output.mime === 'application/pdf';
  const extension = getExtension(output.name);

  useEffect(() => {
    if (isPdf) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(output.blob);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [output.blob, isPdf]);

  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-stone-100">
          {isPdf ? (
            <FileTextIcon className="h-5 w-5 text-red-500" />
          ) : previewUrl ? (
            <img src={previewUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <ImageIcon className="h-5 w-5 text-orange-500" />
          )}
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-sm font-semibold text-stone-800">{output.name}</p>
            <span className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-stone-500">
              {extension || 'File'}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                output.hitTarget
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-amber-100 text-amber-700'
              }`}
            >
              {output.hitTarget ? 'Under target' : 'Best effort'}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-stone-500">
            {formatFileSize(output.originalSize)} →{' '}
            <span className="font-semibold text-stone-700">
              {formatFileSize(output.blob.size)}
            </span>
            {savedPercent > 0 && <> · {savedPercent}% smaller</>}
            {output.width && output.height ? ` · ${output.width}×${output.height}px` : ''}
            {output.quality !== undefined
              ? ` · ${Math.round(output.quality * 100)}% quality`
              : extension === 'png'
                ? ' · lossless PNG'
                : ''}
            {output.pageCount
              ? ` · ${output.pageCount} page${output.pageCount === 1 ? '' : 's'}`
              : ''}
          </p>
          {output.note && (
            <p className="mt-1 text-[11px] leading-relaxed text-stone-400">{output.note}</p>
          )}
        </div>
      </div>
      <button
        type="button"
        onClick={() => downloadBlob(output.blob, output.name)}
        className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-orange-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-orange-700"
      >
        <DownloadIcon className="h-4 w-4" />
        Download
      </button>
    </li>
  );
}

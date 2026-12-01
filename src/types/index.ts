export type FileKind = 'image' | 'pdf';

export type SizeUnit = 'KB' | 'MB';

export type ItemStatus = 'ready' | 'working' | 'done' | 'error';

export type ImageFormat = 'jpg' | 'jpeg' | 'png' | 'webp';

export type ImageOutputFormat = ImageFormat | 'pdf';

export type QualityMode = 'balanced' | 'quality';

export interface ProgressUpdate {
  percent: number;
  stage: string;
}

export interface CompressionOutput {
  id: string;
  name: string;
  blob: Blob;
  mime: string;
  originalSize: number;
  targetBytes: number;
  hitTarget: boolean;
  note?: string;
  width?: number;
  height?: number;
  quality?: number;
  pageCount?: number;
}

export interface CompressorItem {
  id: string;
  file: File;
  kind: FileKind;
  preview?: string;
  status: ItemStatus;
  progress: number;
  stage?: string;
  outputs: CompressionOutput[];
  errors: string[];
}

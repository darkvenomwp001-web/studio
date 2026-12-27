'use client';

const DEFAULT_CLOUDINARY_CLOUD_NAME = 'dlq4fidb0';
const DEFAULT_CLOUDINARY_UPLOAD_PRESET = 'DARKVENOM01';

export type CloudinaryResourceType = 'image' | 'video' | 'raw' | 'auto';

const MAX_IMAGE_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB pre-compression safety cap
const MAX_VIDEO_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB safety cap
const SKIP_COMPRESSION_THRESHOLD_BYTES = 160 * 1024; // Leave already-small images untouched
const DEFAULT_MAX_IMAGE_DIMENSION = 1600;
const DEFAULT_IMAGE_QUALITY = 0.82;

export function getCloudinaryConfig(): { cloudName: string; uploadPreset: string } {
  const cloudName =
    (process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || '').trim() ||
    DEFAULT_CLOUDINARY_CLOUD_NAME;
  const uploadPreset =
    (process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET || '').trim() ||
    DEFAULT_CLOUDINARY_UPLOAD_PRESET;

  return { cloudName, uploadPreset };
}

/**
 * Compresses & resizes large raster images client-side before uploading to Cloudinary
 * so high-traffic bursts upload faster and consume far less bandwidth and storage.
 */
async function compressImageBeforeUpload(
  file: File | Blob,
  maxDimension = DEFAULT_MAX_IMAGE_DIMENSION,
  quality = DEFAULT_IMAGE_QUALITY
): Promise<File | Blob> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return file;
  const mime = (file.type || '').toLowerCase();
  if (!mime.startsWith('image/')) return file;
  // Preserve animations (GIF) and vectors (SVG) untouched
  if (mime === 'image/gif' || mime === 'image/svg+xml') return file;
  if (file.size <= SKIP_COMPRESSION_THRESHOLD_BYTES) return file;

  try {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image decode failed'));
        el.src = objectUrl;
      });

      const origW = img.naturalWidth || img.width;
      const origH = img.naturalHeight || img.height;
      if (!origW || !origH) return file;

      const scale = Math.min(1, maxDimension / Math.max(origW, origH));
      const targetW = Math.max(1, Math.round(origW * scale));
      const targetH = Math.max(1, Math.round(origH * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return file;

      ctx.drawImage(img, 0, 0, targetW, targetH);

      // Prefer WebP when supported for best quality/size ratio; fall back to JPEG
      const outputType = 'image/webp';
      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(resolve, outputType, quality);
      });

      if (!blob) {
        const jpegBlob = await new Promise<Blob | null>((resolve) => {
          canvas.toBlob(resolve, 'image/jpeg', quality);
        });
        if (!jpegBlob || jpegBlob.size >= file.size) return file;
        return file instanceof File
          ? new File([jpegBlob], file.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' })
          : jpegBlob;
      }

      if (blob.size >= file.size) return file;
      return file instanceof File
        ? new File([blob], file.name.replace(/\.[^.]+$/, '.webp'), { type: outputType })
        : blob;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return file;
  }
}

function validateUploadSize(file: File | Blob, resourceType: CloudinaryResourceType) {
  const mime = (file.type || '').toLowerCase();
  const isVideo = resourceType === 'video' || mime.startsWith('video/');
  if (isVideo && file.size > MAX_VIDEO_UPLOAD_BYTES) {
    throw new Error('Video is too large. Please keep videos under 50 MB.');
  }
  if (!isVideo && file.size > MAX_IMAGE_UPLOAD_BYTES) {
    throw new Error('Image is too large. Please choose an image under 15 MB.');
  }
}

export interface UploadCloudinaryOptions {
  maxDimension?: number;
  quality?: number;
  skipCompression?: boolean;
}

export async function uploadToCloudinary(
  file: File | Blob,
  resourceType: CloudinaryResourceType = 'auto',
  options?: UploadCloudinaryOptions
): Promise<string> {
  validateUploadSize(file, resourceType);

  const mime = (file.type || '').toLowerCase();
  const shouldCompress =
    !options?.skipCompression &&
    (resourceType === 'image' || (resourceType === 'auto' && mime.startsWith('image/')));

  const uploadPayload = shouldCompress
    ? await compressImageBeforeUpload(
        file,
        options?.maxDimension ?? DEFAULT_MAX_IMAGE_DIMENSION,
        options?.quality ?? DEFAULT_IMAGE_QUALITY
      )
    : file;

  const { cloudName, uploadPreset } = getCloudinaryConfig();
  const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${resourceType}/upload`;

  const attemptUpload = async (): Promise<string> => {
    const formData = new FormData();
    formData.append('file', uploadPayload);
    formData.append('upload_preset', uploadPreset);

    const response = await fetch(endpoint, {
      method: 'POST',
      body: formData,
    });

    let data: any = null;
    try {
      data = await response.json();
    } catch {
      const err = new Error(`Cloudinary upload failed (${response.status})`) as Error & {
        status?: number;
      };
      err.status = response.status;
      throw err;
    }

    if (!response.ok || !data?.secure_url) {
      const err = new Error(
        data?.error?.message || `Cloudinary upload failed (${response.status})`
      ) as Error & { status?: number };
      err.status = response.status;
      throw err;
    }

    return String(data.secure_url);
  };

  try {
    return await attemptUpload();
  } catch (err: any) {
    const status = err?.status;
    const isTransient = !status || status === 429 || status >= 500;
    if (!isTransient) throw err;
    await new Promise((resolve) => setTimeout(resolve, 650));
    return attemptUpload();
  }
}

export interface CloudinaryTransformOptions {
  width?: number;
  quality?: 'auto' | 'auto:good' | 'auto:eco' | 'auto:low';
}

/**
 * Injects Cloudinary CDN optimization transforms (`f_auto,q_auto,c_limit,w_...`)
 * into uploaded Cloudinary image URLs without double-transforming existing transforms.
 */
export function optimizeCloudinaryUrl(
  url?: string | null,
  options: CloudinaryTransformOptions = {}
): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed.includes('res.cloudinary.com') || !trimmed.includes('/image/upload/')) {
    return trimmed;
  }

  const marker = '/image/upload/';
  const idx = trimmed.indexOf(marker);
  if (idx === -1) return trimmed;

  const afterMarker = trimmed.slice(idx + marker.length);
  // Skip if URL already carries transformation directives before version/publicId
  const firstSegment = afterMarker.split('/')[0] || '';
  if (
    firstSegment.includes(',') ||
    /^(f_|q_|w_|h_|c_|dpr_|e_|ar_)/.test(firstSegment)
  ) {
    return trimmed;
  }

  const parts = ['f_auto', `q_${options.quality || 'auto:good'}`];
  if (options.width && Number.isFinite(options.width) && options.width > 0) {
    parts.push('c_limit', `w_${Math.round(options.width)}`);
  }

  return `${trimmed.slice(0, idx + marker.length)}${parts.join(',')}/${afterMarker}`;
}

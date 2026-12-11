'use client';

const DEFAULT_CLOUDINARY_CLOUD_NAME = 'dlq4fidb0';
const DEFAULT_CLOUDINARY_UPLOAD_PRESET = 'DARKVENOM01';

export type CloudinaryResourceType = 'image' | 'video' | 'raw' | 'auto';

export function getCloudinaryConfig(): { cloudName: string; uploadPreset: string } {
  const cloudName =
    (process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || '').trim() ||
    DEFAULT_CLOUDINARY_CLOUD_NAME;
  const uploadPreset =
    (process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET || '').trim() ||
    DEFAULT_CLOUDINARY_UPLOAD_PRESET;

  return { cloudName, uploadPreset };
}

export async function uploadToCloudinary(
  file: File | Blob,
  resourceType: CloudinaryResourceType = 'auto'
): Promise<string> {
  const { cloudName, uploadPreset } = getCloudinaryConfig();

  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', uploadPreset);

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/${resourceType}/upload`,
    {
      method: 'POST',
      body: formData,
    }
  );

  let data: any = null;
  try {
    data = await response.json();
  } catch {
    throw new Error(`Cloudinary upload failed (${response.status})`);
  }

  if (!response.ok || !data?.secure_url) {
    throw new Error(
      data?.error?.message || `Cloudinary upload failed (${response.status})`
    );
  }

  return String(data.secure_url);
}

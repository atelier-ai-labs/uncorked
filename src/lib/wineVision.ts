import * as ImageManipulator from 'expo-image-manipulator';
import { supabase } from './supabase';
import { ExtractedWineProfile, WineLog } from '../types/database';

export interface CompressedPhoto {
  uri: string;
  base64: string;
  mimeType: string;
}

export interface ResolveSignedPhotoOptions {
  forceRefresh?: boolean;
}

const MAX_BASE64_LENGTH = 4_000_000; // ~3 MB max
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BUCKET_MARKER = '/bottle-photos/';
const SIGNED_URL_TTL_SECONDS = 3600;
const CACHE_EXPIRY_BUFFER_MS = 5 * 60 * 1000;
const BASE64_CHUNK_CHARS = 65536; // Must be a multiple of 4

interface CachedSignedUrl {
  signedUrl: string;
  expiresAt: number;
}

const signedUrlCache = new Map<string, CachedSignedUrl>();

/**
 * Clears the in-memory signed bottle photo URL cache (e.g. on sign-out).
 */
export function clearSignedPhotoUrlCache(): void {
  signedUrlCache.clear();
}

function extractObjectPath(photoUrl: string): string | null {
  const markerIdx = photoUrl.indexOf(BUCKET_MARKER);
  if (markerIdx === -1) return null;
  const rawPath = photoUrl
    .slice(markerIdx + BUCKET_MARKER.length)
    .split('?')[0]
    .trim();
  return rawPath || null;
}

async function decodeBase64Chunked(base64: string): Promise<ArrayBuffer> {
  const clean = base64.replace(/\s+/g, '');
  if (!clean) return new ArrayBuffer(0);

  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const totalBytes = Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
  const buffer = new ArrayBuffer(totalBytes);
  const bytes = new Uint8Array(buffer);

  let byteOffset = 0;
  for (let charOffset = 0; charOffset < clean.length; charOffset += BASE64_CHUNK_CHARS) {
    const chunk = clean.slice(charOffset, charOffset + BASE64_CHUNK_CHARS);
    const decoded = atob(chunk);
    for (let i = 0; i < decoded.length && byteOffset < totalBytes; i++) {
      bytes[byteOffset++] = decoded.charCodeAt(i);
    }
    if (charOffset + BASE64_CHUNK_CHARS < clean.length) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  }

  return buffer;
}

/**
 * Resize and compress a camera/gallery photo to ~1024px width JPEG (0.75 quality).
 * Strips EXIF location/device metadata and keeps payload well under size limits.
 */
export async function compressBottlePhoto(uri: string): Promise<CompressedPhoto> {
  const manipulated = await ImageManipulator.manipulateAsync(
    uri,
    [{ resize: { width: 1024 } }],
    {
      compress: 0.75,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    }
  );

  if (!manipulated.base64) {
    throw new Error('Failed to encode bottle photo.');
  }

  if (manipulated.base64.length > MAX_BASE64_LENGTH) {
    throw new Error('Compressed image exceeds the 3 MB security limit.');
  }

  return {
    uri: manipulated.uri,
    base64: manipulated.base64,
    mimeType: 'image/jpeg',
  };
}

/**
 * Extracts a server-provided `{ error }` JSON message from `supabase.functions.invoke`
 * responses, including non-2xx `FunctionsHttpError` `Response` contexts.
 */
export async function extractEdgeFunctionErrorMessage(
  error: unknown,
  data: unknown,
  fallback: string
): Promise<string> {
  if (
    data &&
    typeof data === 'object' &&
    'error' in data &&
    typeof (data as { error?: unknown }).error === 'string' &&
    (data as { error: string }).error.trim()
  ) {
    return (data as { error: string }).error.trim();
  }

  const ctx =
    error && typeof error === 'object' && 'context' in error
      ? (error as { context?: unknown }).context
      : null;
  if (ctx && typeof ctx === 'object') {
    try {
      const responseLike = ctx as {
        clone?: () => { json: () => Promise<unknown> };
        json?: () => Promise<unknown>;
      };
      const body = responseLike.clone
        ? await responseLike.clone().json()
        : responseLike.json
        ? await responseLike.json()
        : null;
      if (
        body &&
        typeof body === 'object' &&
        'error' in body &&
        typeof (body as { error?: unknown }).error === 'string' &&
        (body as { error: string }).error.trim()
      ) {
        return (body as { error: string }).error.trim();
      }
    } catch {
      // Ignore JSON parse failures on non-JSON error responses.
    }
  }

  if (
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof (error as { message?: unknown }).message === 'string' &&
    (error as { message: string }).message.trim()
  ) {
    return (error as { message: string }).message.trim();
  }

  return fallback;
}

/**
 * Analyze a wine bottle label strictly via the authenticated Supabase Edge Function
 * (`analyze-wine-label`). Returns a proposed wine profile for user review/confirmation.
 */
export async function analyzeWineLabel(
  photo: CompressedPhoto
): Promise<{ wine: ExtractedWineProfile; cached: boolean }> {
  if (photo.base64.length > MAX_BASE64_LENGTH) {
    throw new Error('Image exceeds the maximum allowed size.');
  }

  const { data, error } = await supabase.functions.invoke('analyze-wine-label', {
    body: {
      imageBase64: photo.base64,
      mimeType: photo.mimeType,
    },
  });

  if (!error && data?.wine) {
    return {
      wine: data.wine as ExtractedWineProfile,
      cached: Boolean(data.cached),
    };
  }

  const errMsg = await extractEdgeFunctionErrorMessage(
    error,
    data,
    'Unable to analyze wine label right now. Please try again.'
  );
  throw new Error(errMsg);
}

/**
 * Upload compressed JPEG to private Supabase Storage bucket
 * `bottle-photos/{userId}/{timestamp}-{rand}.jpg`. Throws on failure.
 */
export async function uploadBottlePhoto(
  userId: string,
  photo: CompressedPhoto
): Promise<string> {
  if (!UUID_REGEX.test(userId)) {
    throw new Error('Invalid user ID for storage path.');
  }

  const randomSuffix = Math.random().toString(36).slice(2, 10);
  const filePath = `${userId}/${Date.now()}-${randomSuffix}.jpg`;
  const buffer = await decodeBase64Chunked(photo.base64);

  const { error } = await supabase.storage
    .from('bottle-photos')
    .upload(filePath, buffer, {
      contentType: 'image/jpeg',
      upsert: false,
    });

  if (error) {
    throw new Error(error.message || 'Failed to upload bottle photo.');
  }

  // Store canonical bucket reference URL (validated by DB CHECK constraint);
  // since the bucket is private, resolveSignedBottlePhotoUrls() exchanges it for a short-lived signed URL on read.
  const { data } = supabase.storage.from('bottle-photos').getPublicUrl(filePath);
  if (!data?.publicUrl) {
    throw new Error('Failed to generate bottle photo storage URL.');
  }
  return data.publicUrl;
}

/**
 * Extract private storage object paths from wine logs and batch-resolve short-lived
 * signed URLs (1 hour TTL), reusing valid cached signed URLs when available.
 */
export async function resolveSignedBottlePhotoUrls(
  logs: WineLog[],
  options?: ResolveSignedPhotoOptions
): Promise<WineLog[]> {
  const now = Date.now();
  const forceRefresh = Boolean(options?.forceRefresh);
  const resolvedUrls = new Map<number, string>();
  const missingEntries: { index: number; objectPath: string }[] = [];
  const uniquePathsToSign = new Set<string>();

  logs.forEach((log, idx) => {
    if (!log.photo_url) return;
    const objectPath = extractObjectPath(log.photo_url);
    if (!objectPath) return;

    if (!forceRefresh) {
      const cached = signedUrlCache.get(objectPath);
      if (cached && cached.expiresAt - CACHE_EXPIRY_BUFFER_MS > now) {
        resolvedUrls.set(idx, cached.signedUrl);
        return;
      }
    }

    missingEntries.push({ index: idx, objectPath });
    uniquePathsToSign.add(objectPath);
  });

  if (uniquePathsToSign.size > 0) {
    const { data: signedList, error } = await supabase.storage
      .from('bottle-photos')
      .createSignedUrls(Array.from(uniquePathsToSign), SIGNED_URL_TTL_SECONDS);

    if (!error && signedList) {
      const expiresAt = Date.now() + SIGNED_URL_TTL_SECONDS * 1000;
      const signedByPath = new Map<string, string>();
      for (const item of signedList) {
        if (item.path && item.signedUrl && !item.error) {
          signedByPath.set(item.path, item.signedUrl);
          signedUrlCache.set(item.path, { signedUrl: item.signedUrl, expiresAt });
        }
      }

      for (const entry of missingEntries) {
        const signedUrl = signedByPath.get(entry.objectPath);
        if (signedUrl) {
          resolvedUrls.set(entry.index, signedUrl);
        }
      }
    }
  }

  if (resolvedUrls.size === 0) {
    return logs;
  }

  const nextLogs = [...logs];
  resolvedUrls.forEach((signedUrl, idx) => {
    nextLogs[idx] = {
      ...nextLogs[idx],
      photo_url: signedUrl,
    };
  });

  return nextLogs;
}

export interface MenuPick {
  name: string;
  price: string;
  why: string;
}

/**
 * Send a photo of a restaurant wine list to the `scan-wine-menu` Edge Function.
 * Returns up to 3 best-value picks for the user's palate (and optional meal).
 * Throws an Error with a user-facing message (e.g. "Couldn't read it...") on failure.
 */
export async function scanWineMenu(
  photo: CompressedPhoto,
  meal?: string
): Promise<MenuPick[]> {
  if (photo.base64.length > MAX_BASE64_LENGTH) {
    throw new Error('Image exceeds the maximum allowed size.');
  }

  const { data, error } = await supabase.functions.invoke('scan-wine-menu', {
    body: {
      imageBase64: photo.base64,
      mimeType: photo.mimeType,
      meal: meal?.trim() || undefined,
    },
  });

  if (!error && Array.isArray(data?.picks) && data.picks.length > 0) {
    return (data.picks as MenuPick[]).slice(0, 3);
  }

  throw new Error(
    data?.error ||
      error?.message ||
      'Unable to read the wine list right now. Please try again.'
  );
}

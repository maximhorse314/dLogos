/**
 * Client-side image normalization for admin share-template uploads.
 *
 * Why this exists: Vercel's serverless functions reject request bodies larger
 * than 4.5 MB with a plain-text "Request Entity Too Large" (413) before the
 * API handler runs. Detailed 1200×630 art can exceed that, so we downscale and
 * recompress in the browser to a small JPEG before uploading. The output is the
 * same JPEG that gets served as the OG/share image anyway, so there's no
 * practical quality loss.
 */

/** OG/share image dimensions — the only size these images are ever displayed at. */
export const SHARE_TEMPLATE_MAX_WIDTH = 1200;
export const SHARE_TEMPLATE_MAX_HEIGHT = 630;

/** Keep the encoded payload comfortably under Vercel's 4.5 MB body limit. */
const TARGET_MAX_BYTES = 3.8 * 1024 * 1024;

/**
 * Compute target dimensions that fit (srcW × srcH) inside (maxW × maxH) while
 * preserving aspect ratio. Never upscales.
 */
export function computeTargetSize(
  srcW: number,
  srcH: number,
  maxW: number = SHARE_TEMPLATE_MAX_WIDTH,
  maxH: number = SHARE_TEMPLATE_MAX_HEIGHT,
): { width: number; height: number } {
  if (srcW <= maxW && srcH <= maxH) {
    return { width: srcW, height: srcH };
  }
  const scale = Math.min(maxW / srcW, maxH / srcH);
  return { width: Math.round(srcW * scale), height: Math.round(srcH * scale) };
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read image file"));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality);
  });
}

/**
 * Downscale a share-template image to ≤1200×630 and re-encode as a JPEG that
 * fits under the upload byte budget. Returns a new File. Browser-only.
 *
 * Falls back to the original file if the browser can't render the source (e.g.
 * a corrupt image) so the server-side validation still produces a clear error.
 */
export async function normalizeShareTemplateImage(file: File): Promise<File> {
  let img: HTMLImageElement;
  try {
    img = await loadImage(file);
  } catch {
    return file;
  }

  const { width, height } = computeTargetSize(img.naturalWidth, img.naturalHeight);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;
  ctx.drawImage(img, 0, 0, width, height);

  // Step quality down until the encoded blob fits the byte budget.
  const qualities = [0.9, 0.82, 0.74, 0.66, 0.58];
  let chosen: Blob | null = null;
  for (const q of qualities) {
    const blob = await canvasToBlob(canvas, q);
    if (!blob) continue;
    chosen = blob;
    if (blob.size <= TARGET_MAX_BYTES) break;
  }
  if (!chosen) return file;

  const baseName = file.name.replace(/\.[^.]+$/, "") || "share-template";
  return new File([chosen], `${baseName}.jpg`, { type: "image/jpeg" });
}

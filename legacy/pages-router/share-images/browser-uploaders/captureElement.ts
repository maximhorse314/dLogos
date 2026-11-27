/**
 * Client-only capture of a plain in-document 1200x630 element (the hidden
 * episode moment card) to an image, via html-to-image. Imported dynamically by
 * lib/episodes/momentCardUpload.ts so the dependency stays out of SSR.
 */

export type CaptureFormat = "png" | "jpeg";

export interface CaptureOptions {
  format?: CaptureFormat;
  pixelRatio?: 1 | 2;
  jpegQuality?: number;
}

export interface CaptureResult {
  blob: Blob;
  dataUrl: string;
  format: CaptureFormat;
  pixelRatio: number;
  width: number;
  height: number;
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [meta, b64] = dataUrl.split(",");
  const mime = /:([^;]+);/.exec(meta)?.[1] ?? "application/octet-stream";
  const binary = atob(b64);
  const buf = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) buf[i] = binary.charCodeAt(i);
  return new Blob([buf], { type: mime });
}

export async function captureElement(el: HTMLElement, opts: CaptureOptions = {}): Promise<CaptureResult> {
  if (typeof window === "undefined") {
    throw new Error("captureElement is client-only");
  }
  const format: CaptureFormat = opts.format ?? "jpeg";
  const pixelRatio = opts.pixelRatio ?? 1;
  const { toPng, toJpeg } = await import("html-to-image");
  const dataUrl =
    format === "jpeg"
      ? await toJpeg(el, { width: 1200, height: 630, pixelRatio, quality: opts.jpegQuality ?? 0.9, cacheBust: true })
      : await toPng(el, { width: 1200, height: 630, pixelRatio, cacheBust: true });
  return {
    blob: dataUrlToBlob(dataUrl),
    dataUrl,
    format,
    pixelRatio,
    width: 1200 * pixelRatio,
    height: 630 * pixelRatio,
  };
}

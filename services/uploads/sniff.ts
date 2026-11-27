import type { SniffedMime } from "./types";

/** Bytes to read from the start of an object: enough for every signature below. */
export const SNIFF_BYTES = 16;

const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0));

const startsWith = (head: Uint8Array, sig: number[], at = 0) => sig.every((b, i) => head[at + i] === b);

const SIGNATURES: Array<{ mime: SniffedMime; test: (head: Uint8Array) => boolean }> = [
  { mime: "image/png", test: (h) => startsWith(h, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  { mime: "image/jpeg", test: (h) => startsWith(h, [0xff, 0xd8, 0xff]) },
  { mime: "image/gif", test: (h) => startsWith(h, ascii("GIF87a")) || startsWith(h, ascii("GIF89a")) },
  { mime: "image/webp", test: (h) => startsWith(h, ascii("RIFF")) && startsWith(h, ascii("WEBP"), 8) },
  { mime: "application/pdf", test: (h) => startsWith(h, ascii("%PDF-")) },
  // Audio, for transcription. EBML is WebM's container (MediaRecorder's default take).
  { mime: "audio/webm", test: (h) => startsWith(h, [0x1a, 0x45, 0xdf, 0xa3]) },
  { mime: "audio/ogg", test: (h) => startsWith(h, ascii("OggS")) },
  // ISO base media (Safari's MediaRecorder): `ftyp` at byte 4.
  { mime: "audio/mp4", test: (h) => startsWith(h, ascii("ftyp"), 4) },
  { mime: "audio/wav", test: (h) => startsWith(h, ascii("RIFF")) && startsWith(h, ascii("WAVE"), 8) },
  { mime: "audio/mpeg", test: (h) => startsWith(h, ascii("ID3")) || (h[0] === 0xff && (h[1] & 0xe0) === 0xe0) },
];

/** The type the bytes really are, from their magic number; null when we don't recognise them. */
export function sniffMime(head: Uint8Array): SniffedMime | null {
  return SIGNATURES.find((s) => s.test(head))?.mime ?? null;
}

const EXTENSIONS: Record<SniffedMime, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "application/pdf": "pdf",
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/mp4": "m4a",
  "audio/wav": "wav",
  "audio/mpeg": "mp3",
};

export const extensionFor = (mime: SniffedMime) => EXTENSIONS[mime];

export const isSniffable = (type: string): type is SniffedMime => type in EXTENSIONS;

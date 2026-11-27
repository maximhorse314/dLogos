/**
 * The browser's half of a direct upload (docs/features/uploads): PUT one file's bytes to the signed
 * Storage URL a Server Action minted, reporting progress. XHR, because `fetch` has no upload progress
 * and supabase-js `uploadToSignedUrl` has no progress event. The stored Content-Type is the file's own
 * type, which the confirm step checks against the bytes.
 */
export function putSignedUpload(signedUrl: string, file: File, onProgress: (loaded: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", signedUrl);
    xhr.setRequestHeader("Content-Type", file.type);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (event) => onProgress(event.loaded);
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) return reject(new Error(`upload failed (${xhr.status})`));
      onProgress(file.size);
      resolve();
    };
    xhr.onerror = () => reject(new Error("upload failed (network)"));
    xhr.send(file);
  });
}

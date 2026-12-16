import type { ImagePickerAsset } from 'expo-image-picker';

/** The picked photo's bytes, for uploading. On the web the picker hands over the browser's File. */
export async function readBytes(asset: ImagePickerAsset): Promise<ArrayBuffer> {
  if (asset.file) return asset.file.arrayBuffer();
  return (await fetch(asset.uri)).arrayBuffer();
}

/** Without sync: keep the photo as a data URL (the picker's blob URL dies with the page). */
export async function keepLocally(asset: ImagePickerAsset): Promise<string> {
  if (asset.uri.startsWith('data:')) return asset.uri;
  const blob = asset.file ?? (await (await fetch(asset.uri)).blob());
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export function removeLocal() {
  // Nothing on disk to remove on the web.
}

/** Bytes of something the app made itself, such as a voice recording (a blob: URL on the web). */
export async function readUri(uri: string): Promise<ArrayBuffer> {
  return (await fetch(uri)).arrayBuffer();
}

/** Text of a picked file (plain text, markdown, CSV…). */
export async function readText(uri: string): Promise<string> {
  return (await fetch(uri)).text();
}

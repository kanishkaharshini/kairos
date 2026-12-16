import { Directory, File, Paths } from 'expo-file-system';
import type { ImagePickerAsset } from 'expo-image-picker';

/** The picked photo's bytes, for uploading. */
export async function readBytes(asset: ImagePickerAsset): Promise<ArrayBuffer> {
  return new File(asset.uri).arrayBuffer();
}

/** Without sync: copy the photo into the app's own storage (the picker's copy is temporary). */
export async function keepLocally(asset: ImagePickerAsset, id: string, ext: string): Promise<string> {
  const dir = new Directory(Paths.document, 'vision');
  if (!dir.exists) dir.create({ intermediates: true });
  const dest = new File(dir, `${id}.${ext}`);
  await new File(asset.uri).copy(dest);
  return dest.uri;
}

export function removeLocal(uri: string) {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Already gone.
  }
}

/** Bytes of a file the app made itself, such as a voice recording. */
export async function readUri(uri: string): Promise<ArrayBuffer> {
  return new File(uri).arrayBuffer();
}

/** Text of a picked file (plain text, markdown, CSV…). */
export async function readText(uri: string): Promise<string> {
  return new File(uri).text();
}

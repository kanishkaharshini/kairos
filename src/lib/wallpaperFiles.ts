import { Directory, File, Paths } from 'expo-file-system';

/** Move a freshly rendered image into the app's own storage (the cache can be cleared). */
export async function keepFile(uri: string, name: string): Promise<string> {
  const dir = new Directory(Paths.document, 'wallpaper');
  if (!dir.exists) dir.create({ intermediates: true });
  const dest = new File(dir, name);
  await new File(uri).copy(dest);
  return dest.uri;
}

export function dropFile(uri: string) {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Already gone.
  }
}

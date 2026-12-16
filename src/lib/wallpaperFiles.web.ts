// On the web the pictures are data URLs kept with the settings; there are no files to manage.
export async function keepFile(uri: string): Promise<string> {
  return uri;
}

export function dropFile(_uri: string) {}

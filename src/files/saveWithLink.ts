/**
 * Downloads made in the browser.
 * @module
 */

/** Saves contents through a temporary link, the way browsers download a generated file. */
export function saveWithLink(contents: Blob, name: string): void {
  const url = URL.createObjectURL(contents);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

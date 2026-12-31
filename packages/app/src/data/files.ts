import { FILE_TYPES, type FileFormat } from "../messages.ts";
import { askPhone, onPhone } from "./phone.ts";

/**
 * Gives a file to the user. The phone app offers to send it elsewhere, as its pages cannot
 * download.
 */
export function download(name: string, format: FileFormat, content: string) {
  if (onPhone) return askPhone({ type: "share", name, format, content });
  const url = URL.createObjectURL(new Blob([content], { type: FILE_TYPES[format] }));
  Object.assign(document.createElement("a"), { href: url, download: `${name}.${format}` }).click();
  URL.revokeObjectURL(url);
}

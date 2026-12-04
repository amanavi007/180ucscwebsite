/** Reads the date a photo was taken from its EXIF block (JPEG and HEIC). Returns YYYY-MM-DD, or null when there isn't one. Client or server safe. */

const TAG_DATE_TIME = 0x0132;
const TAG_EXIF_IFD = 0x8769;
const TAG_DATE_ORIGINAL = 0x9003;
const TAG_DATE_DIGITIZED = 0x9004;
const SCAN_BYTES = 512 * 1024;

/** "2026:10:14 13:05:09" -> "2026-10-14"; rejects blanks, zeros and impossible dates. */
export function exifDateToIso(raw: string): string | null {
  const m = /^(\d{4}):(\d{2}):(\d{2})/.exec(raw.trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 2000 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCMonth() !== mo - 1) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

function readTiffDate(view: DataView, tiff: number): string | null {
  if (tiff + 8 > view.byteLength) return null;
  const little = view.getUint16(tiff) === 0x4949;
  if (!little && view.getUint16(tiff) !== 0x4d4d) return null;
  if (view.getUint16(tiff + 2, little) !== 42) return null;

  const ascii = (entry: number): string | null => {
    const count = view.getUint32(entry + 4, little);
    if (count < 10 || count > 64) return null;
    const at = count > 4 ? tiff + view.getUint32(entry + 8, little) : entry + 8;
    if (at + count > view.byteLength) return null;
    let s = "";
    for (let i = 0; i < count && view.getUint8(at + i) !== 0; i++) s += String.fromCharCode(view.getUint8(at + i));
    return s;
  };

  const readIfd = (offset: number): Record<number, number> => {
    const found: Record<number, number> = {};
    const at = tiff + offset;
    if (at + 2 > view.byteLength) return found;
    const n = Math.min(view.getUint16(at, little), 200);
    for (let i = 0; i < n; i++) {
      const entry = at + 2 + i * 12;
      if (entry + 12 > view.byteLength) break;
      found[view.getUint16(entry, little)] = entry;
    }
    return found;
  };

  const ifd0 = readIfd(view.getUint32(tiff + 4, little));
  const exifEntry = ifd0[TAG_EXIF_IFD];
  const exif = exifEntry ? readIfd(view.getUint32(exifEntry + 8, little)) : {};
  for (const entry of [exif[TAG_DATE_ORIGINAL], exif[TAG_DATE_DIGITIZED], ifd0[TAG_DATE_TIME]]) {
    const s = entry ? ascii(entry) : null;
    const iso = s ? exifDateToIso(s) : null;
    if (iso) return iso;
  }
  return null;
}

export function readPhotoDate(bytes: ArrayBuffer): string | null {
  const view = new DataView(bytes, 0, Math.min(bytes.byteLength, SCAN_BYTES));
  // Every place a TIFF header could start ("II*\0" or "MM\0*"); a wrong guess just fails to parse.
  for (let i = 0; i + 8 < view.byteLength; i++) {
    const a = view.getUint8(i);
    const b = view.getUint8(i + 1);
    const tiffStart = (a === 0x49 && b === 0x49 && view.getUint16(i + 2, true) === 42) || (a === 0x4d && b === 0x4d && view.getUint16(i + 2, false) === 42);
    if (!tiffStart) continue;
    try {
      const iso = readTiffDate(view, i);
      if (iso) return iso;
    } catch {
      /* corrupt block: keep looking */
    }
  }
  return null;
}

/** Date taken for a File, or null. Never throws. */
export async function photoDateOf(file: File): Promise<string | null> {
  if (file.type === "application/pdf") return null;
  try {
    return readPhotoDate(await file.slice(0, SCAN_BYTES).arrayBuffer());
  } catch {
    return null;
  }
}

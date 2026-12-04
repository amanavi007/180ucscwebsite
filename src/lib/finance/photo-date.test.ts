import { describe, expect, it } from "vitest";
import { exifDateToIso, readPhotoDate } from "./photo-date";

/** A minimal little-endian TIFF block holding one EXIF DateTimeOriginal. */
function tiffWith(date: string): Uint8Array {
  const text = new TextEncoder().encode(`${date}\0`);
  const buf = new Uint8Array(8 + 2 + 12 + 4 + 2 + 12 + 4 + text.length);
  const v = new DataView(buf.buffer);
  buf.set([0x49, 0x49, 42, 0]);
  v.setUint32(4, 8, true);
  v.setUint16(8, 1, true); // IFD0: one entry -> Exif IFD
  v.setUint16(10, 0x8769, true); v.setUint16(12, 4, true); v.setUint32(14, 1, true); v.setUint32(18, 26, true);
  v.setUint32(22, 0, true);
  v.setUint16(26, 1, true); // Exif IFD: DateTimeOriginal
  const dataAt = 26 + 2 + 12 + 4;
  v.setUint16(28, 0x9003, true); v.setUint16(30, 2, true); v.setUint32(32, text.length, true); v.setUint32(36, dataAt, true);
  buf.set(text, dataAt);
  return buf;
}

describe("photo date", () => {
  it("reads DateTimeOriginal out of a JPEG-style EXIF block", () => {
    const tiff = tiffWith("2026:10:14 13:05:09");
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 0, 69, 120, 105, 102, 0, 0, ...tiff]);
    expect(readPhotoDate(jpeg.buffer)).toBe("2026-10-14");
  });
  it("returns null when there is no metadata", () => {
    expect(readPhotoDate(new Uint8Array(500).buffer)).toBeNull();
  });
  it("rejects blank and impossible dates", () => {
    expect(exifDateToIso("0000:00:00 00:00:00")).toBeNull();
    expect(exifDateToIso("2026:02:31 10:00:00")).toBeNull();
    expect(exifDateToIso("2026:12:04 10:00:00")).toBe("2026-12-04");
  });
});

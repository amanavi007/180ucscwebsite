/** Client-only: turns whatever the user picked into a small JPEG/PNG/WebP/PDF that fits the bucket's 4 MB limit. */

export const MAX_RECEIPT_BYTES = 4 * 1024 * 1024;
const MAX_SIDE = 1600;

export interface PreparedReceipt {
  blob: Blob;
  name: string;
  mime: "image/jpeg" | "application/pdf";
  ext: "jpg" | "pdf";
}

const isHeic = (f: File) => /\.(heic|heif)$/i.test(f.name) || /image\/hei[cf]/i.test(f.type);
const isPdf = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);
const isImage = (f: File) => f.type.startsWith("image/") || isHeic(f);

function baseName(name: string): string {
  return name.replace(/\.[^.]+$/, "").slice(0, 80) || "receipt";
}

function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Couldn't read that photo. Try a JPG, PNG or PDF."));
    };
    img.src = url;
  });
}

export async function prepareReceiptFile(file: File): Promise<PreparedReceipt> {
  if (isPdf(file)) {
    if (file.size > MAX_RECEIPT_BYTES) throw new Error("That PDF is over 4 MB. Try a smaller copy or a photo of the receipt.");
    return { blob: file, name: file.name.slice(0, 120), mime: "application/pdf", ext: "pdf" };
  }
  if (!isImage(file)) throw new Error("Upload a photo (JPG, PNG, HEIC) or a PDF.");

  let source: Blob = file;
  if (isHeic(file)) {
    const { heicTo } = await import("heic-to");
    source = await heicTo({ blob: file, type: "image/jpeg", quality: 0.9 });
  }
  const img = await loadImage(source);
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Couldn't read that photo. Try a JPG, PNG or PDF.");
  ctx.fillStyle = "#ffffff"; // keeps transparent PNGs readable
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
  if (!blob) throw new Error("Couldn't read that photo. Try a JPG, PNG or PDF.");
  if (blob.size > MAX_RECEIPT_BYTES) throw new Error("That photo is still over 4 MB after shrinking it. Try a smaller one.");
  return { blob, name: `${baseName(file.name)}.jpg`, mime: "image/jpeg", ext: "jpg" };
}

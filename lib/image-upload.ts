export const IMAGE_UPLOAD_MAX_BYTES = 5 * 1024 * 1024;
export const IMAGE_UPLOAD_MAX_PIXELS = 32_000_000;
export const PROFILE_PHOTO_MAX_EDGE = 1600;

export type SafeImageMimeType = "image/jpeg" | "image/png" | "image/webp";
export type ImageUploadErrorCode =
  | "empty_file"
  | "file_too_large"
  | "unsupported_type"
  | "signature_mismatch"
  | "invalid_dimensions"
  | "image_too_large"
  | "decode_failed"
  | "encode_failed";

export class ImageUploadError extends Error {
  readonly code: ImageUploadErrorCode;

  constructor(code: ImageUploadErrorCode) {
    super(code);
    this.name = "ImageUploadError";
    this.code = code;
  }
}

export type InspectedImage = {
  mimeType: SafeImageMimeType;
  extension: "jpg" | "png" | "webp";
  width: number;
  height: number;
};

function hasBytes(bytes: Uint8Array, offset: number, expected: number[]) {
  return expected.every((value, index) => bytes[offset + index] === value);
}

function readUint16BigEndian(bytes: Uint8Array, offset: number) {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function readUint16LittleEndian(bytes: Uint8Array, offset: number) {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readUint24LittleEndian(bytes: Uint8Array, offset: number) {
  return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
}

function readPngDimensions(bytes: Uint8Array) {
  if (bytes.length < 24) return null;
  const width = (bytes[16] * 0x1000000) + (bytes[17] << 16) + (bytes[18] << 8) + bytes[19];
  const height = (bytes[20] * 0x1000000) + (bytes[21] << 16) + (bytes[22] << 8) + bytes[23];
  return { width, height };
}

function readJpegDimensions(bytes: Uint8Array) {
  const startOfFrameMarkers = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
  let offset = 2;

  while (offset + 8 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }

    while (bytes[offset] === 0xff) offset += 1;
    const marker = bytes[offset];
    if (marker === 0xd8 || marker === 0xd9) {
      offset += 1;
      continue;
    }
    if (offset + 2 >= bytes.length) return null;

    const segmentLength = readUint16BigEndian(bytes, offset + 1);
    if (segmentLength < 2) return null;
    if (startOfFrameMarkers.has(marker)) {
      if (offset + 7 >= bytes.length) return null;
      return {
        height: readUint16BigEndian(bytes, offset + 4),
        width: readUint16BigEndian(bytes, offset + 6),
      };
    }
    offset += segmentLength + 1;
  }

  return null;
}

function readWebpDimensions(bytes: Uint8Array) {
  if (bytes.length < 30) return null;
  const chunk = String.fromCharCode(...bytes.slice(12, 16));

  if (chunk === "VP8X") {
    return {
      width: readUint24LittleEndian(bytes, 24) + 1,
      height: readUint24LittleEndian(bytes, 27) + 1,
    };
  }
  if (chunk === "VP8 " && hasBytes(bytes, 23, [0x9d, 0x01, 0x2a])) {
    return {
      width: readUint16LittleEndian(bytes, 26) & 0x3fff,
      height: readUint16LittleEndian(bytes, 28) & 0x3fff,
    };
  }
  if (chunk === "VP8L" && bytes[20] === 0x2f) {
    return {
      width: 1 + bytes[21] + ((bytes[22] & 0x3f) << 8),
      height: 1 + (bytes[22] >> 6) + (bytes[23] << 2) + ((bytes[24] & 0x0f) << 10),
    };
  }

  return null;
}

export function inspectImageBytes(bytes: Uint8Array): InspectedImage | null {
  if (hasBytes(bytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    const dimensions = readPngDimensions(bytes);
    return dimensions ? { mimeType: "image/png", extension: "png", ...dimensions } : null;
  }
  if (hasBytes(bytes, 0, [0xff, 0xd8, 0xff])) {
    const dimensions = readJpegDimensions(bytes);
    return dimensions ? { mimeType: "image/jpeg", extension: "jpg", ...dimensions } : null;
  }
  if (hasBytes(bytes, 0, [0x52, 0x49, 0x46, 0x46]) && hasBytes(bytes, 8, [0x57, 0x45, 0x42, 0x50])) {
    const dimensions = readWebpDimensions(bytes);
    return dimensions ? { mimeType: "image/webp", extension: "webp", ...dimensions } : null;
  }
  return null;
}

export async function inspectImageFile(file: File): Promise<InspectedImage> {
  if (!file.size) throw new ImageUploadError("empty_file");
  if (file.size > IMAGE_UPLOAD_MAX_BYTES) throw new ImageUploadError("file_too_large");
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new ImageUploadError("unsupported_type");
  }

  const header = new Uint8Array(await file.slice(0, 64 * 1024).arrayBuffer());
  const inspected = inspectImageBytes(header);
  if (!inspected || inspected.mimeType !== file.type) throw new ImageUploadError("signature_mismatch");
  if (!inspected.width || !inspected.height) throw new ImageUploadError("invalid_dimensions");
  if (inspected.width * inspected.height > IMAGE_UPLOAD_MAX_PIXELS) {
    throw new ImageUploadError("image_too_large");
  }
  return inspected;
}

function loadBrowserImage(file: File) {
  const sourceUrl = URL.createObjectURL(file);
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(sourceUrl);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(sourceUrl);
      reject(new ImageUploadError("decode_failed"));
    };
    image.src = sourceUrl;
  });
}

export async function sanitizeProfilePhoto(file: File) {
  await inspectImageFile(file);
  const image = await loadBrowserImage(file);
  const scale = Math.min(1, PROFILE_PHOTO_MAX_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new ImageUploadError("encode_failed");

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  let blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((result) => result ? resolve(result) : reject(new ImageUploadError("encode_failed")), "image/webp", 0.86);
  });
  if (blob.type !== "image/webp") {
    blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => result ? resolve(result) : reject(new ImageUploadError("encode_failed")), "image/png");
    });
  }
  if (blob.size > IMAGE_UPLOAD_MAX_BYTES) throw new ImageUploadError("file_too_large");
  const extension = blob.type === "image/webp" ? "webp" : "png";
  return new File([blob], `profile-${Date.now()}.${extension}`, { type: blob.type });
}

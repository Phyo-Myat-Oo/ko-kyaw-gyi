import assert from "node:assert/strict";
import test from "node:test";
import { inspectImageBytes } from "../lib/image-upload.ts";

test("recognizes PNG dimensions from the real file signature", () => {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  bytes.set([0, 0, 0, 200], 16);
  bytes.set([0, 0, 0, 100], 20);
  assert.deepEqual(inspectImageBytes(bytes), {
    mimeType: "image/png",
    extension: "png",
    width: 200,
    height: 100,
  });
});

test("recognizes extended WebP dimensions", () => {
  const bytes = new Uint8Array(30);
  bytes.set([0x52, 0x49, 0x46, 0x46]);
  bytes.set([0x57, 0x45, 0x42, 0x50], 8);
  bytes.set([0x56, 0x50, 0x38, 0x58], 12);
  bytes.set([0x7f, 0x02, 0x00], 24);
  bytes.set([0xdf, 0x01, 0x00], 27);
  assert.deepEqual(inspectImageBytes(bytes), {
    mimeType: "image/webp",
    extension: "webp",
    width: 640,
    height: 480,
  });
});

test("recognizes JPEG dimensions from a start-of-frame segment", () => {
  const bytes = new Uint8Array([
    0xff, 0xd8,
    0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x64, 0x00, 0xc8,
    0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00,
    0xff, 0xd9,
  ]);
  assert.deepEqual(inspectImageBytes(bytes), {
    mimeType: "image/jpeg",
    extension: "jpg",
    width: 200,
    height: 100,
  });
});

test("rejects bytes that only pretend to be an image", () => {
  assert.equal(inspectImageBytes(new TextEncoder().encode("<svg onload=alert(1)>")), null);
});

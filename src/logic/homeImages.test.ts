import { describe, expect, it } from "vitest";
import {
  base64Bytes,
  checkCount,
  checkImages,
  checkUploadFile,
  fitWithin,
  MAX_EDGE,
  MAX_IMAGES,
  MAX_SENT_BYTES,
  MAX_UPLOAD_BYTES,
} from "./homeImages";

const tiny = { media_type: "image/png", data: "iVBORw0KGgo=" };

describe("checkUploadFile (webbläsaren)", () => {
  it("godkänner jpeg, png, webp och gif", () => {
    for (const type of ["image/jpeg", "image/png", "image/webp", "image/gif"]) {
      expect(checkUploadFile({ type, size: 1000 })).toBeNull();
    }
  });
  it("avvisar fel typ, för stor och tom fil", () => {
    expect(checkUploadFile({ type: "application/pdf", size: 1000 })).toContain("jpeg, png, webp eller gif");
    expect(checkUploadFile({ type: "image/png", size: MAX_UPLOAD_BYTES + 1 })).toContain("5 MB");
    expect(checkUploadFile({ type: "image/png", size: 0 })).toContain("tom");
  });
  it("begränsar antalet bilder", () => {
    expect(checkCount(0, MAX_IMAGES)).toBeNull();
    expect(checkCount(2, 2)).toContain("högst 3");
  });
});

describe("fitWithin", () => {
  it("skalar ned längsta sidan till 1568 px och behåller proportionerna", () => {
    expect(fitWithin(3136, 1568)).toEqual({ width: MAX_EDGE, height: 784 });
    expect(fitWithin(1000, 4000, 1000)).toEqual({ width: 250, height: 1000 });
  });
  it("skalar aldrig upp", () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });
});

describe("base64Bytes", () => {
  it("räknar byte i base64", () => {
    expect(base64Bytes("TWFu")).toBe(3);
    expect(base64Bytes("TWE=")).toBe(2);
    expect(base64Bytes("TQ==")).toBe(1);
  });
});

describe("checkImages (servern)", () => {
  it("godkänner inga bilder och rätt bilder", () => {
    expect(checkImages(undefined)).toEqual({ ok: true, images: [] });
    expect(checkImages([tiny])).toEqual({ ok: true, images: [tiny] });
  });
  it("avvisar fel typ", () => {
    const r = checkImages([{ media_type: "image/svg+xml", data: "TWFu" }]);
    expect(r.ok).toBe(false);
  });
  it("avvisar för många bilder", () => {
    const r = checkImages([tiny, tiny, tiny, tiny]);
    expect(r).toMatchObject({ ok: false });
    expect(!r.ok && r.message).toContain("högst 3");
  });
  it("avvisar för stor bild", () => {
    const data = "A".repeat(Math.ceil(((MAX_SENT_BYTES + 100) * 4) / 3 / 4) * 4);
    expect(checkImages([{ media_type: "image/jpeg", data }])).toMatchObject({ ok: false });
  });
  it("avvisar data:-prefix, ogiltig base64 och fel form", () => {
    expect(checkImages([{ media_type: "image/png", data: "data:image/png;base64,AAAA" }]).ok).toBe(false);
    expect(checkImages([{ media_type: "image/png", data: "abc" }]).ok).toBe(false);
    expect(checkImages([{ media_type: "image/png" }]).ok).toBe(false);
    expect(checkImages("bild").ok).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { splitImages } from "./common";

describe("splitImages", () => {
  const img = { media_type: "image/jpeg" as const, data: "TWFu" };

  it("tar bilder bara för uppgiften bostad och validerar dem", () => {
    expect(splitImages("bostad", { a: 1, bilder: [img] })).toEqual({ rest: { a: 1 }, images: [img] });
    expect(splitImages("bostad", { a: 1 })).toEqual({ rest: { a: 1 }, images: [] });
    expect(splitImages("analys", { bilder: [img] })).toHaveProperty("error");
    expect(splitImages("bostad", { bilder: [{ media_type: "application/pdf", data: "TWFu" }] })).toHaveProperty("error");
    expect(splitImages("bostad", { bilder: [img, img, img, img] })).toHaveProperty("error");
  });
});

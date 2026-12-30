import { describe, expect, it } from "vitest";
import { categoryIconName, categoryIconToStore } from "./category-icon";

describe("category icons", () => {
  it("maps a seeded emoji to its Phosphor name", () => {
    expect(categoryIconName("🏧")).toBe("money");
    expect(categoryIconToStore("🏧")).toBe("money");
  });

  it("keeps a Phosphor name", () => {
    expect(categoryIconName("shopping-cart")).toBe("shopping-cart");
    expect(categoryIconToStore("shopping-cart")).toBe("shopping-cart");
  });

  it("passes an unknown emoji through on save and shows the tag glyph", () => {
    expect(categoryIconName("🦄")).toBe("tag");
    expect(categoryIconToStore("🦄")).toBe("🦄");
  });

  it("stores the tag glyph for an empty icon", () => {
    expect(categoryIconToStore("")).toBe("tag");
    expect(categoryIconToStore("   ")).toBe("tag");
  });
});

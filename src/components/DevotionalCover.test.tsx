import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DevotionalCover } from "./DevotionalCover";

const own = { asset: { _ref: "image-devotion-1200x630-jpg" }, alt: "Devotional artwork" };
const category = { _id: "worship", name: "Worship", slug: { current: "worship" }, coverImage: { asset: { _ref: "image-category-1200x630-jpg" }, alt: "Category artwork" } };

describe("devotional image fallback chain", () => {
  it("advances through the category and Circles default on load errors", () => {
    render(<DevotionalCover reading={{ coverImage: own, category }} />);
    const image = screen.getByRole("img");
    expect(image.getAttribute("src")).toContain("devotion-1200x630.jpg");
    expect(image).toHaveAttribute("alt", "Devotional artwork");
    fireEvent.error(image);
    expect(image.getAttribute("src")).toContain("category-1200x630.jpg");
    expect(image).toHaveAttribute("alt", "Category artwork");
    fireEvent.error(image);
    expect(image).toHaveAttribute("src", "/assets/circles-devotional-default.jpg");
    expect(image).toHaveAttribute("alt", "Circles — Grow together");
    fireEvent.error(image);
    expect(image).toHaveAttribute("src", "/assets/circles-devotional-default.jpg");
  });
  it("skips an empty or malformed devotional image", () => {
    render(<DevotionalCover reading={{ coverImage: { asset: { _ref: "invalid" } }, category }} />);
    expect(screen.getByRole("img").getAttribute("src")).toContain("category-1200x630.jpg");
  });
  it("uses the next reading's images after navigation", () => {
    const { rerender } = render(<DevotionalCover reading={{ category }} />);
    fireEvent.error(screen.getByRole("img"));
    rerender(<DevotionalCover reading={{ coverImage: own }} />);
    expect(screen.getByRole("img").getAttribute("src")).toContain("devotion-1200x630.jpg");
  });
});

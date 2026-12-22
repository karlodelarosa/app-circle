import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DevotionalRichText } from "./DevotionalRichText";

describe("devotional rich text", () => {
  it("preserves historical plain-text summaries", () => {
    render(<DevotionalRichText value={"First paragraph.\n\nSecond paragraph."} />);
    expect(screen.getByText("First paragraph.")).toBeInTheDocument();
    expect(screen.getByText("Second paragraph.")).toBeInTheDocument();
  });
  it("renders formatted blocks, inline uploads, and reusable images", () => {
    render(<DevotionalRichText value={[
      { _type: "block", _key: "heading", style: "h2", markDefs: [], children: [{ _type: "span", _key: "s", text: "Walk with Him", marks: ["strong"] }] },
      { _type: "image", _key: "inline", asset: { _ref: "image-abc-100x100-jpg" }, alt: "Inline landscape" },
      { _type: "reference", _key: "shared", image: { asset: { _ref: "image-def-100x100-jpg" }, alt: "Shared landscape", caption: "A quiet moment" } },
    ]} />);
    expect(screen.getByRole("heading", { name: "Walk with Him" })).toBeInTheDocument();
    expect(screen.getByAltText("Inline landscape")).toHaveAttribute("src", expect.stringContaining("cdn.sanity.io"));
    expect(screen.getByAltText("Shared landscape")).toBeInTheDocument();
    expect(screen.getByText("A quiet moment")).toBeInTheDocument();
  });
  it("renders dynamic lists, blockquotes, and annotated links in the same rich-text field", () => {
    render(<DevotionalRichText value={[
      { _type: "block", _key: "quote", style: "blockquote", markDefs: [], children: [{ _type: "span", _key: "q", text: "Trust His promises.", marks: ["em"] }] },
      { _type: "block", _key: "list", style: "normal", listItem: "bullet", level: 1, markDefs: [], children: [{ _type: "span", _key: "l", text: "Make room for prayer", marks: [] }] },
      { _type: "block", _key: "link", style: "normal", markDefs: [{ _key: "site", _type: "link", href: "https://example.org/reading" }], children: [{ _type: "span", _key: "s", text: "Continue reading", marks: ["site"] }] },
    ]} />);
    expect(screen.getByText("Trust His promises.").closest("blockquote")).not.toBeNull();
    expect(screen.getByRole("listitem")).toHaveTextContent("Make room for prayer");
    expect(screen.getByRole("link", { name: "Continue reading" })).toHaveAttribute("href", "https://example.org/reading");
  });
  it("does not render unsafe CMS links", () => {
    render(<DevotionalRichText value={[{ _type: "block", _key: "b", style: "normal", markDefs: [{ _key: "link", _type: "link", href: "javascript:alert(1)" }], children: [{ _type: "span", _key: "s", text: "Read safely", marks: ["link"] }] }]} />);
    expect(screen.getByText("Read safely")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});

import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { DevotionalLanding } from "./DevotionalLanding";
import type { DevotionalResponse } from "../services/devotionals";
const today = { _id: "today", title: "Today’s teaching", slug: { current: "today" }, devotionalDate: "2026-12-22", summary: "Make room for God." };
const older = { ...today, _id: "older", title: "Earlier teaching", slug: { current: "earlier" }, devotionalDate: "2026-12-21" };
const result: DevotionalResponse = { date: "2026-12-22", devotions: [today, older], featured: [today], categories: [{ _id: "worship", name: "Worship", slug: { current: "worship" } }], total: 8, page: 1, pageSize: 6 };
function LocationProbe() { return <output aria-label="Landing URL">{useLocation().search}</output>; }
function open(value = result) { render(<MemoryRouter initialEntries={["/devotionals?date=2026-12-22"]}><DevotionalLanding result={value} loading={false} error="" onRetry={vi.fn()} /><LocationProbe /></MemoryRouter>); }
describe("devotional landing", () => {
  it("features the daily reading separately from latest and previous readings", () => {
    open();
    expect(screen.getByRole("heading", { name: "Devotionals", level: 1 })).toHaveClass("sr-only");
    expect(within(screen.getByRole("region", { name: "Featured devotional" })).getByRole("heading", { name: "Today’s teaching" })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Latest devotionals" })).getByRole("link", { name: /Earlier teaching/ })).toHaveAttribute("href", "/devotionals/earlier?lang=en");
    expect(screen.getByRole("button", { name: "Worship" })).toBeInTheDocument();
  });
  it("stores topic, search, sorting, and pagination controls in the URL", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: "Worship" }));
    expect(screen.getByLabelText("Landing URL")).toHaveTextContent("category=worship");
    fireEvent.change(screen.getByRole("searchbox", { name: "Search devotionals" }), { target: { value: "faith" } });
    fireEvent.submit(screen.getByRole("form", { name: "Search devotionals" }));
    expect(screen.getByLabelText("Landing URL")).toHaveTextContent("q=faith");
    fireEvent.change(screen.getByRole("combobox", { name: "Sort by" }), { target: { value: "oldest" } });
    expect(screen.getByLabelText("Landing URL")).toHaveTextContent("sort=oldest");
    fireEvent.click(screen.getByRole("button", { name: "Page 2" }));
    expect(screen.getByLabelText("Landing URL")).toHaveTextContent("page=2");
    fireEvent.click(screen.getByRole("button", { name: "All topics" }));
    expect(screen.getByLabelText("Landing URL")).not.toHaveTextContent("page=");
    expect(screen.getByLabelText("Landing URL")).not.toHaveTextContent("category=");
  });
  it("does not substitute an older reading for a missing daily feature", () => {
    open({ ...result, featured: [], devotions: [older], total: 1 });
    expect(screen.queryByRole("region", { name: "Featured devotional" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Earlier teaching/ })).toBeInTheDocument();
  });
});

it("stores language selection in the URL and resets pagination", () => {
  open();
  fireEvent.click(screen.getByRole("button", { name: "Page 2" }));
  fireEvent.click(screen.getByRole("button", { name: "TL (Tagalog)" }));
  expect(screen.getByLabelText("Landing URL")).toHaveTextContent("lang=tl");
  expect(screen.getByLabelText("Landing URL")).not.toHaveTextContent("page=");
  expect(screen.getByRole("link", { name: /Earlier teaching/ })).toHaveAttribute("href", "/devotionals/earlier?lang=tl");
  fireEvent.click(screen.getByRole("button", { name: "Worship" }));
  expect(screen.getByLabelText("Landing URL")).toHaveTextContent("lang=tl");
});

it.each([
  { label: "devotional", coverImage: { asset: { _ref: "image-devotion-1200x630-jpg" } }, expected: "devotion-1200x630.jpg" },
  { label: "category", coverImage: undefined, expected: "category-1200x630.jpg" },
])("uses the $label image for featured and library cards", ({ coverImage, expected }) => {
  const selected = { ...today, coverImage, category: { _id: "worship", name: "Worship", slug: { current: "worship" }, coverImage: { asset: { _ref: "image-category-1200x630-jpg" } } } };
  open({ ...result, devotions: [selected], featured: [selected] });
  for (const region of ["Featured devotional", "Latest devotionals"]) {
    expect(screen.getByRole("region", { name: region }).querySelector("img")?.getAttribute("src")).toContain(expected);
  }
});
it("uses the Circles default when neither devotional nor category has an image", () => {
  open();
  expect(screen.getByRole("region", { name: "Featured devotional" }).querySelector("img")).toHaveAttribute("src", "/assets/circles-devotional-default.jpg");
});

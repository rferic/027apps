import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  PaperFolderBreadcrumbs,
  PaperFolderEmpty,
  PaperFolderList,
  PaperViewTabs,
} from "@027apps/papers/admin/components/folder-view";

const CSS = readFileSync(
  fileURLToPath(new URL("../../app/globals.css", import.meta.url)),
  "utf8",
);

describe("shared Papers view tabs", () => {
  it("marks only the active view and keeps both hrefs", () => {
    const html = renderToStaticMarkup(
      <PaperViewTabs
        view="folders"
        allHref="/app/papers?view=all"
        foldersHref="/app/papers?view=folders"
        labels={{ all: "All", byCategory: "By category", view: "View" }}
      />,
    );
    expect(html).toContain('aria-label="View"');
    expect(html).toContain('data-paper-view-selector="true"');
    expect(html).toContain('href="/app/papers?view=all"');
    expect(html).toContain('href="/app/papers?view=folders"');
    expect(html).toMatch(/data-paper-view="folders"[^>]*>|aria-current="true"[^>]*data-paper-view="folders"/);
    expect(html.match(/aria-current="true"/g)).toHaveLength(1);
    expect(html).not.toContain('data-paper-view="all" aria-current');
  });
});

describe("shared Papers folder components", () => {
  it("renders folder rows with the catalogue chip and count", () => {
    const html = renderToStaticMarkup(
      <PaperFolderList
        kind="groups"
        heading="By category"
        items={[
          { key: "vehicle", label: "Vehicle", color: "indigo", icon: "car", count: 2 },
          { key: "work", label: "Work", color: "slate", icon: "clipboard-check", count: 0 },
        ]}
        hrefFor={(key) => `/app/papers?view=folders&group_key=${key}`}
        countTemplate="Documents: {count}"
      />,
    );
    expect(html).toContain('data-folder-list="groups"');
    expect(html).toContain('data-folder-kind="groups"');
    expect(html).toContain('data-folder-key="vehicle"');
    expect(html).toContain('data-folder-count="2"');
    expect(html).toContain('data-folder-key="work"');
    expect(html).toContain('data-folder-count="0"');
    expect(html).toContain('href="/app/papers?view=folders&amp;group_key=vehicle"');
    expect(html).toContain("Vehicle");
    expect(html).toContain("Work");
    expect(html).toContain("Documents: 2");
    expect(html).toContain("Documents: 0");
    expect(html).toContain('data-category-color="indigo"');
    expect(html).toContain('data-category-icon="car"');
    expect(html).toContain('data-category-icon="clipboard-check"');
  });

  it("renders category folders and clear empty states", () => {
    const html = renderToStaticMarkup(
      <PaperFolderList
        kind="categories"
        items={[
          { key: "vehicle.insurance", label: "Vehicle insurance", color: "rose", icon: "shield", count: 1 },
        ]}
        hrefFor={(key) => `/panel/papers/papers?view=folders&group_key=vehicle&category_key=${key}`}
        countTemplate="Documents: {count}"
      />,
    );
    expect(html).toContain('data-folder-list="categories"');
    expect(html).toContain('data-folder-kind="categories"');
    expect(html).toContain('data-folder-key="vehicle.insurance"');
    expect(html).toContain('data-category-color="rose"');
    expect(html).toContain('data-category-icon="shield"');

    expect(
      renderToStaticMarkup(
        <PaperFolderList
          kind="categories"
          items={[]}
          hrefFor={() => "/"}
          countTemplate="Documents: {count}"
          emptyLabel="No folders"
        />,
      ),
    ).toContain('data-folder-empty="true"');
    expect(renderToStaticMarkup(<PaperFolderEmpty message="No documents here." />)).toContain(
      "No documents here.",
    );
  });

  it("renders breadcrumb links and the current folder without links", () => {
    const html = renderToStaticMarkup(
      <PaperFolderBreadcrumbs
        label="Breadcrumb"
        items={[
          { label: "By category", href: "/app/papers?view=folders" },
          { label: "Vehicle", href: "/app/papers?view=folders&group_key=vehicle" },
          { label: "Vehicle insurance" },
        ]}
      />,
    );
    expect(html).toContain('aria-label="Breadcrumb"');
    expect(html).toContain('href="/app/papers?view=folders"');
    expect(html).toContain('href="/app/papers?view=folders&amp;group_key=vehicle"');
    expect(html).toContain('aria-current="page">Vehicle insurance');
  });

  it("keeps 44 px touch targets and semantic tokens for the shared controls", () => {
    expect(CSS).toMatch(/\.paper-view-tab\s*\{[^}]*min-height:\s*44px/);
    expect(CSS).toMatch(/\.paper-folder-link\s*\{[^}]*min-height:\s*56px/);
    expect(CSS).toMatch(/\.paper-breadcrumb-link\s*\{[^}]*min-height:\s*44px/);
    expect(CSS).toMatch(/\.paper-view-tab\[aria-current="true"\]/);
    expect(CSS).toContain("flex-wrap: wrap");
  });
});

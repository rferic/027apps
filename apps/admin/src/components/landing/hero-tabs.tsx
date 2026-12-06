"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { ThemeImage } from "./module-showcase";

export interface HeroTabLogo {
  /** The package logo's inner SVG, passed from the server. */
  markup: string;
  /** The manifest branding colour slot. */
  color: string;
}

export interface HeroTab {
  id: string;
  label: string;
  light: string;
  dark: string;
  alt: string;
  logo?: HeroTabLogo;
}

/**
 * The hero's real captures behind a tab strip. The server renders the first
 * panel visible, so without JS the hero still shows a real screen; hydration
 * starts on the same index, so the first paint never changes. Arrow keys,
 * Home and End move the selection and the focus, and on a phone the strip
 * wraps onto two rows of three instead of scrolling sideways.
 */
export function HeroTabs({
  tabs,
  label,
}: {
  tabs: HeroTab[];
  label: string;
}) {
  const [selected, setSelected] = useState(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  if (tabs.length === 0) return null;
  const current = Math.min(selected, tabs.length - 1);

  function select(index: number) {
    const next = (index + tabs.length) % tabs.length;
    setSelected(next);
    tabRefs.current[next]?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      select(index + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      select(index - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      select(0);
    } else if (event.key === "End") {
      event.preventDefault();
      select(tabs.length - 1);
    }
  }

  return (
    <div className="hero-tabs">
      <div className="hero-tablist" role="tablist" aria-label={label}>
        {tabs.map((tab, index) => (
          <button
            key={tab.id}
            ref={(node) => {
              tabRefs.current[index] = node;
            }}
            type="button"
            role="tab"
            id={`hero-tab-${tab.id}`}
            aria-selected={index === current}
            aria-controls={`hero-panel-${tab.id}`}
            tabIndex={index === current ? 0 : -1}
            className="hero-tab"
            onClick={() => setSelected(index)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {tab.logo ? (
              <span
                className="hero-tab-logo"
                style={{ color: tab.logo.color }}
                aria-hidden="true"
              >
                <svg
                  viewBox="0 0 24 24"
                  width={14}
                  height={14}
                  fill="currentColor"
                  dangerouslySetInnerHTML={{ __html: tab.logo.markup }}
                />
              </span>
            ) : null}
            <span>{tab.label}</span>
          </button>
        ))}
      </div>
      {tabs.map((tab, index) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`hero-panel-${tab.id}`}
          aria-labelledby={`hero-tab-${tab.id}`}
          hidden={index !== current}
          className="hero-panel"
          tabIndex={0}
        >
          <div className="showcase-frame hero-frame">
            <ThemeImage light={tab.light} dark={tab.dark} alt={tab.alt} />
          </div>
        </div>
      ))}
    </div>
  );
}

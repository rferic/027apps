"use client";

import { useState } from "react";

/** The six everyday groups the Android app offers, same order and emojis. */
export const EMOJI_GROUPS = [
  {
    label: "home",
    emojis: ["🏠", "🛋️", "🛏️", "🧹", "🧽", "🧺", "🧼", "🚿", "🪣", "💡", "🔌", "🪴"],
  },
  {
    label: "kitchen",
    emojis: ["🛒", "🍽️", "🍳", "🥘", "🧴", "🧻", "🥛", "🍞", "🥦", "🍎", "☕", "🗑️"],
  },
  {
    label: "family",
    emojis: ["👨‍👩‍👧", "🧒", "🎒", "📚", "✏️", "🧸", "🍼", "🐕", "🐈", "🐟", "⚽", "🎨"],
  },
  {
    label: "papers",
    emojis: ["📄", "🧾", "💶", "🏦", "📅", "✉️", "📦", "🖨️", "🗂️", "🔑", "⏰", "🔧"],
  },
  {
    label: "health",
    emojis: ["💊", "🩺", "🏥", "🦷", "🏃", "🚴", "🏊", "🧘", "🚑", "☀️", "❄️", "🌧️"],
  },
  {
    label: "travel",
    emojis: ["🚗", "🚌", "🚲", "⛽", "🧳", "✈️", "🎁", "🎉", "🎂", "🎬", "🎮", "🎵"],
  },
] as const;

export interface EmojiLabels {
  /** Accessible name of the palette's trigger, e.g. "Insert emoji". */
  insert: string;
  home: string;
  kitchen: string;
  family: string;
  papers: string;
  health: string;
  travel: string;
}

/**
 * A palette of everyday emojis inserted into a text field. The keyboard still
 * types any other emoji; this is the same catalog and grouping as the app, and
 * every chip is a 44 px target.
 */
export function EmojiGrid({
  labels,
  onPick,
}: {
  labels: EmojiLabels;
  onPick: (emoji: string) => void;
}) {
  return (
    <div className="app-emoji-pop" role="group" aria-label={labels.insert}>
      {EMOJI_GROUPS.map((group) => (
        <div key={group.label} className="app-emoji-group">
          <p className="app-emoji-group-label">{labels[group.label]}</p>
          <div className="app-emoji-grid">
            {group.emojis.map((emoji) => (
              <button
                key={emoji}
                type="button"
                className="app-emoji-chip"
                aria-label={emoji}
                onClick={() => onPick(emoji)}
              >
                <span aria-hidden="true">{emoji}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function EmojiPalette({
  labels,
  onPick,
}: {
  labels: EmojiLabels;
  onPick: (emoji: string) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <span className="app-emoji">
      <button
        type="button"
        className="app-emoji-trigger"
        aria-label={labels.insert}
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <span aria-hidden="true">🙂</span>
      </button>
      {open ? <EmojiGrid labels={labels} onPick={onPick} /> : null}
    </span>
  );
}

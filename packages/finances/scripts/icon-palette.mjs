/**
 * Curated single-tone icon palette for the closed Finances catalogue.
 *
 * Every icon is drawn on a 24x24 grid with round stroke caps/joins and uses
 * `currentColor` (the renderers apply the token colour). Each entry is a list
 * of SVG path `d` strings so the panel, PWA and Android render the exact same
 * shapes. The generator validates that every catalogue icon key resolves here.
 */

const circle = (cx, cy, r) =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0`;

const rect = (x, y, width, height, radius = 0) => {
  if (radius <= 0) {
    return `M${x} ${y}h${width}v${height}h${-width}z`;
  }
  const r = radius;
  const w = width - 2 * r;
  const h = height - 2 * r;
  return (
    `M${x + r} ${y}h${w}a${r} ${r} 0 0 1 ${r} ${r}v${h}` +
    `a${r} ${r} 0 0 1 ${-r} ${r}h${-w}a${r} ${r} 0 0 1 ${-r} ${-r}` +
    `v${-h}a${r} ${r} 0 0 1 ${r} ${-r}z`
  );
};

/**
 * Icon key -> list of path `d` strings. Keep the names stable: they are the
 * value stored in `category_groups.icon` and `categories.icon`, returned by
 * the API and mirrored by the Android icon map.
 */
export const ICON_PALETTE = {
  // ---- Groups (14) ----
  house: ["M3 11l9-7 9 7", "M5 10v10h14V10", "M10 20v-6h4v6"],
  plug: ["M9 3v4", "M15 3v4", "M7 7h10v4a5 5 0 0 1-10 0V7z", "M12 16v5"],
  utensils: ["M6 3v7a2 2 0 0 0 4 0V3", "M8 12v9", "M17 3v18", "M17 3c2 2 2 5 0 7"],
  car: [
    "M4 16v-4l2-5h12l2 5v4",
    "M3 16h18",
    "M4 12h16",
    circle(7.5, 16, 2),
    circle(16.5, 16, 2),
  ],
  "medical-cross": ["M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"],
  users: [
    circle(9, 8, 3.5),
    circle(17, 9, 2.5),
    "M3 20c0-3 3-5 6-5s6 2 6 5",
    "M16 14c2.5.3 4.5 2 4.5 4.5",
  ],
  sparkles: [
    "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z",
    "M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z",
  ],
  "shopping-bag": ["M6 7h12l1 13H5z", "M9 7V5a3 3 0 0 1 6 0v2"],
  landmark: [
    "M3 21h18",
    "M4 10h16",
    "M5 10l7-6 7 6",
    "M7 10v8",
    "M12 10v8",
    "M17 10v8",
  ],
  "piggy-bank": [
    "M4 13a6 6 0 0 1 6-6h3a6 6 0 0 1 6 6v2a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z",
    "M4 13h8a2 2 0 0 1 0 4H4",
    "M13 7l1-3 3 2",
    "M8 19v2",
    "M16 19v2",
    "M12 10h4",
    circle(16.5, 11.5, 0.6),
  ],
  repeat: [
    "M4 9a4 4 0 0 1 4-4h9",
    "M14 2l3 3-3 3",
    "M20 15a4 4 0 0 1-4 4H7",
    "M10 22l-3-3 3-3",
  ],
  "trending-up": ["M3 17l6-6 4 4 8-9", "M15 6h6v6"],
  shapes: [circle(8, 8, 4), rect(13, 13, 7, 7, 1), "M17 3l4 7h-8z"],
  briefcase: [
    rect(3, 8, 18, 12, 2),
    "M9 8V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2",
    "M3 13h18",
  ],

  // ---- Leaves (60) ----
  key: [circle(8, 15, 4), "M11 12l8-8", "M16 4l4 4", "M14 6l3 3"],
  "house-percent": [
    "M3 11l9-7 9 7",
    "M5 10v10h14V10",
    circle(9, 15, 1),
    circle(15, 13, 1),
    "M9 19l6-8",
  ],
  buildings: [
    "M3 21h18",
    "M5 21V7l6-3v17",
    "M11 21V10h8v11",
    "M8 8h1M8 12h1M8 16h1M14 14h2M14 17h2",
  ],
  "shield-house": [
    "M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z",
    "M8 12l4-3 4 3",
    "M9.5 11.5V16h5v-4.5",
  ],
  hammer: ["M14 4l6 6-3 3-6-6z", "M12 8l-9 9 3 3 9-9"],
  sofa: [
    "M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3",
    "M2 13a2 2 0 0 1 4 0v2h12v-2a2 2 0 0 1 4 0v5H2z",
    "M6 18v2M18 18v2",
  ],
  bolt: ["M13 2L4 14h7l-1 8 9-12h-7z"],
  flame: [
    "M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4 0-6 1-9z",
  ],
  droplet: ["M12 3s6 6 6 11a6 6 0 0 1-12 0c0-5 6-11 6-11z"],
  wifi: ["M3 9a15 15 0 0 1 18 0", "M6 12.5a10 10 0 0 1 12 0", "M9 16a5 5 0 0 1 6 0", circle(12, 19, 1)],
  smartphone: [rect(7, 2, 10, 20, 2), "M11 18h2"],
  "shopping-cart": [
    "M3 4h2l2.5 11h10l2-8H6",
    circle(9, 19, 1.5),
    circle(17, 19, 1.5),
  ],
  plate: [circle(12, 12, 8), circle(12, 12, 4)],
  coffee: [
    "M4 8h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z",
    "M17 9h2a2 2 0 0 1 0 4h-2",
    "M8 3v2M12 3v2",
  ],
  "fuel-pump": [
    rect(4, 4, 10, 16, 1),
    rect(7, 8, 4, 4, 0),
    "M14 9h3v8a2 2 0 0 0 2 2",
    "M4 20h10",
  ],
  wrench: [
    "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9l-3.8 3.8z",
  ],
  "shield-check": ["M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z", "M9 12l2 2 4-4"],
  "file-check": ["M6 3h8l4 4v14H6z", "M14 3v4h4", "M9 14l2 2 4-4"],
  parking: [rect(4, 4, 16, 16, 3), "M9 17V7h4a3 3 0 0 1 0 6H9"],
  bus: [
    rect(5, 3, 14, 14, 2),
    "M5 11h14",
    "M7 17v2M17 17v2",
    circle(8.5, 14, 1),
    circle(15.5, 14, 1),
  ],
  pill: ["M10.5 20.5a5 5 0 0 1-7-7l8-8a5 5 0 0 1 7 7z", "M8.5 8.5l7 7"],
  stethoscope: [
    "M5 3v5a4 4 0 0 0 8 0V3",
    "M9 12v4a4 4 0 0 0 8 0v-3",
    circle(17, 10, 2),
  ],
  tooth: [
    "M6 3C4 3 3 5 3 8c0 4 2 6 2 9 0 3 1 4 2 4 2 0 2-3 2-5 0-2 1-2 3-2s3 0 3 2c0 2 0 5 2 5 1 0 2-1 2-4 0-3 2-5 2-9 0-3-1-5-3-5-2 0-3 1-5 1s-3-1-5-1z",
  ],
  "shield-plus": ["M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z", "M12 8v8M8 12h8"],
  activity: ["M3 12h4l2-6 4 12 2-6h6"],
  "graduation-cap": ["M2 9l10-5 10 5-10 5z", "M6 11v5c3 2 9 2 12 0v-5", "M22 9v6"],
  baby: [
    circle(12, 12, 8),
    circle(9, 11, 0.7),
    circle(15, 11, 0.7),
    "M9 15c1.5 1.5 4.5 1.5 6 0",
    "M10 4c0-1 2-2 3-1",
  ],
  palette: [
    "M12 3a9 9 0 1 0 0 18c1.5 0 2-1 2-2 0-1.5 1-2 2-2h1a4 4 0 0 0 4-4c0-5-4-10-9-10z",
    circle(7.5, 12, 1),
    circle(10, 8, 1),
    circle(14, 7.5, 1),
    circle(17, 11, 1),
  ],
  paw: [
    circle(6, 10, 2),
    circle(10, 6, 2),
    circle(14, 6, 2),
    circle(18, 10, 2),
    "M7 18c0-3 2-6 5-6s5 3 5 6c0 2-2 3-5 3s-5-1-5-3z",
  ],
  "hand-heart": [
    "M12 11c1.5-2.5 5-1.5 5 1 0 2.5-5 5-5 5s-5-2.5-5-5c0-2.5 3.5-3.5 5-1z",
    "M3 13v7l4 1h6l4-4v-2l-5 2",
  ],
  tv: [rect(3, 5, 18, 13, 2), "M8 21h8", "M10 9l4 2.5-4 2.5z"],
  plane: ["M22 2L9 15", "M22 2l-7 20-4-8-8-4z"],
  film: [rect(3, 4, 18, 16, 2), "M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"],
  dumbbell: ["M6 7v10M3 9v6M18 7v10M21 9v6M6 12h12"],
  shirt: ["M8 3l4 2 4-2 4 4-3 3v10H7V10L4 7z"],
  laptop: [rect(5, 5, 14, 10, 2), "M3 19h18"],
  spray: [rect(7, 8, 8, 13, 2), "M10 8V5h2v3", "M15 5h3M15 8h3M18 5v3", "M10 13h2"],
  percent: ["M19 5L5 19", circle(7, 7, 2.5), circle(17, 17, 2.5)],
  coins: [
    "M4 8c0-2 3.5-3 8-3s8 1 8 3-3.5 3-8 3-8-1-8-3z",
    "M4 8v4c0 2 3.5 3 8 3s8-1 8-3V8",
    "M4 12v4c0 2 3.5 3 8 3s8-1 8-3v-4",
  ],
  receipt: ["M6 3h12v18l-3-2-3 2-3-2-3 2z", "M9 8h6M9 12h6"],
  wallet: ["M4 7a2 2 0 0 1 2-2h11v4", rect(4, 7, 16, 13, 2), "M15 13h2"],
  jar: ["M7 8h10M6 8c0 10 1 13 6 13s6-3 6-13", "M7 4h10", "M7 6h10v2H7z"],
  "chart-line": ["M4 20V4", "M4 20h16", "M7 15l4-4 3 3 5-6", "M16 8h3v3"],
  umbrella: ["M12 3a9 9 0 0 1 9 9H3a9 9 0 0 1 9-9z", "M12 12v7a2 2 0 0 0 4 0"],
  "arrows-left-right": ["M4 8h16", "M17 5l3 3-3 3", "M20 16H4", "M7 13l-3 3 3 3"],
  banknote: [rect(3, 6, 18, 12, 2), circle(12, 12, 2.5), "M6 10v4M18 10v4"],
  scale: [
    "M12 3v18",
    "M8 21h8",
    "M5 7h14",
    "M5 7l-3 6h6z",
    "M19 7l-3 6h6z",
    "M4 13a3 3 0 0 0 6 0",
    "M14 13a3 3 0 0 0 6 0",
  ],
  "money-bag": [
    "M9 3h6l-1 4h-4z",
    "M8 7c-3 3-4 6-4 9a4 4 0 0 0 4 4h8a4 4 0 0 0 4-4c0-3-1-6-4-9z",
    "M12 11v6",
    "M10 14h4",
  ],
  armchair: [
    "M5 11V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3",
    "M4 11a2 2 0 0 1 4 0v4h8v-4a2 2 0 0 1 4 0v7H4z",
    "M6 18v2M18 18v2",
  ],
  "life-buoy": [
    circle(12, 12, 9),
    circle(12, 12, 4),
    "M5.6 5.6l3.6 3.6M14.8 14.8l3.6 3.6M18.4 5.6l-3.6 3.6M9.2 14.8l-3.6 3.6",
  ],
  "rotate-ccw": ["M3 12a9 9 0 1 0 3-7", "M3 4v5h5"],
  heart: ["M12 20s-7-4.5-7-10a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 5.5-7 10-7 10z"],
  "more-horizontal": [circle(5, 12, 1.5), circle(12, 12, 1.5), circle(19, 12, 1.5)],
  route: [circle(6, 19, 2), circle(18, 5, 2), "M8 19h5a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h5"],
  suitcase: [
    rect(3, 7, 18, 13, 2),
    "M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2",
    "M8 7v13M16 7v13",
  ],
  bowl: [
    "M4 12h16a8 8 0 0 1-16 0z",
    "M8 8c0-2 1-3 1-4",
    "M12 8c0-2 1-3 1-4",
    "M16 8c0-2 1-3 1-4",
  ],
  toolbox: [
    rect(3, 8, 18, 12, 2),
    "M8 8V6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2",
    "M3 13h18",
    "M10 13v2h4v-2",
  ],
  "book-open": [
    "M3 5c3-1 6-1 9 1 3-2 6-2 9-1v14c-3-1-6-1-9 1-3-2-6-2-9-1z",
    "M12 6v14",
  ],
  code: ["M8 6l-5 6 5 6", "M16 6l5 6-5 6", "M14 4l-4 16"],
  clipboard: [rect(5, 4, 14, 17, 2), "M9 4V3h6v1", "M9 10h6M9 14h6"],
};

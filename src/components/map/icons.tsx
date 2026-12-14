// Custom Leaflet divIcons with lucide SVGs. This avoids Leaflet's default
// marker images, which break under bundlers.
import L from "leaflet";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Briefcase, CalendarDays, Flag, GraduationCap, HandHeart, House, MapPinned, Package, Shield, Users } from "lucide-react";
import type { MapFeature } from "../../types";

function pin(icon: ReactElement, color: string, size: number, extraClass = "", badge?: number): L.DivIcon {
  const badgeHtml = badge ? `<span class="nara-badge">${badge}</span>` : "";
  return L.divIcon({
    className: "nara-marker",
    html: `<div class="nara-pin ${extraClass}" style="background:${color}">${renderToStaticMarkup(icon)}${badgeHtml}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
  });
}

const SHELTER = pin(<Shield />, "var(--color-slate-shelter)", 36);
const SHELTER_HIGHLIGHT = pin(<Shield />, "var(--color-slate-shelter)", 46, "nara-pin--highlight");
const DAY_LOCATION = pin(<Briefcase />, "var(--color-forest-400)", 38);
const GATHERING = pin(<Users />, "var(--color-forest-800)", 40);
const STORAGE = pin(<Package />, "var(--color-earth)", 38);
const ACTIVITY = pin(<CalendarDays />, "var(--color-heather)", 38);
const MEETING = pin(<Flag />, "var(--color-forest-600)", 40);
const BACKUP = pin(<MapPinned />, "var(--color-forest-400)", 38);

// Markers with a number badge, cached per number.
const badgeCache = new Map<string, L.DivIcon>();
function badgeIcon(kind: "resource" | "competency", n: number): L.DivIcon {
  const key = `${kind}-${n}`;
  const cached = badgeCache.get(key);
  if (cached) return cached;
  const icon =
    kind === "resource"
      ? pin(<HandHeart />, "var(--color-forest-500)", 38, "", n)
      : pin(<GraduationCap />, "var(--color-forest-700)", 40, "", n);
  badgeCache.set(key, icon);
  return icon;
}

// Home marker with a progress ring. Cached per whole percent.
const homeCache = new Map<number, L.DivIcon>();
function homeIcon(progress: number): L.DivIcon {
  const pct = Math.round(Math.min(Math.max(progress, 0), 1) * 100);
  const cached = homeCache.get(pct);
  if (cached) return cached;

  // Drawn as one SVG: progress ring, green disc and the house icon.
  const size = 56;
  const r = 25;
  const c = 2 * Math.PI * r;
  const house = renderToStaticMarkup(<House x={16} y={16} width={24} height={24} color="white" />);
  const html = `<svg class="nara-home" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true">
    <circle cx="28" cy="28" r="${r}" fill="white" stroke="var(--color-forest-100)" stroke-width="5"/>
    ${pct > 0 ? `<circle cx="28" cy="28" r="${r}" fill="none" stroke="var(--color-forest-600)" stroke-width="5"
      stroke-linecap="round" stroke-dasharray="${(c * pct) / 100} ${c}" transform="rotate(-90 28 28)"/>` : ""}
    <circle cx="28" cy="28" r="18" fill="var(--color-forest-600)"/>
    ${house}
  </svg>`;
  const icon = L.divIcon({
    className: "nara-marker",
    html,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
  });
  homeCache.set(pct, icon);
  return icon;
}

export function iconFor(f: MapFeature): L.DivIcon {
  switch (f.kind) {
    case "shelter":
      return f.highlighted ? SHELTER_HIGHLIGHT : SHELTER;
    case "home":
      return homeIcon(f.progress ?? 0);
    case "dayLocation":
      return DAY_LOCATION;
    case "gathering":
      return GATHERING;
    case "storage":
      return STORAGE;
    case "activity":
      return ACTIVITY;
    case "meeting":
      return MEETING;
    case "backup":
      return BACKUP;
    case "resource":
    case "competency":
      return badgeIcon(f.kind, f.badge ?? 0);
  }
}

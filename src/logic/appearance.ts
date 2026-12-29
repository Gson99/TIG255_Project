// Utseende: tema (ljust/mörkt/enhetens), färg, textstorlek, kontrast och rörelser.
// Inställningarna sätts som data-attribut på <html>. CSS:en i index.css byter färgvariablerna utifrån dem,
// så alla Tailwind-klasser (bg-forest-600, text-ink ...) följer med utan ändringar i komponenterna.
// Sparas i en egen localStorage-nyckel, inte i AppState.

export type ThemeChoice = "ljust" | "morkt" | "system";
export type Accent = "skog" | "hav" | "ljung" | "terrakotta";
export type TextSize = "normal" | "stor" | "storst";

export type Appearance = {
  theme: ThemeChoice;
  accent: Accent;
  textSize: TextSize;
  highContrast: boolean;
  reduceMotion: boolean;
  /** Den tecknade bilden av hemmet på Översikt. */
  showHouse: boolean;
};

export const APPEARANCE_STORAGE_KEY = "nara-utseende";

export const DEFAULT_APPEARANCE: Appearance = {
  theme: "system",
  accent: "skog",
  textSize: "normal",
  highContrast: false,
  reduceMotion: false,
  showHouse: true,
};

export const THEME_OPTIONS: { id: ThemeChoice; label: string; hint: string }[] = [
  { id: "ljust", label: "Ljust", hint: "Ljus bakgrund" },
  { id: "morkt", label: "Mörkt", hint: "Mörk bakgrund, skonsamt för ögonen i mörker" },
  { id: "system", label: "Som enheten", hint: "Följer telefonens eller datorns inställning" },
];

/** `swatch` = färgen i ljust läge (nyans 600), för att visa valet. */
export const ACCENT_OPTIONS: { id: Accent; label: string; swatch: string }[] = [
  { id: "skog", label: "Skog", swatch: "#3f6b4f" },
  { id: "hav", label: "Hav", swatch: "#375f80" },
  { id: "ljung", label: "Ljung", swatch: "#654d80" },
  { id: "terrakotta", label: "Terrakotta", swatch: "#924b31" },
];

export const TEXT_SIZE_OPTIONS: { id: TextSize; label: string; scale: number }[] = [
  { id: "normal", label: "Normal", scale: 1 },
  { id: "stor", label: "Stor", scale: 1.125 },
  { id: "storst", label: "Störst", scale: 1.25 },
];

function oneOf<T extends string>(value: unknown, allowed: readonly { id: T }[], fallback: T): T {
  return allowed.some((o) => o.id === value) ? (value as T) : fallback;
}

/** Läser sparade inställningar. Okända eller trasiga värden ersätts med standard. */
export function parseAppearance(raw: unknown): Appearance {
  const v = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  return {
    theme: oneOf(v.theme, THEME_OPTIONS, DEFAULT_APPEARANCE.theme),
    accent: oneOf(v.accent, ACCENT_OPTIONS, DEFAULT_APPEARANCE.accent),
    textSize: oneOf(v.textSize, TEXT_SIZE_OPTIONS, DEFAULT_APPEARANCE.textSize),
    highContrast: v.highContrast === true,
    reduceMotion: v.reduceMotion === true,
    showHouse: v.showHouse !== false,
  };
}

export function loadAppearance(): Appearance {
  try {
    const raw = localStorage.getItem(APPEARANCE_STORAGE_KEY);
    return parseAppearance(raw ? JSON.parse(raw) : null);
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

export function saveAppearance(a: Appearance): void {
  try {
    localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(a));
  } catch {
    // lagring saknas: valet gäller tills sidan stängs
  }
}

/** Ljust eller mörkt just nu. "system" följer enhetens inställning. */
export function resolveDark(theme: ThemeChoice, systemPrefersDark: boolean): boolean {
  return theme === "morkt" || (theme === "system" && systemPrefersDark);
}

/** Attributen som sätts på <html>. Rena värden, så att de kan testas. */
export function appearanceAttributes(a: Appearance, systemPrefersDark: boolean): Record<string, string> {
  return {
    "data-theme": resolveDark(a.theme, systemPrefersDark) ? "dark" : "light",
    "data-accent": a.accent,
    "data-text": a.textSize,
    "data-contrast": a.highContrast ? "high" : "normal",
    "data-motion": a.reduceMotion ? "reduce" : "normal",
  };
}

function systemDark(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;
}

/** Sätter attributen på <html> och färgen i webbläsarens adressfält. */
export function applyAppearance(a: Appearance, root: HTMLElement = document.documentElement): void {
  const attrs = appearanceAttributes(a, systemDark());
  for (const [k, v] of Object.entries(attrs)) root.setAttribute(k, v);
  root.style.colorScheme = attrs["data-theme"] === "dark" ? "dark" : "light";
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    const accent = ACCENT_OPTIONS.find((o) => o.id === a.accent)?.swatch ?? "#3f6b4f";
    meta.setAttribute("content", attrs["data-theme"] === "dark" ? "#161a18" : accent);
  }
}

/** Följer enhetens tema när valet är "Som enheten". Returnerar en funktion som slutar lyssna. */
export function watchSystemTheme(get: () => Appearance): () => void {
  if (typeof matchMedia !== "function") return () => {};
  const mq = matchMedia("(prefers-color-scheme: dark)");
  const onChange = () => {
    if (get().theme === "system") applyAppearance(get());
  };
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

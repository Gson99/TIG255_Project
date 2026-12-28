import { useState } from "react";
import { Loader2, MapPin } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import { LOOKUP_NOTE, setPlacePoint, unlocatedPlaces, type PlaceHit, type UnlocatedPlace } from "../logic/placeLookup";
import type { PlaceKind } from "../types";

const KIND: Record<PlaceKind, string> = { hem: "hem", jobb: "jobb", skola: "skola", annat: "annan plats" };

type Lookup = { hits: PlaceHit[]; shown: number } | "none" | "error";

async function searchPlace(text: string): Promise<PlaceHit[]> {
  const res = await fetch(`/api/geocode?q=${encodeURIComponent(text)}`);
  if (!res.ok) throw new Error("geocode");
  const data = (await res.json()) as { hits?: PlaceHit[] };
  return Array.isArray(data.hits) ? data.hits : [];
}

/**
 * Places from the interview or profile that are only text ("skola i Angered") become points on the map,
 * so the nearest shelter can be shown (persona test 2026-12-22, Ahmed and Fatima). The user confirms each point.
 */
export default function PlacesToLocate() {
  const { state, update } = useApp();
  const places = unlocatedPlaces(state);
  const [lookups, setLookups] = useState<Record<string, Lookup>>({});
  const [busy, setBusy] = useState(false);
  if (places.length === 0) return null;

  const key = (p: UnlocatedPlace) => `${p.memberId}:${p.placeIndex}:${p.description}`;

  async function lookUpAll() {
    setBusy(true);
    for (const p of places) {
      if (lookups[key(p)]) continue;
      let result: Lookup;
      try {
        const hits = await searchPlace(p.description);
        result = hits.length > 0 ? { hits, shown: 0 } : "none";
      } catch {
        result = "error";
      }
      setLookups((prev) => ({ ...prev, [key(p)]: result }));
    }
    setBusy(false);
  }

  const looked = places.some((p) => lookups[key(p)]);

  return (
    <section aria-labelledby="ptl-title" className="space-y-3 rounded-xl border border-forest-200 bg-white p-3 text-sm">
      <h3 id="ptl-title" className="flex items-center gap-2 font-medium">
        <MapPin size={16} aria-hidden="true" /> Platser som saknar punkt på kartan
      </h3>
      <p>Visa de här platserna på kartan, så ser du närmaste skyddsrum för var och en.</p>
      <ul className="space-y-2">
        {places.map((p) => {
          const l = lookups[key(p)];
          const hit = l && typeof l === "object" ? l.hits[l.shown] : null;
          return (
            <li key={key(p)} className="rounded-lg bg-paper p-2">
              <p>
                <span className="font-medium">
                  {p.memberName}, {KIND[p.kind]}:
                </span>{" "}
                {p.description}
              </p>
              {hit && (
                <div className="mt-1 space-y-1">
                  <p>
                    Är det här rätt plats? <span className="font-medium">{hit.label}</span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="btn-secondary" onClick={() => update((s) => setPlacePoint(s, p.memberId, p.placeIndex, hit.lat, hit.lng))}>
                      Ja, det stämmer
                    </button>
                    <button
                      type="button"
                      className="min-h-11 px-2 font-medium text-forest-700 underline underline-offset-2"
                      onClick={() =>
                        setLookups((prev) => {
                          const cur = prev[key(p)];
                          if (!cur || typeof cur !== "object") return prev;
                          return { ...prev, [key(p)]: cur.shown + 1 < cur.hits.length ? { ...cur, shown: cur.shown + 1 } : "none" };
                        })
                      }
                    >
                      Nej
                    </button>
                  </div>
                </div>
              )}
              {l === "none" && <p className="mt-1 text-ink-soft">Hittade ingen passande plats. Välj den själv under Min beredskap → Översikt → Redigera profil.</p>}
              {l === "error" && <p className="mt-1 text-ink-soft">Kartsökningen svarar inte just nu. Försök igen senare, eller välj platsen själv under Redigera profil.</p>}
            </li>
          );
        })}
      </ul>
      {!looked || places.some((p) => !lookups[key(p)]) ? (
        <button type="button" className="btn-secondary" disabled={busy} onClick={lookUpAll}>
          {busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <MapPin size={16} aria-hidden="true" />}
          {busy ? "Letar …" : "Hitta platserna på kartan"}
        </button>
      ) : null}
      <p className="text-xs text-ink-soft">{LOOKUP_NOTE}</p>
    </section>
  );
}

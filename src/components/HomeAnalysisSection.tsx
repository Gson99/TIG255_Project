import { useEffect, useId, useRef, useState } from "react";
import { Check, ImagePlus, ListPlus, Loader2, Sparkles, X } from "lucide-react";
import { useApp } from "../state/AppStateContext";
import { useAi } from "../state/AiContext";
import { providerCompany, providerDataNote } from "../logic/ai/modes";
import { addQuestOnce } from "../logic/customQuests";
import {
  homeActionQuestId,
  questFromHomeAction,
  type Basement,
  type HomeAction,
  type HomeForm,
} from "../logic/homeGuidance";
import { checkCount, checkUploadFile, MAX_IMAGES, type HomeImage } from "../logic/homeImages";
import { prepareImage } from "../logic/imageResize";
import { runHomeAnalysis, type HomeResult } from "../logic/homeRunner";
import type { HousingType } from "../types";
import AiTag from "./ui/AiTag";
import SourceTag from "./ui/SourceTag";

type Picture = { id: number; image: HomeImage; url: string };

const HOUSING: { id: HousingType; label: string }[] = [
  { id: "lägenhet", label: "Lägenhet" },
  { id: "radhus", label: "Radhus" },
  { id: "villa", label: "Villa" },
];
const BASEMENT: { id: Basement; label: string }[] = [
  { id: "ja", label: "Ja" },
  { id: "nej", label: "Nej" },
  { id: "vet ej", label: "Vet ej" },
];

function ActionRow({ action, origin }: { action: HomeAction; origin: "rules" | "ai" }) {
  const { state, update } = useApp();
  const id = homeActionQuestId(action);
  const added = state.customQuests.some((q) => q.id === id);
  const done = state.completedQuestIds.includes(id);
  return (
    <li className="rounded-xl border border-sand-200 bg-white p-3">
      <div className="flex items-start justify-between gap-2">
        <p>{action.action}</p>
        {action.source === "AI-förslag" ? <AiTag label="AI-förslag" /> : <SourceTag source="mcf" />}
      </div>
      {action.source === "Ready Together" && <p className="mt-1 text-xs text-ink-soft">Källa: Ready Together (sammanfattning, brittisk källa)</p>}
      {done ? (
        <p className="mt-2 flex items-center gap-2 text-forest-800">
          <Check size={18} aria-hidden="true" /> Uppgiften är klar
        </p>
      ) : (
        <button
          type="button"
          disabled={added}
          onClick={() => update((s) => ({ ...s, customQuests: addQuestOnce(s.customQuests, questFromHomeAction(action, origin)) }))}
          className="btn-secondary mt-2 disabled:opacity-60"
        >
          {added ? (
            <>
              <Check size={18} aria-hidden="true" /> Uppgift tillagd (se fliken Uppdrag)
            </>
          ) : (
            <>
              <ListPlus size={18} aria-hidden="true" /> Gör till uppgift
            </>
          )}
        </button>
      )}
    </li>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h4 className="font-semibold">{title}</h4>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        {items.map((t, i) => (
          <li key={`${i}-${t}`}>{t}</li>
        ))}
      </ul>
    </div>
  );
}

/** "Bostadsanalys": pictures + form. Pictures stay in memory and are sent to the AI only when the user presses Analysera. */
export default function HomeAnalysisSection() {
  const { state } = useApp();
  const ai = useAi();
  const ids = { floors: useId(), windows: useId(), file: useId(), consent: useId() };
  const nextId = useRef(1);
  const [form, setForm] = useState<HomeForm>({
    housing: state.household.housingKnown ? state.household.housingType : null,
    floors: state.profile.floor ?? "",
    windows: "",
    basement: state.profile.basement === true ? "ja" : state.profile.basement === false ? "nej" : "vet ej",
  });
  const [pictures, setPictures] = useState<Picture[]>([]);
  const [error, setError] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<HomeResult | null>(null);
  const picturesRef = useRef(pictures);
  picturesRef.current = pictures;

  // Free the preview URLs when the section is closed.
  useEffect(() => () => picturesRef.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  const isServerAi = ai.mode === "server";
  const patch = (p: Partial<HomeForm>) => setForm((f) => ({ ...f, ...p }));

  async function addFiles(files: FileList | null) {
    setError("");
    const list = Array.from(files ?? []);
    if (list.length === 0) return;
    const countError = checkCount(pictures.length, list.length);
    if (countError) return setError(countError);
    const bad = list.map(checkUploadFile).find((e) => e !== null);
    if (bad) return setError(bad);
    const added: Picture[] = [];
    try {
      for (const file of list) {
        added.push({ id: nextId.current++, image: await prepareImage(file), url: URL.createObjectURL(file) });
      }
      // Check the limit again against the latest list: other uploads may have finished while this one was being read.
      // Revoking is harmless if React runs the updater twice.
      setPictures((p) => {
        const room = Math.max(0, MAX_IMAGES - p.length);
        added.slice(room).forEach((x) => URL.revokeObjectURL(x.url));
        return [...p, ...added.slice(0, room)];
      });
      if (added.length + picturesRef.current.length > MAX_IMAGES) setError(`Du kan ha högst ${MAX_IMAGES} bilder. Några bilder lades inte till.`);
      setConsent(false); // consent must cover exactly the pictures that are sent
    } catch (e) {
      added.forEach((p) => URL.revokeObjectURL(p.url));
      setError(e instanceof Error ? e.message : "Bilden gick inte att läsa.");
    }
  }

  function remove(id: number) {
    const p = pictures.find((x) => x.id === id);
    if (p) URL.revokeObjectURL(p.url);
    setPictures((all) => all.filter((x) => x.id !== id));
    setConsent(false);
  }

  async function analyse() {
    setBusy(true);
    // Pictures are only sent in server mode and only after consent. Otherwise nothing leaves the device.
    const send = isServerAi && consent ? pictures.map((p) => p.image) : [];
    setResult(await runHomeAnalysis(ai.adapter, state, form, send));
    setBusy(false);
  }

  const shown = result?.analysis ?? null;
  const canAnalyse = !busy && isServerAi && form.housing !== null && (pictures.length === 0 || consent);

  return (
    <div className="space-y-4">
      <p className="text-ink-soft">
        Ladda upp upp till {MAX_IMAGES} bilder eller en planritning av bostaden och fyll i uppgifterna nedan. Du får vägledning om möjliga risker, rum som
        kan ge bättre skydd och åtgärder. Det är vägledning, inte en garanti.
      </p>

      <fieldset className="space-y-3 rounded-2xl border border-sand-200 bg-white p-4">
        <legend className="px-1 font-semibold">Om bostaden</legend>
        <div className="flex flex-wrap gap-2">
          {HOUSING.map(({ id, label }) => (
            <label
              key={id}
              className={`flex min-h-11 cursor-pointer items-center rounded-xl border px-4 ${form.housing === id ? "border-forest-600 bg-forest-600 text-white" : "border-sand-300 bg-white"}`}
            >
              <input type="radio" name="home-housing" className="sr-only" checked={form.housing === id} onChange={() => patch({ housing: id })} />
              {label}
            </label>
          ))}
        </div>
        <div>
          <label htmlFor={ids.floors} className="mb-1 block text-sm text-ink-soft">
            Våningsplan (hur många, eller vilken våning du bor på)
          </label>
          <input
            id={ids.floors}
            value={form.floors}
            onChange={(e) => patch({ floors: e.target.value })}
            placeholder="t.ex. 2"
            className="min-h-11 w-full rounded-lg border border-sand-300 bg-white px-3"
          />
        </div>
        <div>
          <label htmlFor={ids.windows} className="mb-1 block text-sm text-ink-soft">
            Fönster (antal och riktning, fritt)
          </label>
          <input
            id={ids.windows}
            value={form.windows}
            onChange={(e) => patch({ windows: e.target.value })}
            placeholder="t.ex. 5 fönster, mot söder och väster"
            className="min-h-11 w-full rounded-lg border border-sand-300 bg-white px-3"
          />
        </div>
        <div role="radiogroup" aria-label="Finns det en källare?">
          <p className="mb-1 text-sm text-ink-soft">Finns det en källare?</p>
          <div className="flex flex-wrap gap-2">
            {BASEMENT.map(({ id, label }) => (
              <label
                key={id}
                className={`flex min-h-11 cursor-pointer items-center rounded-xl border px-4 ${form.basement === id ? "border-forest-600 bg-forest-600 text-white" : "border-sand-300 bg-white"}`}
              >
                <input type="radio" name="home-basement" className="sr-only" checked={form.basement === id} onChange={() => patch({ basement: id })} />
                {label}
              </label>
            ))}
          </div>
        </div>
      </fieldset>

      <div className="space-y-3 rounded-2xl border border-sand-200 bg-white p-4">
        <h3 className="font-semibold">Bilder (valfritt)</h3>
        <p className="text-sm text-ink-soft">
          jpeg, png, webp eller gif, högst 5 MB per bild. Bilden skalas ned här i webbläsaren. Undvik personer, namn, adresser och andra personuppgifter i
          bilderna.
        </p>
        {pictures.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {pictures.map((p, i) => (
              <li key={p.id} className="relative">
                <img src={p.url} alt={`Vald bild ${i + 1}`} className="h-24 w-24 rounded-lg border border-sand-200 object-cover" />
                <button
                  type="button"
                  onClick={() => remove(p.id)}
                  aria-label={`Ta bort bild ${i + 1}`}
                  className="absolute -top-2 -right-2 flex h-8 w-8 items-center justify-center rounded-full border border-sand-300 bg-white"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {pictures.length < MAX_IMAGES && (
          <div>
            <label htmlFor={ids.file} className="btn-secondary cursor-pointer">
              <ImagePlus size={18} aria-hidden="true" /> Välj bild
            </label>
            <input
              id={ids.file}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              multiple
              className="sr-only"
              onChange={(e) => {
                void addFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </div>
        )}
        {error && (
          <p className="rounded-lg bg-red-50 p-2 text-sm text-red-900" role="alert">
            {error}
          </p>
        )}
        <p className="text-sm text-ink-soft">Bilderna sparas inte. De finns bara i minnet medan du är här och försvinner när du laddar om sidan.</p>

        {pictures.length > 0 && (
          isServerAi ? (
            <label htmlFor={ids.consent} className="flex items-start gap-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
              <input id={ids.consent} type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 h-5 w-5 shrink-0" />
              <span>
                Jag samtycker till att bilderna skickas till {ai.serverName} ({providerCompany(ai.serverName)}) via appens server när jag trycker
                Analysera. De skickas inte förrän då. Jag har undvikit personer och personuppgifter i bilderna.
                {providerDataNote(ai.serverName) && ` ${providerDataNote(ai.serverName)}`}
              </span>
            </label>
          ) : (
            <p className="rounded-xl bg-sand-100 p-3 text-sm">Bilderna används inte i det här läget. De skickas ingenstans.</p>
          )
        )}

        <button
          type="button"
          onClick={analyse}
          disabled={!canAnalyse}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-forest-600 font-semibold text-white hover:bg-forest-700 disabled:opacity-50"
        >
          {busy ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <Sparkles size={18} aria-hidden="true" />}
          {busy ? "Analyserar …" : "Analysera"}
        </button>
        {form.housing === null && <p className="text-xs text-ink-soft">Välj typ av bostad ovan för att kunna analysera.</p>}
        {pictures.length > 0 && isServerAi && !consent && <p className="text-xs text-ink-soft">Kryssa i samtycket för att kunna analysera med bilderna.</p>}
      </div>

      {(result?.error || (!result && !isServerAi && ai.status !== "checking")) && (
        <p className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900" role="status">
          {result?.error ?? `Bostadsanalysen görs av AI:n via servern (${ai.serverName}, eller Llama lokalt utan internet). Ingen sådan AI är ansluten just nu.`}
        </p>
      )}

      {shown && (
      <div className="space-y-3" aria-live="polite">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <AiTag label={`Analys av bostaden (${ai.serverName})`} />
        </div>
        <p className="rounded-2xl bg-forest-50 p-4 text-forest-900">{shown.summary}</p>
        <List title="Möjliga riskfaktorer" items={shown.risks} />
        {shown.rooms.length > 0 && (
          <div>
            <h4 className="font-semibold">Rum som kan ge bättre skydd</h4>
            <ul className="mt-1 space-y-2">
              {shown.rooms.map((r, i) => (
                <li key={`${i}-${r.room}`}className="rounded-xl bg-sand-100 p-3">
                  <p className="font-medium">{r.room}</p>
                  <p className="text-sm">{r.reason}</p>
                </li>
              ))}
            </ul>
          </div>
        )}
        {shown.actions.length > 0 && (
          <div>
            <h4 className="font-semibold">Förebyggande åtgärder</h4>
            <ul className="mt-1 space-y-2">
              {shown.actions.map((a, i) => (
                <ActionRow key={`${i}-${a.action}`} action={a} origin="ai" />
              ))}
            </ul>
          </div>
        )}
        <List title="Vad som inte kan bedömas" items={shown.notSeen} />
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 font-medium text-amber-950">{shown.disclaimer}</p>
        {result && result.sources.length > 0 && <p className="text-sm text-ink-soft">Baserat på: {result.sources.map((s) => s.label).join(", ")}</p>}
      </div>
      )}
    </div>
  );
}

// Fetches proactive tips from the AI automatically (no button needed), once per version of the group's data.
// One shared store, so the map and Min beredskap use the same answer (one call to the AI, not two).
import { useEffect, useSyncExternalStore } from "react";
import { buildServerContext } from "../logic/ai/context";
import { errorText } from "../logic/ai/chat";
import { hashText, loadCachedTips, parseAiTips, saveCachedTips, type AiTipsResult } from "../logic/aiTips";
import { useAi } from "./AiContext";
import { useApp } from "./AppStateContext";

/** Wait this long after the last change before asking, so typing in a form does not cause many calls. */
const DEBOUNCE_MS = 4000;

export type AiTipsState =
  | { status: "no-ai" }
  | { status: "loading"; previous: AiTipsResult | null }
  | { status: "ok"; result: AiTipsResult }
  | { status: "error"; message: string; previous: AiTipsResult | null };

let current: { key: string; value: AiTipsState } = { key: "", value: { status: "no-ai" } };
let timer: ReturnType<typeof setTimeout> | undefined;
let running = "";
const listeners = new Set<() => void>();

function set(key: string, value: AiTipsState) {
  current = { key, value };
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function previousOf(v: AiTipsState): AiTipsResult | null {
  return v.status === "ok" ? v.result : v.status === "loading" || v.status === "error" ? v.previous : null;
}

/** Proactive AI tips for the group's current data. Refetches automatically when the data changes. */
export function useAiTips(): { tips: AiTipsState; refresh: () => void } {
  const { state } = useApp();
  const ai = useAi();
  const serverAi = ai.mode === "server";
  const context = buildServerContext(state, null);
  const key = serverAi ? hashText(JSON.stringify(context)) : "";
  const value = useSyncExternalStore(subscribe, () => current.value, () => current.value);

  function fetchNow(force: boolean) {
    if (!serverAi) return;
    if (!force) {
      const cached = loadCachedTips(key);
      if (cached) return set(key, { status: "ok", result: cached });
    }
    if (running === key && !force) return;
    running = key;
    set(key, { status: "loading", previous: previousOf(current.value) });
    ai.adapter
      .structured("tips", null, { uppgift: "Ge proaktiva tips och frågor till gruppen." }, context)
      .then((res) => {
        if (current.key !== key) return; // the data changed while waiting: a newer call takes over
        const tips = res ? parseAiTips(res.data) : null;
        if (!res || !tips) {
          set(key, { status: "error", message: "AI:ns tips hade fel format. Försök igen.", previous: previousOf(current.value) });
          return;
        }
        const result: AiTipsResult = { tips, sources: res.sources, at: new Date().toISOString() };
        saveCachedTips(key, result);
        set(key, { status: "ok", result });
      })
      .catch((e: unknown) => {
        if (current.key === key) set(key, { status: "error", message: errorText(ai.serverName, e), previous: previousOf(current.value) });
      })
      .finally(() => {
        if (running === key) running = "";
      });
  }

  useEffect(() => {
    if (!serverAi) {
      if (current.value.status !== "no-ai") set("", { status: "no-ai" });
      return;
    }
    if (current.key === key && current.value.status !== "no-ai") return;
    const cached = loadCachedTips(key);
    if (cached) return set(key, { status: "ok", result: cached });
    clearTimeout(timer);
    // Show the old tips while waiting for the new ones.
    set(key, { status: "loading", previous: previousOf(current.value) });
    timer = setTimeout(() => fetchNow(false), DEBOUNCE_MS);
    // Only when the group's data (key) or the AI changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, serverAi]);

  return { tips: value, refresh: () => fetchNow(true) };
}

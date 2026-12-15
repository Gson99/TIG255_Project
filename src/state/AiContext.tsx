// AI availability (checked on load), the chosen AI mode and the guide's chat history.
// The chat is UI state only – it is not part of the persisted AppState.
// The mode choice is saved separately in localStorage (own key).
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { checkOllama } from "../logic/ollama";
import {
  availableModes,
  checkServerAi,
  getAdapter,
  loadChosenMode,
  modeLabel,
  resolveMode,
  saveChosenMode,
  type AiAdapter,
  type AiMode,
  type Availability,
} from "../logic/ai";
import type { ChatMessage } from "../types";

type AiStatus = "checking" | "online" | "offline";

type AiContextValue = {
  /** Detection state for the whole check (Ollama + the server's AI). */
  status: AiStatus;
  /** The mode in use (the chosen one, the first available one, or "none" if no AI is connected). */
  mode: AiMode;
  modeLabel: string;
  adapter: AiAdapter;
  availableModes: AiMode[];
  setMode: (mode: AiMode) => void;
  /** Name of the server's AI ("Gemini", or "Llama (lokal)"). Use in texts instead of a fixed name. */
  serverName: string;
  /** Ollama model if Ollama is the active mode, otherwise null. Used by target/plan suggestions. */
  suggestModel: string | null;
  recheck: () => void;
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
};

const AiCtx = createContext<AiContextValue | null>(null);

export function AiProvider({ children }: { children: ReactNode }) {
  const [checking, setChecking] = useState(true);
  const [ollamaModel, setOllamaModel] = useState<string | null>(null);
  const [serverModel, setServerModel] = useState<string | null>(null);
  const [serverName, setServerName] = useState("Gemini");
  const [chosen, setChosen] = useState<AiMode | null>(loadChosenMode);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const recheck = useCallback(() => {
    setChecking(true);
    Promise.all([checkOllama(), checkServerAi()]).then(([o, c]) => {
      setOllamaModel(o);
      setServerModel(c?.model ?? null);
      if (c) setServerName(c.name);
      setChecking(false);
    });
  }, []);

  useEffect(recheck, [recheck]);

  const value = useMemo<AiContextValue>(() => {
    const available: Availability = {
      ollama: ollamaModel !== null,
      server: serverModel !== null,
    };
    const mode = resolveMode(chosen, available);
    const details = { ollamaModel, serverModel, serverName };
    return {
      status: checking ? "checking" : mode === "none" ? "offline" : "online",
      mode,
      modeLabel: modeLabel(mode, details),
      adapter: getAdapter(mode, details),
      availableModes: availableModes(available),
      setMode: (m) => {
        setChosen(m);
        saveChosenMode(m);
      },
      serverName,
      suggestModel: mode === "ollama" ? ollamaModel : null,
      recheck,
      messages,
      setMessages,
    };
  }, [checking, ollamaModel, serverModel, serverName, chosen, messages, recheck]);

  return <AiCtx.Provider value={value}>{children}</AiCtx.Provider>;
}

export function useAi(): AiContextValue {
  const ctx = useContext(AiCtx);
  if (!ctx) throw new Error("useAi must be used inside AiProvider");
  return ctx;
}

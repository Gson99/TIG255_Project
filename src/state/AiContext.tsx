// AI availability (checked on load), the chosen AI mode and the guide's chat history.
// The chat is UI state only – it is not part of the persisted AppState.
// The mode choice is saved separately in localStorage (own key).
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { checkOllama } from "../logic/ollama";
import {
  availableModes,
  checkClaude,
  getAdapter,
  isArtifactAvailable,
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
  /** Detection state for the whole check (Ollama + Claude backend). */
  status: AiStatus;
  /** The mode in use (the chosen one, or simulated if it is not available). */
  mode: AiMode;
  modeLabel: string;
  adapter: AiAdapter;
  availableModes: AiMode[];
  setMode: (mode: AiMode) => void;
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
  const [claudeModel, setClaudeModel] = useState<string | null>(null);
  const [artifact, setArtifact] = useState(false);
  const [chosen, setChosen] = useState<AiMode | null>(loadChosenMode);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const recheck = useCallback(() => {
    setChecking(true);
    Promise.all([checkOllama(), checkClaude()]).then(([o, c]) => {
      setOllamaModel(o);
      setClaudeModel(c);
      setArtifact(isArtifactAvailable());
      setChecking(false);
    });
  }, []);

  useEffect(recheck, [recheck]);

  const value = useMemo<AiContextValue>(() => {
    const available: Availability = {
      simulated: true,
      ollama: ollamaModel !== null,
      claude: claudeModel !== null,
      artifact,
    };
    const mode = resolveMode(chosen, available);
    const details = { ollamaModel, claudeModel };
    return {
      status: checking ? "checking" : mode === "simulated" ? "offline" : "online",
      mode,
      modeLabel: modeLabel(mode, details),
      adapter: getAdapter(mode, details),
      availableModes: availableModes(available),
      setMode: (m) => {
        setChosen(m);
        saveChosenMode(m);
      },
      suggestModel: mode === "ollama" ? ollamaModel : null,
      recheck,
      messages,
      setMessages,
    };
  }, [checking, ollamaModel, claudeModel, artifact, chosen, messages, recheck]);

  return <AiCtx.Provider value={value}>{children}</AiCtx.Provider>;
}

export function useAi(): AiContextValue {
  const ctx = useContext(AiCtx);
  if (!ctx) throw new Error("useAi must be used inside AiProvider");
  return ctx;
}

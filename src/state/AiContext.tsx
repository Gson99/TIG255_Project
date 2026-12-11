// AI availability (checked once on load) and the guide's chat history.
// The chat is UI state only – it is not part of the persisted AppState.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { checkOllama } from "../logic/ollama";
import type { ChatMessage } from "../types";

type AiStatus = "checking" | "online" | "offline";

type AiContextValue = {
  status: AiStatus;
  model: string | null;
  recheck: () => void;
  messages: ChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<ChatMessage[]>>;
};

const AiCtx = createContext<AiContextValue | null>(null);

export function AiProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AiStatus>("checking");
  const [model, setModel] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const recheck = useCallback(() => {
    setStatus("checking");
    checkOllama().then((m) => {
      setModel(m);
      setStatus(m ? "online" : "offline");
    });
  }, []);

  useEffect(recheck, [recheck]);

  return <AiCtx.Provider value={{ status, model, recheck, messages, setMessages }}>{children}</AiCtx.Provider>;
}

export function useAi(): AiContextValue {
  const ctx = useContext(AiCtx);
  if (!ctx) throw new Error("useAi must be used inside AiProvider");
  return ctx;
}

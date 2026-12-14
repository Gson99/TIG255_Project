import { describe, expect, it } from "vitest";
import { getKnowledge } from "./rag";
import { emptyToolState, executeTool, NO_HITS_TEXT, TOOL_DEFINITIONS, type ToolContext } from "./tools";

const { search } = getKnowledge();
const ctx: ToolContext = {
  profile: { medlemmar: [{ namn: "Anna" }] },
  plan: null,
  map: { skyddsrum: [{ id: "1", avstand_m: 120 }] },
  quests: [],
};

describe("verktygsdefinitioner", () => {
  it("är strict med additionalProperties false och alla fält i required", () => {
    expect(TOOL_DEFINITIONS).toHaveLength(7);
    for (const tool of TOOL_DEFINITIONS) {
      expect(tool.strict).toBe(true);
      const schema = tool.input_schema;
      expect(schema.type).toBe("object");
      expect(schema.additionalProperties).toBe(false);
      expect([...(schema.required ?? [])].sort()).toEqual(Object.keys(schema.properties as object).sort());
    }
  });

  it("har rätt parametrar", () => {
    const props = (name: string) =>
      Object.keys((TOOL_DEFINITIONS.find((t) => t.name === name)?.input_schema.properties as object) ?? {});
    expect(props("sok_kunskap")).toEqual(["fraga"]);
    expect(props("skapa_quest")).toEqual(["titel", "beskrivning", "kalla", "kopplad_brist"]);
    expect(props("uppdatera_profil")).toEqual(["andringar"]);
    expect(props("hamta_plan")).toEqual([]);
  });
});

describe("executeTool", () => {
  it("sok_kunskap returnerar chunks med källa och samlar källor", () => {
    const state = emptyToolState();
    const r = executeTool("sok_kunskap", { fraga: "vatten liter per dygn" }, ctx, search, state);
    expect(r.isError).toBe(false);
    expect(r.content).toContain("[MCF | Vatten | källtext");
    expect(state.sources[0]).toMatchObject({ source: "MCF", section: "Vatten", kind: "källtext" });
    // Upprepad sökning ger inga dubbletter.
    executeTool("sok_kunskap", { fraga: "vatten liter per dygn" }, ctx, search, state);
    const keys = state.sources.map((s) => `${s.source}|${s.section}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("sok_kunskap säger tydligt när inget hittas", () => {
    const state = emptyToolState();
    const r = executeTool("sok_kunskap", { fraga: "xyzzyqqq" }, ctx, search, state);
    expect(r.content).toBe(NO_HITS_TEXT);
    expect(r.content).toContain("Inget hittades i kunskapsbasen");
    expect(state.sources).toEqual([]);
  });

  it("hamta_* returnerar gruppens data eller att den saknas", () => {
    const state = emptyToolState();
    expect(executeTool("hamta_profil", {}, ctx, search, state).content).toContain("Anna");
    expect(executeTool("hamta_karta", {}, ctx, search, state).content).toContain("avstand_m");
    expect(executeTool("hamta_plan", {}, ctx, search, state).content).toContain("Ingen plan");
  });

  it("uppdatera_* och skapa_quest blir förslag, inte ändringar", () => {
    const state = emptyToolState();
    const p = executeTool("uppdatera_profil", { andringar: '{"husdjur":["katt"]}' }, ctx, search, state);
    expect(p.isError).toBe(false);
    executeTool("uppdatera_plan", { andringar: '{"motesplats":"Torget"}' }, ctx, search, state);
    executeTool(
      "skapa_quest",
      { titel: "Fyll vattenflaskor", beskrivning: "Fyll 20 liter", kalla: "MCF", kopplad_brist: "vatten-1" },
      ctx,
      search,
      state,
    );
    expect(state.proposals.map((x) => x.tool)).toEqual(["uppdatera_profil", "uppdatera_plan", "skapa_quest"]);
    expect(state.proposals[0].input).toEqual({ andringar: { husdjur: ["katt"] } });
    expect(state.proposals[2].input).toMatchObject({ titel: "Fyll vattenflaskor", kopplad_brist: "vatten-1" });
    expect(new Set(state.proposals.map((x) => x.id)).size).toBe(3);
  });

  it("ger fel för ogiltig input och okända verktyg", () => {
    const state = emptyToolState();
    expect(executeTool("uppdatera_plan", { andringar: "inte json" }, ctx, search, state).isError).toBe(true);
    expect(executeTool("uppdatera_plan", { andringar: "[1]" }, ctx, search, state).isError).toBe(true);
    expect(executeTool("skapa_quest", { titel: "x" }, ctx, search, state).isError).toBe(true);
    expect(executeTool("sok_kunskap", {}, ctx, search, state).isError).toBe(true);
    expect(executeTool("finns_inte", {}, ctx, search, state).isError).toBe(true);
    expect(state.proposals).toEqual([]);
  });
});

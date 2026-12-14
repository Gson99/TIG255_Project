import { describe, expect, it } from "vitest";
import { defaultState } from "../src/state/defaultState";
import type { AppState } from "../src/types";
import { toAiProfile } from "../src/logic/profile";
import { STRUCTURED_TASKS } from "./schemas";
import { validate, type JsonSchema } from "./validate";

function checkStrict(schema: JsonSchema, path = "$"): void {
  if (schema.type === "object") {
    expect(schema.additionalProperties, path).toBe(false);
    expect([...(schema.required ?? [])].sort(), path).toEqual(Object.keys(schema.properties ?? {}).sort());
    for (const [k, v] of Object.entries(schema.properties ?? {})) checkStrict(v, `${path}.${k}`);
  }
  if (schema.items) checkStrict(schema.items, `${path}[]`);
}

describe("scheman", () => {
  it("profilschemat följer toAiProfile: medicinnotering på hushållet, inte per medlem", () => {
    const s = STRUCTURED_TASKS.profil.schema;
    expect(Object.keys(s.properties!.hushall.properties!)).toContain("medicin_notering");
    expect(Object.keys(s.properties!.medlemmar.items!.properties!)).not.toContain("medicin");
  });

  it("profilschemat har alla fält som toAiProfile kan skicka (med samtycke och delade kunskaper)", () => {
    const state: AppState = {
      ...defaultState,
      consent: { sensitive: true, asked: true },
      household: { ...defaultState.household, prescriptionMedicine: true },
      inventory: { ...defaultState.inventory, medicine: 3 },
      profile: {
        ...defaultState.profile,
        medicineNote: "Insulin",
        members: [{ id: "a", name: "Anna", ageGroup: "vuxen", places: [{ kind: "hem", description: "Hemma" }], share: "ja", skills: ["el"], things: ["bil"], specialNeeds: "Rullstol" }],
      },
    };
    const unknown = (schema: JsonSchema, value: unknown, path: string): string[] => {
      if (Array.isArray(value)) return value.flatMap((v) => unknown(schema.items ?? {}, v, `${path}[]`));
      if (typeof value !== "object" || value === null) return [];
      const props = schema.properties ?? {};
      return Object.entries(value).flatMap(([k, v]) => (k in props ? unknown(props[k], v, `${path}.${k}`) : [`${path}.${k}`]));
    };
    expect(unknown(STRUCTURED_TASKS.profil.schema, toAiProfile(state), "$")).toEqual([]);
  });

  it("är strikta (alla fält required, additionalProperties false)", () => {
    for (const [name, t] of Object.entries(STRUCTURED_TASKS)) {
      expect(t.schema.type, name).toBe("object");
      checkStrict(t.schema, name);
    }
  });

  it("validerar giltigt och ogiltigt svar", () => {
    const schema = STRUCTURED_TASKS.analys.schema;
    const ok = {
      sammanfattning: "Kort",
      berakningar: [{ beskrivning: "Vatten", utrakning: "2 x 4 x 7 = 56 liter" }],
      brister: [{ id: "v1", rubrik: "Vatten", beskrivning: "x", prioritet: 1, kalla: "MCF", kalla_avsnitt: "Vatten", atgard: "Fyll" }],
    };
    expect(validate(schema, ok)).toEqual([]);
    expect(validate(schema, { ...ok, extra: 1 })).not.toEqual([]);
    expect(validate(schema, { sammanfattning: "x" })).not.toEqual([]);
    expect(validate(schema, { ...ok, brister: [{ ...ok.brister[0], kalla: "Wikipedia" }] })).not.toEqual([]);
  });
});

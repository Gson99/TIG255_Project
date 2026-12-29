import { describe, expect, it } from "vitest";
import { defaultState } from "./defaultState";
import { migrateState } from "./migrate";
import { clearAllStoredData, isAppStorageKey } from "./storage";

const v1 = {
  version: 1,
  household: { adults: 2, children: 1, housingType: "villa", pets: true, prescriptionMedicine: true, privateWell: false },
  dayLocationId: "d-jobbet",
  targetOverrides: { water: { value: 50, source: "user" } },
  inventory: { water: 12 },
  householdPlan: "Vår plan",
  completedQuestIds: ["q-vatten-inventera"],
  sharedCompetencyIds: ["c1"],
  sharedResources: [],
};

describe("migrateState", () => {
  it("flyttar upp sparad data från version 1 utan att tappa något", () => {
    const s = migrateState(v1);
    expect(s.version).toBe(2);
    expect(s.household).toMatchObject({ adults: 2, children: 1, housingType: "villa", pets: true });
    expect(s.dayLocationId).toBe("d-jobbet");
    expect(s.inventory).toEqual({ water: 12 });
    expect(s.completedQuestIds).toEqual(["q-vatten-inventera"]);
    expect(s.householdPlan).toBe("Vår plan");
    expect(s.sharedCompetencyIds).toEqual(["c1"]);
    expect(s.profile).toEqual(defaultState.profile);
    expect(s.consent).toEqual({ sensitive: false, asked: false });
    expect(s.customQuests).toEqual([]);
  });

  it("fyller i saknade fält i ofullständig data", () => {
    const s = migrateState({ version: 1, household: { adults: 3 } });
    expect(s.household).toEqual({ ...defaultState.household, adults: 3 });
    expect(s.householdPlan).toBe(defaultState.householdPlan);
  });

  it("ger standardläge för skräp, okänd version och null", () => {
    for (const raw of [null, "text", 7, [], {}, { version: 99 }, { version: 3, household: {} }]) {
      expect(migrateState(raw)).toBe(defaultState);
    }
  });

  it("behåller version 2 men städar trasiga profildelar", () => {
    const s = migrateState({
      ...v1,
      version: 2,
      consent: { sensitive: true, asked: true },
      profile: {
        members: [{ id: "a", name: "Anna", ageGroup: "vuxen", specialNeeds: "x", places: [{ kind: "jobb", description: "Kontor" }, { kind: "fel" }] }, 5, { name: "utan id" }],
        floor: 3,
        basement: "ja",
        answered: ["vuxna", 4],
        interviewDone: true,
      },
      customQuests: [{ id: "analys-water", title: "Vatten", source: "MCF", origin: "rules", category: "Vatten" }, { nope: true }],
    });
    expect(s.profile.members).toEqual([{ id: "a", name: "Anna", ageGroup: "vuxen", specialNeeds: "x", places: [{ kind: "jobb", description: "Kontor" }] }]);
    expect(s.profile.floor).toBe("");
    expect(s.profile.basement).toBeNull();
    expect(s.profile.answered).toEqual(["vuxna"]);
    expect(s.profile.interviewDone).toBe(true);
    expect(s.customQuests).toHaveLength(1);
    expect(s.customQuests[0]).toMatchObject({ id: "analys-water", origin: "rules", source: "MCF" });
  });

  it("tar bort känsliga profilfält som saknar samtycke", () => {
    const s = migrateState({
      ...v1,
      version: 2,
      consent: { sensitive: false, asked: true },
      profile: { members: [{ id: "a", name: "Anna", specialNeeds: "x", places: [] }], medicineNote: "Insulin" },
    });
    expect(s.profile.medicineNote).toBe("");
    expect(s.profile.members[0].specialNeeds).toBeUndefined();
  });
});

describe("känsliga uppgifter utan samtycke", () => {
  it("v1-data tar bort medicinuppgifter men låter användaren få frågan", () => {
    const s = migrateState({
      ...v1,
      household: { ...v1.household, prescriptionMedicine: true },
      inventory: { water: 20, medicine: 14 },
      targetOverrides: { medicine: { value: 30, source: "user" }, water: { value: 50, source: "user" } },
    });
    expect(s.household.prescriptionMedicine).toBe(false);
    expect(s.inventory).toEqual({ water: 20 });
    expect(s.targetOverrides.medicine).toBeUndefined();
    expect(s.targetOverrides.water).toBeDefined();
    expect(s.consent.asked).toBe(false);
  });
});

describe("radera all data", () => {
  function fakeStorage(entries: Record<string, string>) {
    const map = new Map(Object.entries(entries));
    return {
      map,
      get length() {
        return map.size;
      },
      key: (i: number) => [...map.keys()][i] ?? null,
      removeItem: (k: string) => void map.delete(k),
    };
  }

  it("tar bort nara-state-*, nara-ai-mode och andra nara-nycklar men inte främmande nycklar", () => {
    const st = fakeStorage({ "nara-state-v1": "{}", "nara-ai-mode": "server", "nara-framtid": "1", andra: "x" });
    const removed = clearAllStoredData(st);
    expect(removed.sort()).toEqual(["nara-ai-mode", "nara-framtid", "nara-state-v1"]);
    expect([...st.map.keys()]).toEqual(["andra"]);
  });

  it("känner igen appens nycklar", () => {
    expect(isAppStorageKey("nara-state-v2")).toBe(true);
    expect(isAppStorageKey("theme")).toBe(false);
  });
});

describe("migrateState: övningar", () => {
  const exercise = (value: unknown) => migrateState({ ...v1, version: 2, exercise: value }).exercise;

  it("gammal data får standardvärdena", () => {
    expect(migrateState(v1).exercise).toEqual(defaultState.exercise);
    expect(exercise(undefined)).toEqual(defaultState.exercise);
    expect(exercise("skräp")).toEqual(defaultState.exercise);
  });

  it("behåller giltiga värden", () => {
    const saved = { lastDone: "2028-02-29", snoozedUntil: "2028-03-07", everyMonths: 0, planned: { activity: "middag", at: "2028-03-10T18:00" } };
    expect(exercise(saved)).toEqual(saved);
  });

  it("tar bort trasiga värden", () => {
    expect(exercise({ lastDone: "2027-02-29", snoozedUntil: 7, everyMonths: 2, planned: { activity: "okänd", at: "2027-03-10T18:00" } })).toEqual(
      defaultState.exercise,
    );
    for (const at of ["2027-03-10", "2027-03-10T25:00", "2027-13-10T18:00", 3]) {
      expect(exercise({ planned: { activity: "middag", at } }).planned).toBeNull();
    }
  });
});

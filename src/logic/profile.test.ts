import { describe, expect, it } from "vitest";
import { defaultState } from "../state/defaultState";
import type { AppState } from "../types";
import { buildServerContext } from "./ai/context";
import { applyProfileChanges, giveConsent, parseAgeGroup, parseAmount, revokeConsent, toAiProfile } from "./profile";

const withSensitive: AppState = {
  ...defaultState,
  consent: { sensitive: true, asked: true },
  household: { ...defaultState.household, adults: 2, prescriptionMedicine: true },
  inventory: { water: 10, medicine: 12 },
  targetOverrides: { medicine: { value: 45, source: "user" } },
  profile: {
    ...defaultState.profile,
    medicineNote: "Insulin, förråd för två veckor",
    members: [{ id: "a", name: "Morfar", ageGroup: "äldre", specialNeeds: "Rörelsehinder", places: [{ kind: "hem", description: "Hemma" }] }],
  },
};

const flat = (v: unknown) => JSON.stringify(v);

describe("samtycke och AI-kontext", () => {
  it("skickar hälsa, särskilda behov och medicin med samtycke", () => {
    const text = flat(toAiProfile(withSensitive));
    expect(text).toContain("Rörelsehinder");
    expect(text).toContain("Insulin");
    expect(text).toContain("receptbelagd_medicin");
  });

  it("tar bort alla känsliga fält utan samtycke", () => {
    const noConsent: AppState = { ...withSensitive, consent: { sensitive: false, asked: true } };
    const profile = toAiProfile(noConsent);
    const text = flat(profile);
    expect(text).not.toContain("Rörelsehinder");
    expect(text).not.toContain("Insulin");
    expect(text).not.toContain("receptbelagd_medicin");
    expect(text).not.toContain("medicin");
    expect(profile.samtycke_kanslig_information).toBe(false);
    expect((profile.medlemmar as { namn: string }[])[0].namn).toBe("Morfar");
  });

  it("hela server-kontexten är fri från känsliga fält utan samtycke, för alla skills", () => {
    const noConsent: AppState = { ...withSensitive, consent: { sensitive: false, asked: false } };
    for (const skill of [null, "intervju-profil", "hemberedskapsanalys"]) {
      const text = flat(buildServerContext(noConsent, skill));
      expect(text).not.toMatch(/Rörelsehinder|Insulin|receptbelagd_medicin|medicin_notering|sarskilda_behov/);
    }
  });

  it("skickar bara det som behövs: intervju utan plan, karta och uppdrag", () => {
    const c = buildServerContext(withSensitive, "intervju-profil");
    expect(c.plan).toBeNull();
    expect(c.map).toBeNull();
    expect(c.quests).toBeNull();
    const analys = buildServerContext(withSensitive, "hemberedskapsanalys");
    expect(analys.map).toBeNull();
    expect(analys.quests).not.toBeNull();
    const chatt = buildServerContext(withSensitive, null) as { map: { skyddsrum_status?: string } };
    expect(chatt.map.skyddsrum_status).toContain("Inga skyddsrum hämtade");
  });

  it("återkallat samtycke raderar de känsliga fälten", () => {
    const s = revokeConsent(withSensitive);
    expect(s.consent.sensitive).toBe(false);
    expect(s.household.prescriptionMedicine).toBe(false);
    expect(s.profile.medicineNote).toBe("");
    expect(s.profile.members[0].specialNeeds).toBeUndefined();
    expect(s.inventory.medicine).toBeUndefined();
    expect(s.targetOverrides.medicine).toBeUndefined();
    expect(s.inventory.water).toBe(10);
    expect(s.profile.members[0].name).toBe("Morfar");
  });

  it("giveConsent sätter samtycke", () => {
    expect(giveConsent(defaultState).consent).toEqual({ sensitive: true, asked: true });
  });
});

describe("applyProfileChanges (uppdatera_profil)", () => {
  it("slår ihop hushåll, medlemmar och bostad utan att ta bort annat", () => {
    const start: AppState = {
      ...defaultState,
      profile: { ...defaultState.profile, members: [{ id: "a", name: "Anna", ageGroup: "vuxen", places: [] }], floor: "2" },
    };
    const r = applyProfileChanges(start, {
      hushall: { antal_vuxna: 2, antal_barn: 1 },
      medlemmar: [
        { namn: "anna", alder: "", vanliga_platser: [{ typ: "jobb", beskrivning: "Kontoret" }] },
        { namn: "Erik", alder: "8", vanliga_platser: [{ typ: "skola", beskrivning: "Skolan" }] },
      ],
      bostad: { typ: "Radhus", vaning: "", kallare: "ja", egen_brunn: "ja" },
      resurser: { vatten: "20 liter", mat: "3 dagar", utrustning: "Radio" },
      husdjur: ["hund"],
    });
    expect(r.state.household).toMatchObject({ adults: 2, children: 1, housingType: "radhus", privateWell: true, pets: true });
    expect(r.state.profile.floor).toBe("2");
    expect(r.state.profile.basement).toBe(true);
    expect(r.state.profile.resources).toBe("Radio");
    expect(r.state.inventory).toMatchObject({ water: 20, food: 3 });
    const anna = r.state.profile.members.find((m) => m.id === "a");
    expect(anna).toMatchObject({ name: "Anna", ageGroup: "vuxen", places: [{ kind: "jobb", description: "Kontoret" }] });
    expect(r.state.profile.members).toHaveLength(2);
    expect(r.state.profile.members[1]).toMatchObject({ name: "Erik", ageGroup: "barn" });
    expect(r.applied.length).toBeGreaterThan(3);
    expect(r.ignored).toEqual([]);
  });

  it("sparar inte känsliga fält utan samtycke och säger det", () => {
    const r = applyProfileChanges(defaultState, {
      hushall: { receptbelagd_medicin: "ja", medicin_notering: "Insulin" },
      medlemmar: [{ namn: "Morfar", sarskilda_behov: "Rörelsehinder", medicin: "Insulin" }],
    });
    expect(r.state.household.prescriptionMedicine).toBe(false);
    expect(r.state.profile.medicineNote).toBe("");
    expect(r.state.profile.members[0].specialNeeds).toBeUndefined();
    expect(r.state.profile.members[0].name).toBe("Morfar");
    expect(r.ignored[0]).toContain("samtycke");
  });

  it("sparar känsliga fält med samtycke", () => {
    const r = applyProfileChanges(giveConsent(defaultState), {
      hushall: { receptbelagd_medicin: "ja", medicin_notering: "Förråd för en vecka" },
      medlemmar: [{ namn: "Morfar", sarskilda_behov: "Hörselnedsättning" }],
    });
    expect(r.state.household.prescriptionMedicine).toBe(true);
    expect(r.state.profile.medicineNote).toBe("Förråd för en vecka");
    expect(r.state.profile.members[0].specialNeeds).toBe("Hörselnedsättning");
  });

  it("ignorerar okända fält och felaktig indata utan att krascha", () => {
    expect(applyProfileChanges(defaultState, { konstigt: 1, hushall: { antal_vuxna: "många" } }).applied).toEqual([]);
    expect(applyProfileChanges(defaultState, "text").state).toBe(defaultState);
    expect(applyProfileChanges(defaultState, null).state).toBe(defaultState);
  });

  it("egen brunn ignoreras för lägenhet", () => {
    const r = applyProfileChanges(defaultState, { bostad: { typ: "lägenhet", egen_brunn: "ja" } });
    expect(r.state.household.privateWell).toBe(false);
  });
});

describe("parsers", () => {
  it("parseAmount", () => {
    expect(parseAmount("20 liter")).toBe(20);
    expect(parseAmount("1 000 kr")).toBe(1000);
    expect(parseAmount("2,5 dagar")).toBe(2.5);
    expect(parseAmount("inget")).toBeNull();
  });
  it("parseAgeGroup", () => {
    expect(parseAgeGroup("8")).toBe("barn");
    expect(parseAgeGroup(40)).toBe("vuxen");
    expect(parseAgeGroup("80")).toBe("äldre");
    expect(parseAgeGroup("Barn")).toBe("barn");
    expect(parseAgeGroup("")).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";
import { defaultState } from "../state/defaultState";
import { migrateState } from "../state/migrate";
import type { AgeGroup, AppState, GroupMember } from "../types";
import { buildServerContext } from "./ai/context";
import { getActiveTarget } from "./targets";
import { applyProfileChanges, giveConsent, parseAgeGroup, parseAmount, revokeConsent, currentBase, householdBase, toAiProfile, updateMembers } from "./profile";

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

function person(id: string, ageGroup?: AgeGroup, elsewhere = false): GroupMember {
  return { id, name: id, places: [], ...(ageGroup ? { ageGroup } : {}), ...(elsewhere ? { livesElsewhere: true as const } : {}) };
}

function home(adults: number, children: number, members: GroupMember[] = []): AppState {
  return { ...defaultState, household: { ...defaultState.household, adults, children }, profile: { ...defaultState.profile, members } };
}

function size(s: AppState): [number, number] {
  return [s.household.adults, s.household.children];
}

describe("updateMembers (hushållet följer medlemmarna)", () => {
  it("lägger till ett barn", () => {
    const s = updateMembers(home(1, 0), [person("lisa", "barn")]);
    expect(size(s)).toEqual([1, 1]);
    expect(s.profile.members).toHaveLength(1);
  });

  it("räknar inte om barn som redan räknats när de namnges", () => {
    const first = updateMembers(home(2, 2), [person("lisa", "barn")]);
    expect(size(first)).toEqual([2, 2]);
    expect(size(updateMembers(first, [person("lisa", "barn"), person("erik", "barn")]))).toEqual([2, 2]);
  });

  it("räknar upp när fler listas än antalet", () => {
    const s = updateMembers(home(1, 1, [person("a", "barn")]), [person("a", "barn"), person("b", "barn")]);
    expect(size(s)).toEqual([1, 2]);
  });

  it("minskar när någon tas bort", () => {
    expect(size(updateMembers(home(1, 1, [person("lisa", "barn")]), []))).toEqual([1, 0]);
  });

  it("en borttagen namngiven minskar antalet, de onamngivna är kvar", () => {
    expect(size(updateMembers(home(2, 2, [person("lisa", "barn")]), []))).toEqual([2, 1]);
  });

  it("räknar vuxen och äldre som vuxna", () => {
    const s = updateMembers(home(1, 0, [person("a", "vuxen")]), [person("a", "vuxen"), person("m", "äldre")]);
    expect(size(s)).toEqual([2, 0]);
  });

  it("flyttar en person från barn till vuxen och tillbaka", () => {
    const start = home(1, 1, [person("lisa", "barn")]);
    const grown = updateMembers(start, [person("lisa", "vuxen")]);
    expect(size(grown)).toEqual([2, 0]);
    expect(size(updateMembers(grown, [person("lisa", "barn")]))).toEqual([1, 1]);
  });

  it("morfar som bor någon annanstans räknas inte", () => {
    const added = updateMembers(home(2, 0), [person("morfar", undefined, true)]);
    expect(size(updateMembers(added, [person("morfar", "äldre", true)]))).toEqual([2, 0]);
  });

  it("räknar bort den som flyttas ut och in igen när den bor hemma", () => {
    const both = [person("a", "vuxen"), person("morfar", "äldre")];
    const out = updateMembers(home(2, 0, both), [both[0], person("morfar", "äldre", true)]);
    expect(size(out)).toEqual([1, 0]);
    expect(size(updateMembers(out, both))).toEqual([2, 0]);
  });

  it("räknar inte personer utan åldersgrupp", () => {
    expect(size(updateMembers(home(1, 0), [person("x"), person("y")]))).toEqual([1, 0]);
  });

  it("håller vuxna inom 1-10 och barn inom 0-10", () => {
    expect(size(updateMembers(home(1, 0, [person("a", "vuxen")]), []))).toEqual([1, 0]);
    const kids = Array.from({ length: 11 }, (_, i) => person(`k${i}`, "barn"));
    expect(size(updateMembers(home(10, 0), kids))).toEqual([10, 10]);
    const adults = Array.from({ length: 11 }, (_, i) => person(`v${i}`, "vuxen"));
    expect(size(updateMembers(home(1, 0), adults))).toEqual([10, 0]);
  });

  it("vattenmålet följer med", () => {
    const start = home(1, 0);
    const before = getActiveTarget(start, "water")!.value;
    const after = getActiveTarget(updateMembers(start, [person("lisa", "barn")]), "water")!.value;
    expect(after).toBe(before * 2);
  });

  it("livesElsewhere sparas vid migrering och rensas om värdet är ogiltigt", () => {
    const members = [person("morfar", "äldre", true), { ...person("b"), livesElsewhere: "ja" }];
    const loaded = migrateState({ version: 2, profile: { members } });
    expect(loaded.profile.members[0].livesElsewhere).toBe(true);
    expect(loaded.profile.members[1]).not.toHaveProperty("livesElsewhere");
  });

  it("AI-uppdatering behåller livesElsewhere", () => {
    const start = home(1, 0, [person("morfar", "äldre", true)]);
    const r = applyProfileChanges(start, { medlemmar: [{ namn: "morfar", kan: "körkort" }] });
    expect(r.state.profile.members[0]).toMatchObject({ livesElsewhere: true, skills: ["korkort"] });
  });
});

/** Several changes in the same editor session. */
function session(start: AppState, ...lists: GroupMember[][]): AppState {
  const base = householdBase(start);
  return lists.reduce((s, members) => updateMembers(s, members, base), start);
}

describe("räkning från läget när redigeraren öppnades", () => {
  const me = (age: AgeGroup) => person("jag", age);
  const kim = (age: AgeGroup, elsewhere = false) => person("kim", age, elsewhere);

  it("jag själv: vuxen, barn, vuxen", () => {
    expect(size(session(home(1, 0, [me("vuxen")]), [me("barn")], [me("vuxen")]))).toEqual([1, 0]);
  });

  it("ny person på en onamngiven plats: byter ålder, tas bort eller bor annanstans", () => {
    const start = home(2, 1);
    expect(size(session(start, [kim("barn")], [kim("vuxen")]))).toEqual([2, 1]);
    expect(size(session(start, [kim("barn")], []))).toEqual([2, 1]);
    expect(size(session(start, [kim("barn")], [kim("barn", true)]))).toEqual([2, 1]);
  });

  it("vuxen blir barn och sedan vuxen igen, båda namngivna", () => {
    const named = [me("vuxen"), kim("barn")];
    expect(size(session(home(1, 1, named), [me("barn"), kim("barn")], named))).toEqual([1, 1]);
  });

  it("Lisa blir vuxen och Kalle fyller den onamngivna barnplatsen", () => {
    const start = home(2, 2, [person("lisa", "barn")]);
    expect(size(session(start, [person("lisa", "vuxen")], [person("lisa", "vuxen"), person("kalle", "barn")]))).toEqual([3, 1]);
  });

  it("den som aldrig räknats ökar inte totalen genom att byta ålder eller tas bort", () => {
    const start = home(1, 0, [me("vuxen"), person("morfar", "äldre")]);
    expect(size(session(start, [me("vuxen"), person("morfar", "barn")]))).toEqual([1, 0]);
    expect(size(session(start, [me("vuxen")]))).toEqual([1, 0]);
  });

  it("basen behålls tills antalet ändras från annat håll", () => {
    const start = home(2, 0);
    const base = householdBase(start);
    const added = updateMembers(start, [kim("barn")], base);
    expect(currentBase(base, added)).toBe(base);
    const edited = { ...added, household: { ...added.household, children: 3 } };
    const next = currentBase(base, edited);
    expect(next).toEqual(householdBase(edited));
    expect(currentBase(next, edited)).toBe(next);
    expect(size(updateMembers(edited, [], next))).toEqual([2, 2]);
  });

  it("AI-profilen säger vem som bor i hushållet", () => {
    const profile = toAiProfile(home(2, 0, [me("vuxen"), person("morfar", "äldre", true)]));
    expect(profile.medlemmar).toMatchObject([{ bor_i_hushallet: true }, { bor_i_hushallet: false }]);
    expect(profile.hushall).toMatchObject({ antal_personer: 2 });
  });
});

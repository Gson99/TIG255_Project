# AI-logg – Nära V5

Datum: 2026-12-14

Den här loggen beskriver hur AI har använts i arbetet med Nära V5: vad som ändrades, vilka delar Claude Code skrev och vilka beslut som gruppen behöver bekräfta.

## Inledning

- Specifikationen för V5 (`docs/V5-specifikation.md`) kommer från gruppen. Den beskriver mål, ordning och avgränsningar.
- Koden i V5 skrevs av Claude Code. Arbetet leddes av en teamledare-agent, med agenterna **developer** (kod), **tester** (oberoende tester), **reviewer** (granskning) och **docs-writer** (dokumentation). Agentdefinitionerna finns i `.claude/agents/`.
- Gruppen har granskat och bekräftat besluten nedan: [Fylls i av gruppen: datum och vilka beslut gruppen godkänt. Inget av besluten är ännu bekräftat av gruppen.].

## Beslut fattade av Claude Code – gruppen bör bekräfta

1. **AI-lägen.** Före V5 fanns två lägen: simulerad (`src/logic/simulatedGuide.ts`) och Ollama (`src/logic/ollama.ts`). Ingen koppling till `window.claude` fanns. V5 har en adapter med gemensamt gränssnitt (`src/logic/ai/types.ts`) och fyra lägen:
   - **simulerad** (standard, alltid tillgänglig),
   - **ollama** (lokal LLM, behållen),
   - **claude** (via backend, nytt),
   - **artifact** (`window.claude.complete`, bara om det finns vid körning, otestat).

   Den befintliga lägesbadgen visar det aktiva läget.

2. **Backend.** Node och Express i `server/`, skrivna i TypeScript och körda med `tsx`. Vite proxar `/api` till backenden. Skripten `npm run server` och `npm run dev:all` startar den. `ANTHROPIC_API_KEY` finns bara i backenden. Modellen styrs med `CLAUDE_MODEL` (standard `claude-opus-5-5`). Utan nyckel svarar backenden tydligt med `no_key`, och frontenden faller tillbaka till simulerat läge med en notis.

3. **Kunskapsbasen.** Bara delen "Från källan" indexeras för sökning. Delarna "Det här hittade jag INTE hos MCF" och "För vårt projekt" är inte fakta och indexeras inte. Ready Together-filen märks som sammanfattning (`kind: "sammanfattning"`), och källhänvisningen säger att den är brittisk.

4. **Systemprompt och skills.** Systemprompten i avsnitt 3 i specifikationen finns ordagrant i `ai/systemprompt.md`. Det finns sju skills, en per fil: `ai/skills/<namn>/SKILL.md`.

5. **Skyddsrumsdata.** MCF:s OGC API hämtas via backenden med 24 timmars cache (`server/shelters.ts`). Om backenden inte svarar hämtar frontenden direkt från MCF som reserv (`src/logic/shelterClient.ts`). Om MCF inte svarar visas tydligt markerad exempeldata, och det skrivs i appen. Granåsen-kartan finns kvar som demoläge.

6. **Tester och riktiga anrop.** Inga anrop mot det riktiga Claude-API:t görs i tester. Backenden testas med en mockad klient. Ett fåtal anrop gjordes mot MCF:s skyddsrums-API för att verifiera parsningen. Rutan 11.95,57.69,11.98,57.71 gav 185 skyddsrum, vilket stämmer med specifikationen.

7. **Testning.** Vitest är en devDependency. Testerna gäller ren logik och backend (`*.test.ts` i `src/` och `server/`).

8. **Integritet.** Enligt avsnitt 9 i specifikationen: samtycke före känsliga uppgifter (hälsa, medicin) och en knapp för att radera all data ("Radera all data", `src/pages/PreparednessPage.tsx`). Sparad data utan samtycke rensas vid migrering (`src/state/migrate.ts`).

9. **Bilder i bostadsanalysen.** Bilder sparas aldrig i LocalStorage. De skickas till Claude bara i Claude-läget och bara efter samtycke, som nollställs när bilderna ändras (steg 11).

## Mindre beslut under arbetet

- **Node fanns inte på maskinen.** En portabel Node 26.15.0 användes i en tillfällig mapp. Kontrollsumman verifierades mot nodejs.org. Inget installerades systemomfattande.
- **Serverbindning.** Servern binder till `127.0.0.1` i stället för alla nätverkskort. Adressen kan ändras med `HOST` i miljön.
- **Verktyg med JSON-sträng.** `uppdatera_profil` och `uppdatera_plan` tar ändringarna som en JSON-sträng i fältet `andringar`. Det beror på att strict-verktygen kräver enkla schemat.
- **Brittiska namn.** Brittiska organisations- och platsnamn i Ready Together-texten skrivs om till svenska (`server/rag/svenskifiera.ts`). Idén behålls, inte namnet.
- **Ready Together-avsnitt.** Avsnitten fick svenska namn.
- **Mål- och planförslag via Ollama** visas bara när läget Ollama är valt.
- **Koordinater.** Koordinater skickas aldrig till AI:n. AI:n får bara avstånd. Mötesplatser skickas som namn utan koordinater.
- **MCF-poster med statustype "Tillfällig begränsning"** visas utan tolkning. Appen förklarar inte vad statusen betyder.
- **Datamigrering.** Sparad data från version 1 migreras till state-version 2 (`src/state/`).
- **Steg 9, uppgiftsfördelning i vem-kan-vad,** är Näras eget förslag (AI-förslag), inte ett råd från MCF.
- **Startfliken (demokartan) har inga tipsrutor.** Tipsen finns på Min beredskap och på kartan för riktiga skyddsrum.
- **Gif blir stillbild.** Vid nedskalning i bostadsanalysen görs gif-bilder om till jpeg, så animeringen försvinner.

## Logg per steg i specifikationens avsnitt 12

### Steg 1 – AI-adapter med lägen och backend med Claude

- **Vad som ändrades:** En gemensam adapter för alla AI-lägen, en backend som anropar Claude via SDK:n, och en fallback till simulerat läge med notis vid fel. Ett vägrat svar från Claude visas som backendens meddelande, inte som påhittat svar.
- **Huvudfiler:** `src/logic/ai/` (`types.ts`, `modes.ts`, `index.ts`, `simulated.ts`, `ollamaAdapter.ts`, `claudeAdapter.ts`, `artifactAdapter.ts`, `fallback.ts`, `sse.ts`, `labels.ts`, `context.ts`). `server/` (`index.ts`, `claude.ts`, `config.ts`, `tools.ts`, `schemas.ts`, `validate.ts`, `prompt.ts`).
- **Simulerat:** Simulerad AI är standard och förskrivna svar.
- **Agenter:** developer skrev koden. Tester och reviewer enligt nedan.

### Steg 2 – Systemprompt och RAG med källetiketter

- **Vad som ändrades:** Systemprompten, bitar ur kunskapsbasen med källa och lästdatum, BM25-sökning och verktyget `sok_kunskap`. Etiketterna [MCF], [Ready Together], [Din grupp] och [AI-förslag] visas i svaren.
- **Huvudfiler:** `ai/systemprompt.md`, `server/prompt.ts`, `server/rag/` (`chunks.ts`, `search.ts`, `svenskifiera.ts`, `index.ts`), `kunskapsbas/`, `src/logic/ai/labels.ts`.
- **Simulerat:** Inget. Fakta kommer från kunskapsbasen.
- **Agenter:** developer skrev koden. Tester hittade två fel i sökrankningen och ett fel i avgränsningen av systemprompt-testet. Alla tre åtgärdades.

### Steg 3 – Skill intervju-profil och dynamisk profil

- **Vad som ändrades:** En samtalsbaserad intervju i appen som bygger en profil. Profilen kan ändras senare, och förslag godkänns av användaren. Frågor om särskilda behov och medicin ställs bara med samtycke.
- **Huvudfiler:** `ai/skills/intervju-profil/SKILL.md`, `src/logic/interview.ts`, `src/logic/profile.ts`, `src/components/AiInterview.tsx`, `InterviewPanel.tsx`, `ProfileEditor.tsx`, `ProfileSection.tsx`, `ProposalCard.tsx`.
- **Simulerat:** Intervjun körs som regler när inget AI-läge är valt.
- **Agenter:** developer skrev koden. Tester och reviewer enligt nedan.

### Steg 4 – Skill hemberedskapsanalys och quests

- **Vad som ändrades:** Jämförelse av profil och resurser med MCF:s checklistor. Mängderna räknas om efter hushållet, och brister listas efter vikt. Varje brist kan bli en quest.
- **Huvudfiler:** `ai/skills/hemberedskapsanalys/SKILL.md`, `src/logic/analysis.ts`, `src/logic/analysisRunner.ts`, `src/logic/customQuests.ts`, `src/logic/targets.ts`, `src/components/AnalysisSection.tsx`, `GapCard.tsx`, `TopGaps.tsx`.
- **Simulerat:** Analysen körs som regler (`analysis.ts`) när AI inte är valt.
- **Agenter:** developer skrev koden. Tester och reviewer enligt nedan.

### Steg 5 – Skill gruppplan, "Jag är okej" och utskrivbar plan

- **Vad som ändrades:** Gemensam plan med skydd, "jag är okej"-status, kontakter, mötesplatser och ansvar. Utskriftssidan visar planen och telefonnummer.
- **Huvudfiler:** `ai/skills/gruppplan/SKILL.md`, `src/logic/plan.ts`, `src/logic/okay.ts`, `src/logic/printData.ts`, `src/components/PlanEditor.tsx`, `PlanGaps.tsx`, `PlanPlaceField.tsx`, `OkayCard.tsx`, `src/pages/PrintPage.tsx`.
- **Simulerat:** "Jag är okej"-delningen är simulerad i demoläget. Planförslag körs som regler.
- **Agenter:** developer skrev koden. Tester och reviewer enligt nedan.

### Steg 6 – Skill krisövning

- **Vad som ändrades:** Interaktiva scenarier utifrån gruppens profil och plan. Användarens svar analyseras, med risker, saknade resurser, kommunikationsproblem och förbättringar.
- **Huvudfiler:** `ai/skills/krisovning/SKILL.md`, `src/logic/exercise.ts`, `src/logic/exerciseRunner.ts`, `src/components/ExerciseSection.tsx`.
- **Simulerat:** Övningen och planbedömningen körs som regler när Claude inte svarar. Då visas en notis.
- **Agenter:** developer skrev koden. Tester och reviewer enligt nedan.

### Steg 7 – Koppling mellan AI, karta och quests

- **Vad som ändrades:** AI:n kan föreslå ändringar i profil och plan och nya quests. Förslagen godkänns av användaren innan något sparas. Kontexten till AI:n byggs från kartan, profilen och planen.
- **Huvudfiler:** `server/tools.ts` (verktyget `skapa_quest`), `src/logic/proposals.ts`, `src/logic/aiContext.ts`, `src/logic/mapFeatures.ts`, `src/logic/nextStep.ts`, `src/components/NextStepCard.tsx`, `src/logic/ai/context.ts`.
- **Simulerat:** Förslagen i simulerat läge görs av regler.
- **Agenter:** developer skrev koden. Tester och reviewer enligt nedan.

### Steg 8 – Skill skydd-och-platser med skyddsrumsdata och avstånd

- **Vad som ändrades:** Närmaste skyddsrum för varje gruppmedlem och vanlig plats, med avstånd fågelvägen och antal platser. Kartlagret "Riktiga skyddsrum (MCF)" visar datan. Exempeldata visas tydligt om MCF inte svarar. Chatten väntar högst 3 sekunder på skyddsrumsdata innan svaret skickas utan den.
- **Huvudfiler:** `ai/skills/skydd-och-platser/SKILL.md`, `server/shelters.ts`, `src/logic/mcfShelters.ts`, `src/logic/shelterGeo.ts`, `src/logic/shelterClient.ts`, `src/logic/groupShelters.ts`, `src/components/RealShelterMap.tsx`, `PlaceMapPicker.tsx`, `MemberPlacesEditor.tsx`.
- **Simulerat:** Exempeldata när MCF inte svarar. Frågor om skyddsrum i simulerat läge använder samma data.
- **Agenter:** developer skrev koden. Tester och reviewer enligt nedan.

### Steg 9 – Skill vem-kan-vad

- **Vad som ändrades:** Kunskaps- och resursinventering per gruppmedlem. Uppgifter kan fördelas, och det är frivilligt att dela.
- **Huvudfiler:** `ai/skills/vem-kan-vad/SKILL.md`, `src/logic/vemKanVad.ts`, `src/logic/vemKanVadRunner.ts`, `src/components/VemKanVadSection.tsx`, `MemberSkillsEditor.tsx`.
- **Simulerat:** Uppgiftsfördelningen körs som regler och är Näras eget förslag (AI-förslag).
- **Agenter:** developer skrev koden. Tester och reviewer enligt nedan.

### Steg 10 – Proaktiva tips

- **Vad som ändrades:** Proaktiva tips enligt specifikationens avsnitt 6. `proactiveTips` i `src/logic/proactiveTips.ts` tar fram tipsen och återanvänder `topGaps`, `suggestNextStep`, `planGaps` och `placesWithoutShelter`/`missingText`. `tipsFor` visar högst `MAX_VISIBLE_TIPS` (= 3) per plats. `dismissTip` och `restoreTips` hanterar avfärdade tips. Varje tips har en "Varför?"-förklaring med källa, åtgärder och knappen "Inte nu" (`src/components/TipsBox.tsx`). Tips visas överst på Min beredskap och i kartlagret "Riktiga skyddsrum (MCF)", men bara med riktig MCF-data. Avfärdade tips sparas i state (`dismissedTips`) och raderas med "Radera all data".
- **Huvudfiler:** `src/logic/proactiveTips.ts`, `src/components/TipsBox.tsx`, `src/logic/proactiveTips.test.ts`.
- **Simulerat:** Tipsen är regler.
- **Agenter:** developer skrev koden. Tester och reviewer enligt nedan.

### Steg 11 – Skill bostadsanalys med bilder (klar)

- **Vad som ändrades:** En bostadsanalys i Min beredskap, sektion "Bostadsanalys". Användaren anger bostadstyp, våningsplan, fönster och källare, och kan ladda upp upp till tre bilder eller en planritning. Vägledningen gäller möjliga risker, möjliga rum som kan ge bättre skydd och förebyggande åtgärder. Texterna säger "kan ge bättre skydd", aldrig "säkert". Ett AI-svar som påstår att något är säkert förkastas, och den regelbaserade vägledningen visas i stället. Åtgärderna kan göras till uppgifter (quests).
- **Bildregler:** jpeg, png, webp eller gif, högst 5 MB per fil före nedskalning. Nedskalningen sker i webbläsaren (canvas) så att längsta sidan blir högst 1568 px, och bilden görs om till jpeg. Efter nedskalning får bilden vara högst 2 MB. Bilderna sparas inte i LocalStorage. De finns bara i minnet medan sidan är öppen.
- **Samtycke:** I Claude-läget krävs en samtyckesruta innan bilderna skickas. Rutan nollställs när en bild läggs till eller tas bort.
- **Så skickas bilderna:** Till `/api/structured` med uppgiften `bostad`. På servern placeras bildblocken före texten i användarmeddelandet (`buildUserContent`). Bara uppgiften `bostad` tar emot bilder. Bilddata loggas inte.
- **Huvudfiler:** `server/claude.ts` (`splitImages`, `buildUserContent`), `server/schemas.ts` (`bostadSchema`), `src/logic/homeImages.ts` (regler, delade av webbläsaren och servern), `src/logic/imageResize.ts` (nedskalning), `src/logic/homeGuidance.ts` (regelbaserad vägledning och parser som förkastar "säkert"-påståenden), `src/logic/homeRunner.ts` (Claude med fallback till regler), `src/components/HomeAnalysisSection.tsx`, `ai/skills/bostadsanalys/SKILL.md`. Tester: `src/logic/homeImages.test.ts`, `src/logic/homeGuidance.test.ts`.
- **Simulerat:** I Simulerad AI, Ollama och artifact skickas inga bilder. Vägledningen görs med regler utifrån formuläret, och appen visar en notis om att bilderna inte tolkas.
- **Ej verifierat:** Bildanalysen är inte provad mot riktiga Claude, eftersom det inte fanns någon API-nyckel. Canvas-nedskalningen är inte provad i en webbläsare.
- **Agenter:** Den första developer-agenten avbröts av en API-gräns innan den lämnade någon rapport. Den andra granskade arbetet, nollställer nu samtycket även när en bild läggs till (inte bara när en tas bort), och skrev testerna.

### Steg 12 – Hjälp i närområdet (klar)

- **Vad som ändrades:** Den befintliga V4-funktionen "Vem kan vad bland grannar" i Gemenskap behölls. Ny sektion "Hjälp i närområdet" med hänvisning till MCF:s grannsamarbete (frågorna "Vad kan var och en?" och "Hur kan vi hjälpas åt?"), text om att delning är frivillig, att grannarna är demodata, att inga exakta adresser visas (man väljer en gemensam plats, till exempel gården) och knappen "Dra tillbaka allt jag delar". Knappen syns när användaren delar något och tar bort alla delade resurser och kompetenser.
- **Adressskydd i resursformuläret:** En varning visas, och knappen för att lägga till spärras, om texten ser ut som en gatuadress eller ett telefonnummer. Kontrollen (`looksLikeAddress` i `src/logic/community.ts`) är en grov heuristik. Den kan missa adresser och ge falska larm.
- **Huvudfiler:** `src/pages/CommunityPage.tsx`, `src/logic/community.ts` (`countShared`, `withdrawAllShared`, `looksLikeAddress`), `src/logic/community.test.ts`.
- **Simulerat:** Grannarna är demodata. Inget som användaren delar skickas till någon.
- **Agenter:** developer skrev koden och testerna (samma agent som slutförde steg 11), reviewer granskade i slutgranskningen och fyndet om adress-/telefonheuristiken åtgärdades av developer i fixrundan.

### Tester, tester och granskning (gäller steg 1–10)

- **Tester** skrev oberoende verify-tester: `server/verify.verify.test.ts` och `src/logic/verify.verify.test.ts`. De hittade tre fel, som åtgärdades: systemprompt-testets avgränsning och två sökrankningar.
- **Slutgranskning:** En andra granskning (slutgranskning) gjordes av steg 1–12. Se avsnittet Slutgranskning.
- **Reviewer** granskade steg 1–8 och hittade tre saker som bör åtgärdas:
  1. Text från en vägrande modell visades vid fallback. Åtgärdat: ett vägrat svar visas som backendens meddelande, och fallback sker bara vid andra fel.
  2. Servern band till alla nätverkskort. Åtgärdat: bindning till `127.0.0.1` med `HOST` i miljön.
  3. Koordinater skickades till AI:n. Åtgärdat: AI:n får bara avstånd.
  Dessutom fanns mindre fynd, som åtgärdades i en fixrunda.

### Granskningsfixar (gjorda i kod)

Efter reviewern gjordes följande ändringar. Alla är gjorda i koden, inte bara planerade:

1. **Bindning.** `getHost()` i `server/config.ts` läser `HOST` och är `127.0.0.1` som standard. `server/index.ts` anropar `app.listen(port, host)`. `vite.config.ts` proxar till `http://${HOST ?? "127.0.0.1"}:${PORT}`.
2. **Modell-fallback.** Händelsen `reset` skickas till klienten vid modell-fallback (`server/claude.ts`: `afterLastFallback`, `textOf`). Klienten (`src/logic/ai/claudeAdapter.ts`) nollställer då det som redan visats. Det som gäller efter sista fallback-blocket är det enda som räknas.
3. **Verktygsanrop före fallback.** Ett `tool_use`-block som ligger före sista fallback-blocket utelämnas i historiken (`historyContent`). Det följer SDK-typen `BetaFallbackBlockParam`. Det är **inte verifierat mot det riktiga API:t**.
4. **Avbrott.** När webbläsaren kopplar ifrån avbryts Claude-anropet och verktygsloopen (`server/index.ts`, `server/claude.ts`).
5. **Mötesplatser utan koordinater.** Mötesplatser skickas till AI:n som namn utan koordinater (`src/logic/ai/context.ts`).
6. **Migrering.** Medicinuppgifter nollas vid migrering om samtycke saknas (`src/state/migrate.ts`).
7. **Intervju.** Intervju-skillen frågar om särskilda behov och medicin bara när samtycke finns (`ai/skills/intervju-profil/SKILL.md`).
8. **Skyddsrumsväntan.** Chatten väntar högst 3 sekunder på skyddsrumsdata (`CHAT_SHELTER_WAIT_MS` i `src/logic/shelterClient.ts`).
9. **Simulerade guiden.** Nyckelord matchas vid ordbörjan, så "nästa" inte matchar inuti "förnästa" (`src/logic/simulatedGuide.ts`).
10. **Profil till AI.** Profilen som skickas till AI:n byggs med `toAiProfile` (`src/logic/profile.ts`). Schemat för uppgiften `profil` (`server/schemas.ts`) har nu fälten `samtycke_kanslig_information`, `hushall.antal_vuxna`, `hushall.antal_barn`, `hushall.receptbelagd_medicin`, `medlemmar[].kan`, `medlemmar[].har` och `resurser.medicin`, så det följer `toAiProfile`. Ett test i `server/schemas.test.ts` kontrollerar detta.
11. **Demokartan.** Demokartan visar bara platser från demodatan (`src/logic/mapFeatures.ts`).

## Testning

- `npm run typecheck` (`tsc --noEmit && tsc --noEmit -p server`): utan fel.
- `npm run build`: lyckades ("✓ built in 636ms"). Varning: huvudbundlen är 868,63 kB (gzip 261,51 kB).
- `npm test` (vitest): 28 testfiler (`*.test.ts` i `src/` och `server/`), 403 tester, alla gröna.

### Sista körning (2026-12-14)

Körningen gjordes med portabel Node 26.15.0. Testerna anropar inte det riktiga Claude-API:t.

```
> nara@0.1.0 typecheck
> tsc --noEmit && tsc --noEmit -p server

dist/index.html                           0.47 kB │ gzip:   0.30 kB
dist/assets/index-Ca1G0lJC.css           42.47 kB │ gzip:  12.43 kB
dist/assets/PlaceMapPicker-CqoPU391.js    0.61 kB │ gzip:   0.42 kB
dist/assets/index-CKCK4M0Q.js           868.63 kB │ gzip: 261.51 kB

✓ built in 636ms

 Test Files  28 passed (28)
      Tests  403 passed (403)
   Start at  21:46:27
   Duration  2.08s (import 49%, tests 30%, transform 17%, worker 4%)
```

## Slutgranskning

Reviewer granskade steg 1–12. Inget blockerande fynd.

Två fynd bör åtgärdas, båda i Vem kan vad:
- (a) Claudes schema kunde ge uppgifter till medlemmar som valt "Vill inte dela" eller till barn. Åtgärdat: `sanitizeAiVemKanVad` tömmer `assignee` för dem, och medlemmar med "nej" skickas inte alls till AI.
- (b) Den regelbaserade sammanställningen använde medlemmar med "nej" för daglig koll. Åtgärdat.

Mindre fynd som åtgärdats:
- React-nycklar.
- Utökad "säker"-kontroll i bostadsanalysen, även för fältet om vad bilden inte visar.
- Bättre heuristik för adress och telefon.
- Objekt-URL:er och max 3 bilder.
- 90 s timeout för strukturerade anrop.
- `/api/structured` avbryts när webbläsaren kopplar från.
- Radbrytning efter reset i strömmen.
- Vem kan vad får inte plan eller karta i AI-kontexten.
- Ready Together-märkning (sammanfattning, brittisk källa) på fler ställen.
- Kommentar om `PLAN_FIXED_LINE` rättad.
- Profilschemat (granskningsfix 10).

Ej åtgärdat (kosmetiskt): knappen "Visa avfärdade tips igen" visas i båda vyerna och återställer alla tips.

Granskaren verifierade att:
- API-nyckeln inte finns i `src/` eller i bygget.
- Servern binder till `127.0.0.1`.
- `stop_reason` kontrolleras i alla vägar, även vid bildanrop.
- Stickprov på fakta mot kunskapsbasen stämde.
- Inga brittiska organisations- eller platsnamn finns i UI:t.

## Kvar att göra och kända begränsningar

- **Inget riktigt Claude-anrop är gjort.** Backenden är testad med en mockad klient. Första körningen mot det riktiga API:t kan visa fel som testerna inte fångar. Det gäller också bildanalysen i steg 11 och modell-fallbacken (`tool_use`-hanteringen i punkt 3 ovan).
- **Artifact-läget är otestat.** Det fanns ingen artifact-miljö under utvecklingen.
- **UI:t är inte genomklickat manuellt i webbläsare.** Testerna gäller ren logik och backend. Canvas-nedskalningen av bilder (steg 11) är inte provad i en webbläsare.
- **`ant auth login` detekteras inte av `/api/status`.** Statusen visar `claude: false` för användare som bara har en sådan profil, och backenden tar inte emot anropet. Sätt `ANTHROPIC_API_KEY` i stället.
- **Adressskyddet i hjälp i närområdet** är en grov heuristik (steg 12).
- **Vem kan vad i skillen:** `ai/skills/vem-kan-vad/SKILL.md` nämner fortfarande att `delar_uppgifter` kan vara "nej". Appen skickar inte längre sådana medlemmar till AI:n.
- **Ej klickat igenom i webbläsare:** Karta, Guide, Utskrift och krisläge.
- **Installation:** `node_modules` installerades med `npm ci`. Node saknades på maskinen, så en portabel Node i en tillfällig mapp användes. Gruppen behöver installera Node 20 eller senare själv.

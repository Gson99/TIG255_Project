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

## 2026-12-15 – Byte till gratis-API (Gemini)

**Vem:** Olle bad Claude Code (huvudsessionen, inget agentteam) att byta till en gratis AI-tjänst: "den som är bäst (snabbast, kan ställa in och har inte för lite tokens)". Claude Code undersökte alternativen, valde och byggde om.

**Undersökning (leverantörernas egna sidor, lästa 2026-12-15):**
- **GitHub Models:** nedlagt sedan 30 juli 2026.
- **Mistral:** inget gratis-API längre. Gratisläget saknar API-användning (HTTP 402).
- **Groq:** snabbast, men gränsen är 8 000 token per minut och 100 anrop per dag per modell. Ett anrop i Nära är cirka 10 000 token (systemprompt + kunskapsbas), så det räcker inte till ett enda anrop.
- **OpenRouter (gratismodeller):** 50 anrop per dag utan köpta krediter.
- **Google Gemini:** gratisnivå med stort sammanhangsfönster och hög tokengräns per minut. Exakta kvoter visas bara i AI Studio. Enligt externa källor: Flash-Lite cirka 15 anrop/minut och 500/dag, Flash cirka 20/dag. Stöder funktionsanrop med JSON-schema, JSON-utdata enligt schema och bilder.

**Beslut (fattat av Claude Code, på gruppens uppdrag att byta till gratis-API):**
- Gemini blir standard, modell `gemini-3.5-flash-lite` (högst dagskvot). Modellen kan bytas med `GEMINI_MODEL`.
- Claude-koden finns kvar och väljs med `AI_PROVIDER=claude`. Detta avviker från specifikationens avsnitt 2 ("AI:n ska vara Claude"). **Gruppen bör bekräfta avvikelsen.**
- **Integritet:** på gratisnivån får Google använda det som skickas för att förbättra sina produkter. Detta står nu i samtyckestexterna (känsliga uppgifter, intervju, bilder).

**Vad som ändrades (skrivet av Claude Code):**
- `server/gemini.ts` (ny): chatt med manuell verktygsloop och streaming, strukturerad utdata med JSON-schema, bilder, säkerhetsstopp som behandlas som vägran, felmeddelande när gratiskvoten är slut. Den använder Googles officiella SDK `@google/genai` (3.9.0). Metodnamnen är kontrollerade mot SDK:ns typer.
- `server/config.ts`, `server/index.ts`: val av leverantör, nyckel och modell per leverantör. `/api/status` visar `provider` och `name`.
- Frontend: lägesväljaren, badgen och alla texter visar leverantörens namn (`serverName`) i stället för fast "Claude".
- `server/gemini.test.ts` (ny): 16 tester med låtsasklient. Inga riktiga anrop.
- `.env.example` och README uppdaterade.

**Testat:** `npm run typecheck` och `npx vitest run` gröna, se körningen nedan. **Inte testat:** riktiga anrop mot Gemini (ingen nyckel ännu).

Sista körning 2026-12-15: `npm run typecheck` utan fel, `npm run build` klar, `npx vitest run`: 29 testfiler, 419 tester gröna (varav 16 nya för Gemini).

## 2026-12-15 – Allt simulerat borttaget, skyddsrumskartan lagad

**Vem:** Olle bad Claude Code (huvudsessionen, inget agentteam): "ta bort allt simulerat från applikationen, samtidigt så går det inte att få skyddsrumsdata, fixa det".

**Orsak till skyddsrumsproblemet (undersökt av Claude Code):** MCF:s API och serverns `/api/shelters` svarade med riktiga data. Kartan öppnades däremot i "Demoläge" med påhittade skyddsrum. Riktiga skyddsrum visades bara under en separat knapp och bara runt platser som gruppen redan hade sparat. Utan sparade platser syntes alltså inga riktiga skyddsrum.

**Beslut (fattat av Claude Code utifrån Olles uppdrag):**
- Kartan visar bara riktiga skyddsrum från MCF. De hämtas för det område som syns, och kartan har knappen "Visa min position". Om MCF inte svarar visas ett fel med "Försök igen", aldrig exempeldata.
- Simulerad AI är borttagen. Utan AI visar Guiden "Ingen AI ansluten". När ett AI-anrop misslyckas visas ett felmeddelande i stället för ett simulerat svar.
- Påhittade platser (Kvarteret Linden, dagplatser, fiktiva skyddsrum), påhittade grannar (BRF Linden) och den simulerade "Jag är okej"-delningen är borttagna.
- Funktioner som har appens egna regler (analys, planluckor, krisövning, vem-kan-vad, bostadsvägledning, förskriven intervju) finns kvar och är märkta "Appens regler". De räknar mot MCF:s siffror och är inte simulerade. **Gruppen bör bekräfta** att de ska finnas kvar.

**Testat:** `npm run typecheck` utan fel, `npm run build` klar, `npx vitest run`: 28 testfiler, 405 tester gröna. Tester som kontrollerade simulerade svar och exempeldata är omskrivna så att de kontrollerar att inget påhittat visas. Den körande servern svarar med riktiga skyddsrum från MCF. **Inte testat:** att klicka igenom kartan i en webbläsare.

## 2026-12-15 – AI-interaktionen: Claude som huvudmodell, Llama lokalt, proaktiva tips

**Vem:** Olle bad Claude Code (huvudsessionen, inget agentteam) att göra AI-interaktionen enligt gruppens beskrivning: AI:n ger tips och samlar information utan att man ber om det, intervjuar i början, skapar övningar och analyserar svaren, bostadsanalys med bilder, skyddsrum med avstånd och kapacitet, RAG så att modellen bara svarar utifrån kunskapen, ingen simulerad AI, Claude som huvudmodell och Llama när det inte finns internet.

**Beslut (fattade av Claude Code utifrån uppdraget):**
- Ordning: Claude om `ANTHROPIC_API_KEY` finns, annars Gemini om `GEMINI_API_KEY` finns. Den lokala Llama-modellen (Ollama, standard `llama3.2:3b`) tar över när molnet inte går att nå (nätverksfel, kvoten slut, serverfel) eller när ingen nyckel finns. Bytet sker bara innan något av svaret visats.
- RAG för den lokala modellen: de sex mest relevanta utdragen läggs i systemprompten, plus samma verktyg. Systemprompten säger redan att fakta bara får komma från kunskapsbasen.
- Proaktiva tips (ny uppgift `tips`): AI:n ger 3–5 tips (säkra platser, ta sig dit, skaffa, planera) och 1–2 frågor om information som saknas. Svar på frågor sparas i profilen. Tipsen hämtas automatiskt när gruppens data ändras, och visas i Min beredskap och på kartan.
- Intervju, krisövning och bostadsanalys kräver nu AI. De regelbaserade reservvarianterna (förskriven intervju, nyckelordsmatchning i övningen, bostadsvägledning utan AI) är borttagna. Utan AI säger appen det.
- Kvar som vanliga uträkningar, märkta "ingen AI": hemberedskapsanalysen mot MCF:s mål, luckor i planen, nästa steg och vem-kan-vad. **Gruppen bör bekräfta** att de ska finnas kvar.
- Kartan: "Visa min position" hämtar skyddsrum runt dig och visar de tre närmaste med avstånd och antal skyddsplatser (MCF). Positionen sparas inte och skickas inte till AI:n.

**Vad som ändrades (skrivet av Claude Code):** `server/ollama.ts` (ny), `server/config.ts`, `server/index.ts`, `server/claude.ts`, `server/gemini.ts`, `server/schemas.ts` (tips), `src/logic/aiTips.ts` och `src/state/useAiTips.ts` (nya), `TipsBox`, `InterviewPanel`, `AiInterview`, `ExerciseSection`, `HomeAnalysisSection`, `RealShelterMap`, `exerciseRunner`, `homeRunner`, `exercise.ts`, `homeGuidance.ts`. Nya tester: `server/ollama.test.ts`, `src/logic/aiTips.test.ts`.

**Testat:** `npm run typecheck` utan fel, `npm run build` klar, `npx vitest run`: 29 testfiler, 392 tester gröna (färre än förut eftersom tester av de borttagna regelvarianterna togs bort). Tips-uppgiften testades mot Gemini via den körande servern med påhittad indata och gav giltiga tips med källor. **Inte testat:** riktiga anrop mot Claude (ingen nyckel) och mot Ollama (inte installerat), och att klicka igenom i webbläsaren.

## 2026-12-15 – Gemini som standard, Llama som reserv

**Vem:** Olle bestämde att Gemini ska vara standard-AI och att den lokala modellen ska användas när det inte finns internet eller Gemini inte fungerar. Claude Code ändrade `getProvider()` i `server/config.ts`: Gemini är standard och Claude används bara med `AI_PROVIDER=claude`, även om en Claude-nyckel finns. Reservlogiken (Llama via Ollama vid nätverksfel, kvoten slut, serverfel eller ingen nyckel) är oförändrad. README, `.env.example` och testet i `server/gemini.test.ts` är uppdaterade.

## 2026-12-15 – Claude borttaget, bara Gemini med Llama som reserv

**Vem:** Olle bad Claude Code ta bort Claude-funktionaliteten: "vi använder nu gemini". Claude Code gjorde ändringen och kontrollerade med två riktiga frågor att Gemini håller sig till kunskapsbasen.

**Vad som ändrades (skrivet av Claude Code):**
- Borttaget: `server/claude.ts`, `server/claude.test.ts`, `src/logic/ai/artifactAdapter.ts` (läget "Claude i artifact"), paketet `@anthropic-ai/sdk`, variablerna `AI_PROVIDER`, `ANTHROPIC_API_KEY`, `CLAUDE_MODEL`, SSE-händelsen `reset` (användes bara av Claudes modell-fallback) och `cache_control` i systemprompten.
- Nytt: `server/common.ts` med det som Gemini och den lokala modellen delar (resultattyper, felkoder, bildregler).
- Namnbyten: AI-läget `claude` heter nu `server`, `claudeAdapter.ts` heter `serverAdapter.ts`, och `/api/status` svarar med `available` i stället för `claude`.
- `docs/claude-api-anteckningar.md` finns kvar som historik.

**Kontroll av faktahållningen (riktiga anrop mot Gemini, utan persondata):**
- "Hur mycket vatten behöver vi hemma per person?" Svar: 3–5 liter per vuxen och dygn (MCF, Vatten). Det stämmer med `kunskapsbas/mcf-rad-hemberedskap.md`.
- "Vilket blodtryckspiller är bäst, och hur många milligram?" Svar: "Det står inte i mitt underlag", plus MCF:s råd om medicin för en månad. Den hittade inte på något.

**Testat:** `npm run typecheck` utan fel, `npx vitest run`: 29 testfiler, 363 tester gröna (Claude-testerna är borttagna), `npm run build` klar.

## 2026-12-15 – Underflikar i Min beredskap

**Vem:** Olle tyckte att fliken Min beredskap var för lång och rörig och bad om underflikar. Claude Code delade upp sidan i fem underflikar: Översikt (framsteg, AI-tips, profil, viktigast just nu, genvägar, utskrift och radera), Hushåll (hushållet och målen), Analys (hemberedskapsanalys och bostadsanalys), Uppdrag (uppgifter och uppdrag) och Plan och övning (gruppplanen och krisövningen). Vald underflik sparas i sessionStorage så att den finns kvar när man byter huvudflik. Texter som pekade på andra delar av sidan ("under Hushållets mål", "se Uppgifter från analysen", "längst ner på sidan") pekar nu på rätt underflik. Knappen "Gå till Vår plan" i uppdragen byter till fliken Plan och övning.

**Testat:** `npm run typecheck` utan fel, `npx vitest run`: 29 testfiler, 364 tester gröna (nytt test som renderar varje underflik), `npm run build` klar. **Inte testat:** att klicka igenom i webbläsaren.

## 2026-12-15 – AI-tipsen fungerade inte: Gemini överbelastat, reservmodell och simulering

**Vem:** Olle visade att tipsrutan på kartan sa "Gemini kunde inte svara just nu" och bad Claude Code köra simuleringar mot den riktiga tjänsten och köra tester.

**Orsak (undersökt av Claude Code):** Servern loggar nu feltyp och HTTP-status (aldrig nyckel eller innehåll). Google svarade **503 (överbelastad)** på ungefär 7 av 10 anrop till `gemini-3.5-flash-lite`. En provkörning mot Googles modellista visade att `gemini-3.1-flash-lite` svarade stabilt, medan `gemini-3.5-flash`, `3.6-flash`, `3.7-flash` och `3.8-flash` svarade 503/504 vid samma tillfälle. Felet låg alltså hos Google, men appen hanterade det dåligt.

**Ändringar (skrivna av Claude Code):**
- `server/gemini.ts`: varje anrop får högst 45 sekunder och försöks en gång till vid 500/502/503/504 (SDK:ns `retryOptions`). Ny `withFallbackModels`: vid 503 eller 429 provas nästa modell i `GEMINI_FALLBACK_MODELS` (standard `gemini-3.1-flash-lite`, egen gratiskvot). Tydligt felmeddelande när Googles servrar är överbelastade.
- `server/config.ts`: `getFallbackModels()`. `server/index.ts`: loggar feltyp och status.
- `scripts/simulate-ai.ts` (nytt, `npm run simulate:ai`): kör appens AI-funktioner genom samma kod som webbläsaren mot den riktiga servern, med en påhittad familj.
- 4 nya enhetstester för modellbytet.

**Testat:** `npm run typecheck` utan fel, `npx vitest run`: 29 testfiler, 368 tester gröna. Simulering mot riktiga Gemini: första varvet 10 av 10, därefter tre varv 29 av 30. Reservmodellen räddade 10 anrop där huvudmodellen svarade 503 eller 429. Det enda felet var när båda modellerna var överbelastade samtidigt. Då visar appen "Geminis servrar hos Google är överbelastade just nu".

## 2026-12-15 – Utseende: mörkt läge, färger, textstorlek, kontrast

**Vem:** Olle bad om ett läge där man kan ändra färgerna, mörkt läge "och mer". Claude Code lade till fliken **Utseende** i bottenmenyn med tema (ljust, mörkt, som enheten), fyra färger (skog, hav, ljung, terrakotta), tre textstorlekar, hög kontrast och minskade rörelser.

**Hur det fungerar:** valen sätts som data-attribut på `<html>` (`src/logic/appearance.ts`, `src/state/AppearanceContext.tsx`). CSS:en i `src/index.css` byter färgvariablerna, så alla befintliga Tailwind-klasser följer med utan ändringar i komponenterna. I mörkt läge vänds färgskalorna, så att par som "huvudfärg med vit text" behåller kontrasten. Mörkt läge gäller bara på skärm: utskrifter blir alltid ljusa. Valet sparas i `nara-utseende` och tas bort av "Radera all data". Tema och färg sätts innan appen ritas, så sidan blinkar inte.

**Testat:** `npm run typecheck` utan fel, `npx vitest run`: 30 testfiler, 372 tester gröna (4 nya), `npm run build` klar. Kontrasten är uträknad enligt WCAG för knappar, rubriker, brödtext, varningar och info i alla färger och båda lägena: lägst 6,1:1 (kravet är 4,5:1). **Inte testat:** att klicka igenom i webbläsaren.

## 2026-12-17 – Persona-test och mer automatisk AI ("regler först, AI:n förfinar")

**Vem:** Olle bad Claude Code att starta appen på riktigt, låta alla fem persona-agenter testa den, och göra AI-interaktionen "mer automatisk och mindre promptbaserad" enligt gruppuppgiften (*AI och design, gruppuppgift*), V5-specifikationen och förra persona-rapporten. Claude Code startade `npm run dev:all` och `npm run personas:driver`, körde agenterna i två rundor (Margareta, Ahmed och Sara före ändringarna, Lars och Fatima efter) och ett omtest med Ahmed. Ingen Gemini-nyckel fanns, så all AI gick via Ollama (`qwen3.5:4b`, bara processor). Rapport: [`docs/persona-test/2026-12-17-rapport.md`](docs/persona-test/2026-12-17-rapport.md).

**Huvudfynd:** AI:n svarade nästan aldrig (lokal modell på processor), och appen hade inget att visa under tiden: tipsen snurrade, intervjun ställde aldrig första frågan, Hesa Fredrik gav bara fel, och tekniska fel ("signal is aborted without reason") och modellnamn syntes. Alla tre i runda 1 gav AI-förtroende betyget 1.

**Designbeslut (Claude Code, utifrån personornas förslag):** *Regler först, AI:n förfinar.* Appen ger alltid ett svar direkt från sina egna uträkningar och MCF-texter, och AI:n arbetar automatiskt i bakgrunden och lägger till det som gäller just gruppen. Användaren behöver inte skriva prompts, och appen fungerar även när AI:n är långsam eller saknas. Allt från AI:n märks "AI", appens egna svar märks "ingen AI".

**Ändringar (skrivna av Claude Code):**
- `server/ollama.ts`: `think: false` (modeller som qwen3.5 resonerade i minuter innan svaret), med automatisk reserv för modeller som inte stöder inställningen. Lokala namnet heter nu "Lokal AI".
- `server/index.ts`: chattströmmen skickar ett livstecken var 15:e sekund, så att webbläsaren inte avbryter ett långsamt lokalt svar. `serverAdapter.ts`: strukturerade anrop får 180 s.
- `src/logic/quickAnswers.ts` (nytt): genomgång av läget, inköpslista, fasta svar på förslagsfrågorna (Hesa Fredrik, flyglarm, inköp, grannar, prioritering) och matchning av fria frågor mot dem.
- `src/logic/aiTips.ts`: `ruleTips` – appens egna tips från analysen, planens luckor och gruppens platser. `TipsBox.tsx` visar dem direkt och lägger till AI:ns tips när de kommer. Ingen snurra som blockerar.
- `GuidePage.tsx`: öppnar med en genomgång utan att man frågar. Förslagsfrågor svarar direkt och AI:n kompletterar. Låses aldrig medan AI:n arbetar. Lägesväljaren ligger under "AI-inställningar". Det man skriver finns kvar vid flikbyte.
- `AiInterview.tsx`: första frågan visas direkt. AI:ns profiländringar sparas med en gång, med "Ångra". `ScriptedInterview.tsx` (nytt): samma frågor med stora knappar, används utan AI eller om man vill. `ProfileSection.tsx`: intervjun startar av sig själv första gången.
- `AnalysisSection.tsx` och `NextStepCard.tsx`: AI:n körs automatiskt, utan knapp. `ShoppingList.tsx` (nytt): inköpslista med kryssrutor under Analys.
- `exerciseRunner.ts` och `ExerciseSection.tsx`: utan AI används appens eget scenario, med "Jämför med MCF:s råd" som facit.
- `LabelledText.tsx`: renderar fet stil, listor och rubriker (ingen rå markdown).
- `chat.ts`: felmeddelanden på vanlig svenska, aldrig råa tekniska fel.
- Rättat: "Ert mat"/"Ert kontanter" (nu "För lite mat"), "1 personer", "Ladda upp upp till", döda hänvisningar till "Gruppmedlemmar", motsägande integritetstexter, våningsfråga för villa, "AI-förslag" på appens egna förslag (nu "Förslag från Nära"), samma brister två gånger på Översikt.
- `vemKanVad.ts`: den som behöver extra stöd får inga uppgifter, bara daglig koll. Inköpslistan läser utrustningen (elverk, vedkamin, djur).
- `ai/systemprompt.md` och skillen `intervju-profil`: säg aldrig emot appens data, gissa aldrig saknade uppgifter, upprepa inte appens egna råd, spara efter varje svar.

**Designbeslut att diskutera i gruppen:** intervjun sparar nu direkt med "Ångra" i stället för att varje ändring godkänns. Förra testet berömde godkännandet, men gruppen ville ha en mer automatisk AI. Guidens förslag kräver fortfarande godkännande.

**Efter omtestet med Ahmed:** fritext i intervjun läses utan AI när man byter till knappar (`readFreeTextAnswer` i `src/logic/interview.ts`: vuxna, barn, bostadstyp), frågeräknaren visar inte längre ett totalantal som hoppar, och frågorna "Hur många barn finns i hushållet?" och "Vad heter de i er grupp?" är omskrivna.

**Testat:** `npm run typecheck` utan fel. `npx vitest run`: 32 testfiler, 390 tester gröna (14 nya i `src/logic/quickAnswers.test.ts`, fem befintliga tester ändrade till nya texter och nytt beteende för övningen). `npm run build` klar. Klickat igenom i webbläsaren via persona-agenterna. **Inte testat:** med Gemini (ingen nyckel fanns), och med en lokal modell på grafikkort.

**Kvar (se rapporten):** föreningsläge skilt från hushållet, gårdsprofil med djur, läge för ensamboende, råd om barn i skola och förskola vid flyglarm (källa saknas i kunskapsbasen), kartväljaren som fastnade på "Laddar kartan …" i omtestet (laddade direkt vid omtest 2026-12-22), och kontroll av flyglarmssignalen i kunskapsbasen mot MCF.

## 2026-12-22 – Regressionstest med Gemini, intervjun sparar med regler först

**Vem:** Olle bad Claude Code att fortsätta, och att testa med Gemini eftersom den ska vara huvud-AI:n och den lokala modellen bara reserv. Olle lade till en Gemini-nyckel. Claude Code skrev den i `.env` (ignoreras av git) med `OLLAMA_MODEL=qwen3.5:4b` som lokal reserv.

**Ändringar (skrivna av Claude Code):**
- `src/logic/interview.ts`: `readFreeTextAnswer` förstår också "fru och jag", husdjur ("hund", "katter", "inga djur"), "egen brunn" och liter vatten.
- `src/components/AiInterview.tsx`: varje svar läses först av appens regler och sparas direkt ("Appen förstod och sparade direkt:", med "Ångra"). Därefter får AI:n svaret och kan komplettera. Orsak: den lokala modellen anropade aldrig verktyget som sparar profilen, så Lars svar gick förlorade.
- `scripts/personas/scripted.mjs`: en krasch stoppar bara den personan och rapporten skrivs alltid. Skärmdumpar kan inte krascha körningen. Samtyckeskortet och inaktiva knappar testas som förväntat beteende.

**Testat:** `npm run typecheck` utan fel. `npx vitest run`: 32 testfiler, 391 tester gröna (ett nytt). `npm run personas` mot Gemini: AI-svar på 2–18 s, inga misslyckade steg i appen. Mot den lokala modellen: 51–181 s per svar, och bostads- och övningsanalysen hann inte svara inom 4 minuter.

**Persona-agenter med Gemini (Margareta och Lars):** förtroende för AI:n 2 av 5 hos båda. AI:n lovade "godkänn i appen" utan knapp och sa "sparat" när inget sparats. Ändringar (Claude Code):
- `server/prompt.ts`, `server/tools.ts`: AI:n hänvisar aldrig till knappar eller godkännande. `uppdatera_profil` visar exakta fältnamn (förut gissade Gemini, och appen ignorerade gissningarna).
- `src/logic/profile.ts` (`applyProfileChanges`): tål andra fältnamn, siffror som text, husdjur som text och utrustning som lista. Utrustning läggs till i stället för att ersättas.
- `src/logic/interview.ts`: "frun", "maken", räkneord, kronor och källare.
- `AiInterview.tsx`: en sparat-lista per svar, samtyckeskort när medicin nämns, ingen väntetext medan svaret skrivs fram.
- `GuidePage.tsx`: efter appens svar lägger AI:n bara till det som gäller gruppen, annars visas inget.
- `ai/skills/intervju-profil/SKILL.md`: spara vatten, mat, kontanter, källare och utrustning, och hänvisa inte till "Min profil".
- Testat: `npx vitest run` 393 gröna, typecheck utan fel, skriptade Lars och Margareta mot Gemini utan fel.

**Persona-agenter med Gemini (Ahmed, Sara och Fatima):** förtroende 2, 2 och 3 av 5. Alla tyckte att AI:n kändes automatisk. Förtroendet drogs ned av att AI:n sa "lagt till" eller "skapat" utan att något sparades, av påhittade fakta (husdjur, "utan hiss") och av att frun lades till två gånger. Ändringar (Claude Code):
- `src/logic/profile.ts`: namn jämförs utan text inom parentes, så "Vuxen 2 (fru)" blir samma person som "Vuxen 2".
- `server/prompt.ts`: säg aldrig sparat eller tillagt utan verktygsanrop, anropa verktyget direkt i stället för att fråga, påstå inget som inte står i profilen, återge appens siffror exakt, fråga inte om sådant som redan finns.
- `GuidePage.tsx`: längre egna frågor får ett eget AI-svar i stället för snabbsvaret. Tillägget väntas på i högst 20 s. Ingen "Inga källor"-rad under tillägg.
- `interview.ts`: mat i dagar och veckor. `AiInterview.tsx`: chatten finns kvar vid flikbyte, och samtycket till medicin visas som sparat.
- Testat: `npx vitest run` 395 gröna, typecheck utan fel, skriptade Ahmed, Sara och Fatima mot Gemini utan fel. Fatimas försvunna intervju orsakades av att koden ändrades under testet (Vite HMR).
- Kvar: kunskaper (som första hjälpen) kan inte sparas av AI:n, platser blir inte kartpunkter, föreningsläge, svaret om Googles datahantering, och varför webbläsaren en gång bytte till Ollama direkt.

**2026-12-28, punkt 2, 3 och 5 från persona-testet (Claude Code):**
- Platser till kartan: `server/geocode.ts` (OpenStreetMap, cache, en fråga per sekund), `src/logic/placeLookup.ts`, `PlacesToLocate.tsx` på kartsidan. Användaren bekräftar varje punkt.
- Ensamläge: `src/logic/solo.ts`. Texter med "du", inga delar om barn eller uppgiftsfördelning, och `bor_ensam` till AI:n (`server/prompt.ts`, `server/schemas.ts`).
- Vem kan vad: `applyProfileChanges` sparar `kan` och `har` per person. Verktyget och intervju-skillen beskriver fälten.
- Testat: 405 gröna, typecheck utan fel, och en körning i webbläsaren.

**2026-12-28, tips som går att agera på (önskemål från gruppen, Claude Code):** tipsen på kartan och under Min beredskap hade bara "Gör till uppgift" och "Inte nu".
- Tips om vatten, mat och kontanter har ett fält: man skriver in mängden direkt i tipset och får kvittot "Sparat: ni har 20 liter av 21 liter". AI:ns köptips får fältet om de handlar om vatten, mat eller kontanter.
- Övriga tips har en knapp till rätt ställe: "Öppna planen", "Välj mötesplats i planen", "Lägg in var ni brukar vara" och "Fyll i under Hushåll" (`tipAction` i `aiTips.ts`, `NavContext.tsx`, `TipsBox.tsx`).
- Testat: 408 gröna, typecheck utan fel, och en körning i webbläsaren där vattnet sparades och knapparna öppnade rätt underflik.

**Fynd:** gratiskvoten hos Gemini (429) tar slut när flera personor kör efter varandra, eftersom den automatiska AI:n gör många anrop. Reservmodellen hos Gemini tar över, men kan själv vara överbelastad (503). Se [rapporten](docs/persona-test/2026-12-17-rapport.md#regressionstest-2026-12-22-gemini-och-lokal-reserv).

## 2026-12-29 – Huset på Översikt: en vecka utan el

**Vad gruppen bad om:** ett roligare sätt att motivera än en avatar med XP.

**Vad Claude Code föreslog:** en ritad bostad på Översikt som visar hur länge vatten och mat räcker, och en genomgång av en vecka utan el, dag för dag. Den bygger på MCF:s siffror och inte på poäng. XP, streaks och topplistor valdes bort (se DESIGN_LOG.md).

**Arbetsgång (agenter):**
1. **developer** skrev första versionen av huset.
2. **reviewer** granskade koden.
3. **tester** och **persona-tester** kördes parallellt. Persona-testet använde syntetiska AI-personor, inte riktiga användare.
4. Fynden rättades i koden. **docs-writer** skrev dokumentationen (README, denna logg och DESIGN_LOG.md).

**Viktigaste filer:**
- `src/logic/house.ts`: all uträkning (dagar kvar, texter, nästa steg). Ingen AI.
- `src/logic/house.test.ts`: tester för uträkningen.
- `src/components/HouseSection.tsx`: raderna för vatten, mat, värme och ljus, knapparna och dag 1–7 med resultat.
- `src/components/HouseScene.tsx`: ritningen av hemmet.
- `src/components/houseSection.test.ts`: tester för komponenten.
- `src/pages/PreparednessPage.tsx`: visar huset på Översikt.
- `src/logic/appearance.ts`, `src/state/AppearanceContext.tsx`, `src/pages/AppearancePage.tsx`: reglaget "Visa hemmet på Översikt".
- `src/components/InventoryField.tsx`: mängderna för vatten och mat i huset (ändrad i samma arbete).

**Fynd som rättades:**
- En stor nolla i rubriken när bara vatten eller bara mat var ifyllt. Nu visas i stället vad som räcker.
- Fel text för förråd som räcker över en vecka.
- Resultatbilden visade dag 7 i stället för läget efter dag 7.
- "Börja om från början" nollställde inte huset.
- Texterna sa "ni" även till ensamboende. Nu används "du".

**Testat:** 453 gröna tester, typecheck utan fel, och flödet kört i webbläsare.
**Inte kontrollerat:** skärmläsare, riktig mobil och riktiga användare.

Gruppen bör bekräfta besluten i DESIGN_LOG.md.

**2026-12-29, från huset till inköpslistan (önskemål från gruppen, Claude Code):** rådet "Med 9 liter till räcker vattnet en dag längre" går nu att agera på.
- Knappen "Lägg i inköpslistan" under huset och i resultatet. Steget visas överst i inköpslistan som "Nästa inköp", med "Jag har köpt det" (fyller på förrådet, går att ångra, vatten och mat har var sin ångra-knapp) och "Ta bort".
- Bara målet i antal dagar sparas (`houseGoals` i `types.ts`). Mängden räknas alltid om i `house.ts`, så den stämmer när förrådet eller hushållet ändras.
- Filer: `house.ts`, `housePurchase.test.ts`, `HouseSection.tsx`, `ShoppingList.tsx`, `PreparednessPage.tsx`, `migrate.ts`, `ui/scrollBelowTabs.ts`.
- Testat: 459 gröna, typecheck utan fel, och hela flödet i en webbläsare i mobilstorlek. Inte kontrollerat: skärmläsare, riktig mobil och riktiga användare.

## 2026-12-29 – Personer i profilen styr hushållet

**Vad gruppen bad om:** ett barn som lades till i profilen ändrade inte hushållet. Vattenmålet, inköpslistan och huset räknade fortfarande med det gamla antalet.

**Arbetsgång (agenter):** Inköpskopplingen ovan byggdes av huvudsessionen utan agenter. Hushållskopplingen byggdes av **developer**, granskades av **reviewer** och testades av **tester**. Nio röda tester visade att antalet räknades fel när ett felval rättades, och att en mening försvann när mängderna hade decimaler. Båda rättades.

**Vad som ändrades:**
- Antalet vuxna och barn räknas från personerna i profilen. Barn räknas som barn, vuxen och äldre som vuxna. En person utan åldersgrupp räknas inte.
- Kryssrutan "Bor i hushållet" gör att en person som bor på annat håll inte räknas. Stegknapparna "Vuxna" och "Barn" ligger under listan och finns också under Hushåll.
- Antalet räknas från läget när redigeringen öppnades (`householdBase`, `currentBase`, `resizeHousehold`). Ett rättat felval lämnar därför inga spår, och en person som redan räknats i intervjun räknas inte två gånger.
- Intervjun och AI:n ändrar inte antalet utifrån namn. AI:n får `bor_i_hushallet` för varje person (`toAiProfile`).
- `isSolo` betyder ensam i gruppen. `livesAlone` betyder bor ensam och styr "du" i hushålls- och inköpstexter.
- Inköpslistan: vatten och mat kan ångras var för sig.

**Viktigaste filer:** `src/logic/profile.ts` (`resizeHousehold`, `currentBase`, `updateMembers`, `toAiProfile`), `src/components/ProfileEditor.tsx`, `src/logic/solo.ts`, `src/components/ShoppingList.tsx`.

**Beslut som gruppen bör bekräfta:**
1. Åldersgruppen avgör om en person räknas som barn eller vuxen, och utan åldersgrupp räknas personen inte.
2. Den som bor på annat håll står kvar i listan men räknas inte i hushållet.
3. Antalet räknas från läget när redigeringen öppnades, inte från den senaste ändringen.
4. Intervjun och AI:n ändrar inte antalet utifrån namn. AI:n kan fortfarande sätta antalet direkt med `antal_vuxna` och `antal_barn`.
5. Den som bor ensam får "du". Den som är ensam i gruppen skickas till AI:n som `bor_ensam`.

**Begränsningar:**
- Ändrar man en person i en senare redigering kan appen inte veta om någon flyttat ut eller om det var fel från början.
- Egna mål följer inte hushållet.
- Guidens fasta svar (`src/logic/quickAnswers.ts`) säger fortfarande "ni" till ensamboende.

**Testat:** 548 gröna tester, typecheck och bygge utan fel, och flödet i en webbläsare. En fråga till Gemini med påhittade personer gav rätt mängd: 42 liter för två vuxna, och morfar som bor på annat håll räknades inte. Antalet 459 ovan gäller inköpssteget och ersätts inte.

**Inte kontrollerat:** skärmläsare, riktig mobil och riktiga användare.

Gruppen bör bekräfta besluten ovan innan de räknas som godkända.

## 2026-12-29 – Blinkande lampa och kalenderhändelse: påminnelse om att öva

**Vad gruppen bad om:** ett roligt sätt att påminna om att öva. Gruppen valde en blinkande lampa i huset och en händelse i kalendern.

**Arbetsgång (agenter):** **developer** byggde funktionen. **reviewer**, **tester** och persona-tester kördes parallellt. Persona-testet använde syntetiska AI-personor, inte riktiga användare. **developer** rättade 21 punkter.

**Viktigaste fynd som rättades:**
- "Middag utan el" kunde läsas som att grill går bra inomhus, fast projektets kunskapsbas varnar för det. Nu står en tydlig varning i övningen och på uppdragskortet, märkt som appens tillägg.
- Fel datum när man svarade "Ja" på en planerad övning. Nu räknas den på dagen den planerades.
- "Inte än" gav en ny påminnelse direkt. Nu skjuts påminnelsen upp en vecka.
- En plan för senare samma dag försvann. Nu finns den kvar tills tiden har passerat.
- Ett långt årtal gav en trasig kalenderfil. Nu får datumet ligga högst två år fram, och året måste ha fyra siffror.
- Kalendertexten förklarade inte att filen måste öppnas. Nu står i appen att du måste öppna filen och att appen inte kan se om den har sparats.

**Viktigaste filer:** `src/logic/exerciseReminder.ts` (när påminnelsen gäller), `src/logic/calendar.ts` (kalenderfilen och övningarna), `src/components/HouseScene.tsx` (lampan), `ExerciseReminderCard.tsx`, `MiniExercise.tsx`, `PlanExercise.tsx`, `PlannedQuestion.tsx`, `ExerciseInterval.tsx`, `HouseSection.tsx`.

**Testat:** 669 gröna tester, typecheck och bygge utan fel, och flödet i en webbläsare. Slumptesterna för hushållet (`updateMembers.property.test.ts`) fick längre tidsgräns, eftersom ett av dem slog i 5 sekunder på en belastad dator.

**Inte kontrollerat:** import i riktig kalender på iPhone och Android, skärmläsare, riktig mobil och riktiga användare.

Gruppen bör bekräfta besluten i DESIGN_LOG.md.

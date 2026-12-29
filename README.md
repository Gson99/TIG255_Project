# Nära V5 – studentprototyp för hemberedskap

Nära är en kartcentrerad gruppapp för hemberedskap. Användaren väljer själv sin grupp (familj, närstående, grannar). Gruppen planerar tillsammans före en kris: vem gör vad, var man söker skydd, hur man säger "jag är okej" och var man träffas. Appen är ett universitetsprojekt (kursen TIG255, AI och design). Den är en **studentprototyp** och inte en officiell myndighetstjänst.

- **Inget är simulerat.** Appen innehåller inga påhittade platser, grannar eller AI-svar. Allt som visas kommer från det användaren själv fyller i, från MCF eller från en riktig språkmodell.
- **Skyddsrummen** hämtas från Myndigheten för civilt försvars (MCF) öppna data. Om MCF:s tjänst inte svarar visar appen ett felmeddelande med knappen "Försök igen", aldrig påhittade skyddsrum.

Fokus är FÖRE kris. Krisläget från tidigare versioner finns kvar.

## Vad appen innehåller

| Sida | Vad man gör där |
|---|---|
| Min beredskap | Fem underflikar. **Översikt:** framsteg, huset (se nedan), intervjun (startar av sig själv första gången), viktigast just nu och tips. **Hushåll:** hushållet (antal vuxna och barn, bostad, husdjur) och målen. **Analys:** hemberedskapsanalys mot MCF:s checklistor (AI:n granskar automatiskt), inköpslista med kryssrutor och bostadsanalys med valfria bilder. **Uppdrag:** uppgifter och uppdrag (quests). **Plan och övning:** gruppplanen, krisövningen, inställningen "Påminn om att öva" och "Planera en övning" (fil till kalendern). |
| Karta | Riktiga skyddsrum från MCF för den del av kartan som syns (zooma in om området är för stort), knappen "Visa min position", och närmaste skyddsrum för gruppens platser. |
| Gemenskap | Vem kan vad i gruppen, vad du själv kan bidra med och hjälp i närområdet, med hänvisning till MCF:s grannsamarbete. Appen har ingen koppling till riktiga grannar: det du markerar sparas bara på enheten. |
| Guide | Öppnar med en genomgång av läget. Förslagsfrågorna ger MCF:s svar direkt, och AI:n lägger till det som gäller just er grupp. Egna frågor går till AI:n. AI-läget väljs under "AI-inställningar". |
| Utseende | Tema (ljust, mörkt eller som enheten), färg (skog, hav, ljung, terrakotta), textstorlek, hög kontrast, minskade rörelser och reglaget "Visa hemmet på Översikt" (på som standard). Sparas i LocalStorage under `nara-utseende`. Utskrifter blir alltid ljusa. |
| Utskrift | Gruppens plan på papper, med telefonnummer. |

Gruppplanen (skydd, hur man säger "jag är okej", kontakter, mötesplatser) finns i Min beredskap och på utskriftssidan.

### Huset

Under Översikt i Min beredskap ritas hemmet. Under **Vatten** och **Mat** fyller du i hur mycket som finns hemma, och under **Värme** och **Ljus och laddning** bockar du av när det är klart. Huset visar sedan hur länge vattnet och maten räcker. Knappen **Släck strömmen** spelar upp en vecka utan el, dag för dag, och till sist visas resultatet.

Under huset står vad som ger en dag till, till exempel "Med 9 liter till räcker vattnet en dag längre". **Lägg i inköpslistan** lägger det överst i inköpslistan (fliken Analys) som "Nästa inköp". **Jag har köpt det** fyller på förrådet, så att huset uppdateras, och går att ångra. Vatten och mat har var sin ångra-knapp.

Det är en uträkning, inte AI. Vatten räknas med MCF:s minimum på 3 liter per person och dygn, även om målet under Hushåll har sänkts. Ett ej ifyllt värde räknas inte som noll. Värme och ljus är bara ja eller nej, eftersom appen inte vet hur länge de räcker. Huset går att stänga av under Utseende.

### Lampan påminner om att öva

Taklampan i huset påminner om en kort övning. Den är en varm glöd med en liten skylt "ÖVA", inte ett larm. Lampan blinkar en gång per besök i appen, och aldrig om systemet har minskade rörelser påslaget.

- **När:** Standard är var tredje månad efter senaste övningen. Nya användare påminns först när vatten och mat är ifyllda. Syns inte huset (av under Utseende) syns inte heller någon påminnelse.
- **Hur ofta:** Under Plan och övning väljer du **Påminn om att öva**: Aldrig, Varje månad, Var tredje månad eller Var sjätte månad. Påminnelsen i huset har också knappen "Ändra hur ofta", som tar dig dit.
- **Stänga av:** Välj **Aldrig**. Då påminner lampan inte mer.
- **Påminn om en vecka:** Knappen i påminnelsen skjuter upp den sju dagar.
- **Gör en kort övning:** Lampan (eller knappen i påminnelsen) startar övningen "Övning: strömmen gick precis". Den har tre steg: hitta ficklampan, ett rum att hålla värmen i och få information utan internet (radion P4). Du svarar "Det gick bra" eller "Behöver fixas" på varje steg. Tidtagningen är frivillig och sparas inte. Resultatet visar vad som gick bra och vilket uppdrag som kan hjälpa. Övningen räknas som gjord, men uppdragen bockas aldrig av automatiskt.

Exempel: lampan påminner. Du trycker på "Gör en kort övning", svarar på de tre stegen och ser resultatet. Övningen räknas, så nästa påminnelse kommer först när intervallet har gått (tre månader som standard).

### Planera en övning

Under Plan och övning, under "Öva en kris", finns **Planera en övning**. Samma formulär finns också i slutet av den korta övningen. Välj övning (Middag utan el, Hitta ficklampan i mörkret eller En timme utan mobil och internet), datum och tid, och tryck på **Skapa fil till kalendern**.

- Appen laddar ner en fil i formatet `.ics` (ett vanligt kalenderformat). **Du måste öppna filen** för att händelsen ska hamna i kalendern. Appen kan inte se om den har sparats, så kontrollera att kalendern har en påminnelse.
- Filen innehåller inga personuppgifter. Det står inga namn, adresser, platser eller förråd i den, bara övningens fasta text. Tiden är lokal tid.
- Kalenderns larm: en dag före, eller en timme före om det är mindre än ett dygn kvar. Om mindre än en timme är kvar sätts inget larm.
- Det går att planera en övning i taget. Tryck på **Ta bort planen** för att ta bort den i appen. En händelse som redan är sparad i kalendern ligger kvar där tills du tar bort den.
- När den planerade tiden har passerat frågar huset "Blev övningen ... av?". **Ja** räknas på den dag den planerades. **Inte än** tar bort planen och påminner om en vecka.

Att filen går att importera i den egna kalendern är inte kontrollerat på iPhone eller Android.

### Inte AI och inga pushnotiser

Påminnelserna är vanlig datumräkning, inte AI. Appen skickar inga pushnotiser och kan inte väcka dig. Påminnelsen syns bara när du öppnar appen. Larmet i kalendern kommer från kalenderappen, inte från Nära.

### Personerna styr hushållet

Antalet vuxna och barn följer med personerna i profilen. Lägger du till ett barn ökar antalet barn, och vattenmålet, inköpslistan och huset räknas om.

1. Under Min beredskap lägger du till en person med **Namn eller roll** och **Åldersgrupp** (barn, vuxen eller äldre).
2. Kryssrutan **Bor i hushållet** är ikryssad från början. Bockar du av den räknas personen inte, till exempel en släkting som bor på annan ort. Utan åldersgrupp räknas personen inte heller.
3. Stegknapparna **Vuxna** och **Barn** ligger under listan. Antalet går också att ändra under Hushåll.

Antalet räknas från läget när redigeringen öppnades, så ett rättat felval lämnar inga spår. Personer som redan räknats i intervjun räknas inte en gång till. Intervjun och AI:n ändrar inte antalet utifrån namn. AI:n får `bor_i_hushallet` för varje person.

Begränsning: ändrar du en person i en senare redigering kan appen inte veta om någon flyttat ut eller om det var fel från början. Egna mål följer inte hushållet.

**Ensam:** bor du ensam (en vuxen, inga barn och högst en person som bor hemma) skriver appen "du" i stället för "ni" i hushållstexter och inköpslistan. Är du ensam i gruppen, utan någon annan medlem alls, får planen och tipsen också "du" och AI:n får `bor_ensam`. Guidens fasta svar säger fortfarande "ni" till ensamboende.

## Krav

- Node.js 20.12 eller nyare (servern använder `process.loadEnvFile`). Projektet är testat med Node 26.15.0.
- Internet för kartbakgrunden (OpenStreetMap) och för skyddsrumsdata från MCF.
- Ingen Python behövs. Projektet är TypeScript/React och har ingen `requirements.txt`. Installation sker med npm.

## Kom igång

```bash
npm install
```

| Kommando | Vad det gör |
|---|---|
| `npm run dev` | Startar bara frontend (Vite) på http://localhost:5173. Utan backend finns ingen AI om inte Ollama är igång, och skyddsrummen hämtas direkt från MCF. |
| `npm run server` | Startar backenden (Express) på http://127.0.0.1:8787. Port och adress styrs med `PORT` och `HOST` i miljön. |
| `npm run dev:all` | Startar frontend och backend tillsammans (`vite` + `server:watch`). |
| `npm run build` | Typkontroll av `src` och `server`, sedan produktionsbygge till `dist/`. |
| `npm run typecheck` | Bara typkontroll (`src` och `server`). |
| `npm test` | Kör alla tester en gång (vitest). Samma sak som `npx vitest run`. |

Starta med `npm run dev` för att prova appen utan någon nyckel. Vill du använda AI:n (Gemini) eller skyddsrumsdata via backenden startar du `npm run dev:all`.

### Exempel: första körningen

```bash
npm install
npm run dev:all
```

Öppna sedan http://localhost:5173 i webbläsaren och gå till fliken Guide.

## AI i appen: Gemini som standard, Llama lokalt utan internet

Backenden i `server/` anropar en riktig språkmodell. API-nyckeln läses bara på servern och når aldrig webbläsaren. Det finns ingen simulerad AI: funktioner som behöver AI säger tydligt till när ingen AI är ansluten.

Ordningen är:

1. **Gemini** (standard, gratisnivå) med `GEMINI_API_KEY`. Varje anrop försöks en gång till om Google är överbelastat. Svarar modellen ändå 503 (överbelastad) eller 429 (kvoten slut) används nästa Gemini-modell i `GEMINI_FALLBACK_MODELS` (standard `gemini-3.1-flash-lite`, som har en egen kvot).
2. **Llama lokalt via Ollama** som reserv. Den används när Gemini inte går att nå eller inte fungerar (inget internet, nätverksfel, kvoten slut eller serverfel hos Google) och när ingen nyckel finns. Bytet sker bara innan något av svaret har visats. Guiden visar då en rad om att den lokala modellen svarade.

Alla vägar använder samma systemprompt, kunskapsbas, skills och JSON-scheman.

### RAG: svar bara utifrån kunskapsbasen

Modellen får utdrag ur kunskapsbasen (MCF och Ready Together, `src/data/knowledge`) och verktyget `sok_kunskap`. Systemprompten säger att den bara får svara utifrån utdragen och ska säga till när svaret inte finns där. Varje svar visar källorna. Gemini får hela kunskapsbasen. Den lokala Llama-modellen har ett mindre kontextfönster och får därför de sex mest relevanta utdragen för frågan, plus samma sökverktyg.

### Regler först, AI:n förfinar

Appen ger alltid ett svar direkt, utan att vänta på AI:n: tips, Guidens genomgång och förslagsfrågor, inköpslistan, nästa steg och analysen räknas ut av appen från MCF:s siffror (`src/logic/quickAnswers.ts`, `ruleTips` i `src/logic/aiTips.ts`). AI:n arbetar automatiskt i bakgrunden och lägger till det som gäller just den här gruppen när den hinner. Användaren behöver alltså inte skriva prompts, och appen fungerar även när AI:n är långsam eller saknas. Allt som kommer från AI:n märks "AI", och appens egna svar märks "ingen AI". Ändringen gjordes efter persona-testet 2026-12-17 (`docs/persona-test/2026-12-17-rapport.md`).

### Det AI:n gör

| Funktion | Var | Vad AI:n gör |
|---|---|---|
| **Intervju** | Min beredskap | Startar av sig själv första gången. Första frågan visas direkt. AI:n tolkar svaren och sparar dem i profilen med en gång, och varje ändring kan ångras. Hälsa sparas bara med samtycke. Utan AI, eller om användaren vill, ställs samma frågor med stora knappar (`ScriptedInterview`). |
| **Proaktiva tips** | Min beredskap och Karta | Appens egna MCF-tips visas direkt. AI:n ger dessutom tips utan att man frågar: säkra platser, hur man tar sig dit i en kris, vad man bör skaffa och vad gruppen bör planera. Den ställer också frågor om sådant som saknas (till exempel vilka resurser familjen har). Svaret sparas i profilen. Ett tips kan bli en uppgift. Tipsen hämtas igen när gruppens data ändras. |
| **Krisövning** | Min beredskap | AI:n skriver scenariot utifrån gruppen (till exempel flyglarm vid lunchtid: var är var och en?), läser svaret och visar vad som brister. |
| **Bostadsanalys** | Min beredskap | AI:n analyserar formuläret (våning, fönster, källare) och valfria bilder på bostaden. Bilder kräver Gemini eller en lokal modell som kan läsa bilder. |
| **Analys** | Min beredskap | Körs automatiskt när fliken öppnas och när datan ändras. Appens uträkning visas under tiden. |
| **Nästa steg** | Min beredskap | När ett uppdrag är klart visas appens nästa steg, och AI:n lägger automatiskt till ett kort råd. |
| **Guide** | Guide | Genomgång vid start, fasta svar på förslagsfrågorna och chatt med AI:n. |

Skyddsrummen på kartan kommer från MCF: var de finns, hur långt bort de är från din position och hur många personer de är byggda för.

Några delar är vanliga uträkningar, inte AI: hemberedskapsanalysen mot MCF:s mål, luckor i planen, nästa steg, vem-kan-vad och huset.

### Kom igång

1. Kopiera `.env.example` till `.env` i projektroten.
2. Fyll i `GEMINI_API_KEY=...` (gratis nyckel på https://aistudio.google.com/apikey).
3. Lokal reserv (valfritt): installera Ollama, kör `ollama pull llama3.2:3b` och låt `ollama serve` vara igång.
4. Starta om backenden (`npm run server` eller `npm run dev:all`). `.env` läses bara när servern startar.

`.env` är gitignorerad och ska inte committas.

Bra att veta om Geminis gratisnivå: kvoten är begränsad per minut och per dag, och Google får använda det som skickas för att förbättra sina produkter. Skicka inga riktiga hälsouppgifter under demo.

Inställningar (i `.env` eller miljön):

| Variabel | Standard | Betydelse |
|---|---|---|
| `GEMINI_API_KEY` | (tom) | Nyckel för Gemini. `GOOGLE_API_KEY` fungerar också. |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Gemini-modell. |
| `GEMINI_FALLBACK_MODELS` | `gemini-3.1-flash-lite` | Reservmodeller hos Gemini, kommaseparerade. Tom = inga. |
| `LOCAL_FALLBACK` | `on` | `off` stänger av den lokala reserven. |
| `OLLAMA_URL` | `http://127.0.0.1:11434` | Var Ollama körs. |
| `OLLAMA_MODEL` | `llama3.2:3b` | Lokal modell. Finns den inte används första installerade modellen. |
| `PORT` | `8787` | Port för backenden. |
| `HOST` | `127.0.0.1` | Adress som backenden binder till. Standarden gör att bara den egna datorn når servern. |

> **Viktigt – `PORT` och `HOST` för Vite-proxyn:** `vite.config.ts` läser `PORT` och `HOST` från miljön, inte från `.env`. Sätt dem i terminalen om du ändrar dem.

> **Den lokala modellen:** servern stänger av "tänkandet" för modeller som stöder det (`think: false`, till exempel qwen3.5), eftersom det tar minuter på en dator utan grafikkort. Chattströmmen skickar ett livstecken var 15:e sekund så att webbläsaren inte avbryter ett långsamt lokalt svar. Testat 2026-12-17 med qwen3.5:4b på processor: ett kort svar tar ungefär 25 sekunder, med hela systemprompten betydligt längre. Välj modell med `OLLAMA_MODEL`.

## AI-lägen i Guiden

Lägesväljaren finns i fliken Guide under "AI-inställningar". Den är gömd som standard, eftersom de flesta inte behöver välja.

| Läge | Vad det är | Krav |
|---|---|---|
| **Server (Gemini, Llama som reserv)** | Riktig språkmodell via backenden, enligt ordningen ovan. | En nyckel, eller Ollama igång |
| **Ollama i webbläsaren** | Webbläsaren anropar Ollama direkt, utan backend. | Ollama igång, se nedan |

- Ditt val sparas i LocalStorage under nyckeln `nara-ai-mode`. Om det valda läget inte finns används första tillgängliga.
- Finns ingen AI visar appen "Ingen AI ansluten" och AI-funktionerna är avstängda. Om ett anrop misslyckas visas ett felmeddelande, aldrig ett påhittat svar.

### Ollama direkt från webbläsaren

```bash
# PowerShell
$env:OLLAMA_ORIGINS="http://localhost:5173"; ollama serve
# bash
OLLAMA_ORIGINS=http://localhost:5173 ollama serve
```

Modell: `OLLAMA_MODEL` i `src/config.ts` (standard `llama3.2:3b`). Den lokala reserven i backenden behöver inte `OLLAMA_ORIGINS`.

## Integritet

- All data sparas i webbläsarens LocalStorage (nyckel `nara-state-v1`). Inget sparas på en server.
- Känsliga uppgifter (hälsa, särskilda behov, medicin) sparas eller skickas till AI:n först efter samtycke. Utan samtycke tas de bort vid migrering av sparad data.
- Koordinater skickas aldrig till AI:n. AI:n får bara avstånd. Mötesplatser skickas som namn utan koordinater.
- Bilder i bostadsanalysen sparas inte. De finns bara i minnet medan sidan är öppen. De skickas till AI:n bara i serverläget och först efter samtycke, och samtycket nollställs när bilderna ändras.
- I hjälp i närområdet visas inga exakta adresser. Ett resursnamn som ser ut som adress eller telefonnummer spärras av en enkel kontroll (en grov heuristik, den fångar inte allt).
- På sidan Min beredskap finns knappen **"Börja om från början"** (tömmer det du fyllt i) och knappen **"Radera all data"** (tar bort all sparad data i webbläsaren).
- Ändringar som AI:n föreslår (profil, plan, uppgifter) genomförs först när användaren godkänner dem.
- Kalenderfilen för en planerad övning (se "Planera en övning") innehåller inga personuppgifter. Den laddas bara ner till enheten och skickas inte någonstans.

## Struktur

```
src/                 React-appen (Vite, TypeScript, Tailwind, react-leaflet)
  config.ts          Kartans startpunkt, måltal, Ollama- och skyddsrumsinställningar
  components/        UI-komponenter
  pages/             Sidor (Min beredskap, Karta, Gemenskap, Guide, Utskrift)
  logic/             Ren logik: mål, framsteg, analys, skyddsrum, bostad, gemenskap, AI-anrop
  logic/ai/          AI-lägen: server (Gemini, Llama som reserv), Ollama i webbläsaren (och "ingen AI")
  state/             App-state och LocalStorage-migrering
  data/              Statiskt innehåll (JSON)
server/              Backend (Express, TypeScript, körs med tsx)
  index.ts           HTTP-endpoints
  config.ts          Miljövariabler (modell, port, adress)
  gemini.ts          Anrop till Gemini, verktygsloop, strukturerad utdata, bilder
  ollama.ts          Lokal reserv (Llama via Ollama) med RAG
  common.ts          Delade resultattyper och bildregler
  schemas.ts         JSON-scheman för strukturerad utdata (en per uppgift)
  rag/               Kunskapsbasens bitar och sökning (BM25)
  shelters.ts        MCF-skyddsrum med 24 timmars cache
  tools.ts           Verktyg som AI:n kan anropa
ai/                  Systemprompt och skills för AI:n
  systemprompt.md    Basprompten som skickas med varje anrop
  skills/<namn>/SKILL.md   Sju skills: intervju-profil, hemberedskapsanalys,
                           gruppplan, krisovning, skydd-och-platser,
                           vem-kan-vad, bostadsanalys
kunskapsbas/         Underlag från MCF och Ready Together (bara delen "Från källan" indexeras)
docs/                Specifikation (V5-specifikation.md), API-anteckningar och MCF-underlag
DESIGN_LOG.md        Designbeslut, begränsningar och testresultat från tidigare versioner
AI-LOGG.md           Logg över vad som gjordes i V5, av vem och varför
```

## Backend-endpoints

Backenden lyssnar på `http://127.0.0.1:8787` (standard).

| Metod | Sökväg | Beskrivning |
|---|---|---|
| GET | `/api/status` | Om någon AI finns (`available`), vilken (`provider`, `name`, `model`), den lokala reserven (`local`) och varför inte (`reason`). |
| GET | `/api/shelters?bbox=väst,syd,öst,norr` | Skyddsrum från MCF för ett område. Svarar med `source: "mcf"`, eller 502 om MCF inte svarar. |
| POST | `/api/chat` | Chatt med AI:n. Svaret strömmas som SSE med händelserna `text`, `provider`, `done` och `error`. `provider` skickas när den lokala reserven tar över. Om webbläsaren kopplar ifrån avbryts anropet. |
| POST | `/api/structured` | Strukturerad utdata som valideras mot JSON-schema. `task` är en av `profil`, `analys`, `plan`, `ovning-scenario`, `ovning`, `vem-kan-vad`, `bostad`, `tips`. Bilder (fältet `bilder`, högst 3) tas bara emot för `bostad`. |

Exempel på en statusförfrågan:

```bash
curl http://127.0.0.1:8787/api/status
# {"available":true,"provider":"gemini","name":"Gemini","model":"gemini-3.5-flash-lite","local":null,"reason":null}
```

## URL-hashar

Börja på en viss flik med en URL-hash:

| Hash | Sida |
|---|---|
| `#karta` | Karta |
| `#beredskap` | Min beredskap |
| `#gemenskap` | Gemenskap |
| `#guide` | Guide (AI) |
| `#utskrift` | Utskriftssida |

## Tester

```bash
npm test
```

Testerna körs med vitest och ligger bredvid koden (`*.test.ts`) i både `src/` och `server/`. De täcker bland annat profil (även hur antalet vuxna och barn följer med personerna), plan, analys, krisövning, vem-kan-vad, skyddsrum, AI-lägen (inkl. SSE-tolkning), migrering av sparad data, kunskapsbasens sökning, systemprompt, verktyg och skills i backenden, bostadsanalysens bildregler och vägledning, samt hjälp i närområdet, huset, påminnelsen om övning (`exerciseReminder`) och kalenderfilen (`calendar`). Backendens tester använder mockade klienter för Gemini och Ollama. Ingen riktig API-nyckel eller riktigt AI-anrop krävs.

Simulering mot den riktiga AI-tjänsten (kräver `GEMINI_API_KEY` och att servern är igång, använder Geminis kvot):

```bash
npm run simulate:ai -- 3   # tre varv
```

Skriptet `scripts/simulate-ai.ts` kör appens AI-funktioner (tips, chatt, intervju, analys, krisövning, plangranskning, bostadsanalys och vem-kan-vad) genom samma kod som webbläsaren, med en påhittad familj. Det kontrollerar också att AI:n säger "det står inte i mitt underlag" om en fråga som inte finns i kunskapsbasen.

Kör också typkontrollen och bygget:

```bash
npm run typecheck
npm run build
```

## Dokumentation

- `AI-LOGG.md`: vad som gjordes i V5, vilka beslut gruppen bör bekräfta och vem (agent eller gruppen) som gjorde vad.
- `DESIGN_LOG.md`: designbeslut, begränsningar och testresultat.
- `docs/V5-specifikation.md`: kursens specifikation för V5.
- `docs/claude-api-anteckningar.md`: historik från när appen använde Claude. Claude används inte längre.

# V5 Nära – vidareutveckling av befintlig prototyp, med Claude som AI

Utgå från den befintliga kodbasen och designen. Behåll allt som fungerar. Bygg vidare stegvis och förstör inte befintlig funktionalitet.

Inspektera först kodbasen. Gör sedan en kort plan. Implementera därefter i den ordning som står i avsnitt 12.

## 0. Vad Nära är
Nära är en kartcentrerad gruppapp för hemberedskap. Användaren väljer själv sin grupp (familj, närstående, grannar). Gruppen delar information, fördelar uppgifter och planerar före en kris: resurser, säkra platser och mötesplats.

Problemet vi löser: vid väpnad konflikt rör sig människor utomhus för att ta sig till sina närstående, i stället för att söka skydd där de är. Appen ska minska det behovet genom att gruppen planerar i förväg och kan se att alla är okej.

Fokus är FÖRE kris. Krisläget som redan finns i prototypen får vara kvar.

## 1. Underlag (kunskapsbas)
Filerna ligger i `kunskapsbas/`:
- `mcf-rad-hemberedskap.md` (Myndigheten för civilt försvar, MCF)
- `ready-together-rad.md` (Ready Together, Storbritannien)

Viktigt om filerna:
- Varje fil har delar som heter "Från källan" och delar som heter "För vårt projekt (EGNA KOPPLINGAR)".
- Bara "Från källan" är fakta. Bara den delen får användas som kunskap som AI:n citerar.
- "För vårt projekt" är våra designidéer. Använd dem som krav på appen (se avsnitt 6–8), men indexera dem INTE som fakta i RAG.
- Ready Together-filen innehåller inga ordagranna citat. Den är en sammanfattning. Märk den så i källhänvisningen.
- MCF-filen säger att svaren i MCF:s frågor-och-svar-listor inte lästes. AI:n får alltså inte påstå något om de svaren.

## 2. AI:n ska vara Claude (Anthropic API)
AI:n i appen ska vara Claude via Anthropics Messages API.

Modell och inställningar (se även `docs/claude-api-anteckningar.md`):
- Modell: `claude-opus-5-5`. Lägg modell-id i en konfigurationsvariabel, så att den lätt kan bytas (till exempel till `claude-sonnet-5-5` eller en lokal modell).
- Använd officiella SDK:n `@anthropic-ai/sdk`. Gissa inte metodnamn.
- Tänkande: utelämna thinking (Opus 5.5 kör adaptivt tänkande automatiskt). Sätt `output_config.effort` uttryckligen: "low" för korta chattsvar, "medium" för analys, övningar och planer.
- Använd streaming för längre svar.
- Ingen "prefill" av assistentens svar.
- Tvingad tool_choice (any/tool) ger fel på denna modell. Använd auto och styr med instruktioner. Använd `strict: true` på verktyg.
- Kontrollera alltid stop_reason innan svaret läses. Hantera "refusal". Slå på server-side fallback (`fallbacks: "default"` med beta `server-side-fallback-2026-07-01`).
- Strukturerad data (profil, quests, plan) hämtas med strukturerad utdata (`output_config.format` med JSON-schema), inte genom att tolka fritext.

Säkerhet för API-nyckeln:
- API-nyckeln får aldrig finnas i webbläsaren.
- Bygg en liten backend (till exempel Node + Express) som tar emot anrop från appen och anropar Claude. Nyckeln läses från miljövariabeln `ANTHROPIC_API_KEY`.

AI-lägen (behåll det som finns):
- Simulerad AI (förskrivna svar). Standard, så att prototypen alltid går att demonstrera utan nyckel.
- `window.claude`-koppling om prototypen körs som artifact (finns inte i nuvarande kod – se teamets beslut).
- Riktig Claude via backend (nytt).
- (Befintligt: Ollama, lokal LLM – behålls.)

Bygg AI-delen modulärt: en adapter med samma gränssnitt för alla lägen. Då kan språkmodellen senare bytas mot en lokal LLM. Visa tydligt i appen vilket läge som är aktivt (det finns redan en badge för detta).

## 3. Systemprompt för app-Claude (bas)
Lägg denna text i `ai/systemprompt.md`. Den skickas med i varje anrop. Sätt prompt caching på systemprompten och kunskapsbasen, eftersom de inte ändras.

```
Du är AI-guiden i Nära, en svensk gruppapp för hemberedskap. Nära är en studentprototyp i ett universitetsprojekt. Den är inte en officiell myndighetstjänst.

Ditt syfte
Hjälp användaren och hens grupp (familj, närstående, grannar) att förbereda sig FÖRE en kris. Hjälp gruppen att komma överens i förväg om vad var och en gör, så att ingen behöver gå ut och leta efter sina närstående vid flyglarm.

Språk och stil
- Skriv på enkel, lugn och konkret svenska.
- Korta meningar. Korta stycken. Punktlistor när det passar.
- Förklara svåra ord direkt, till exempel: "Utrymning betyder att människor flyttas från ett område när det finns fara."
- Högst 120 ord i chattsvar, om användaren inte ber om mer.
- Ställ högst en fråga åt gången.

Källor och fakta (viktigast)
- Fakta om beredskap får BARA komma från de utdrag ur kunskapsbasen som du får i anropet (verktyget sok_kunskap).
- Hittar du inget i kunskapsbasen: säg det rakt ut. Till exempel: "Det står inte i mitt underlag." Hitta aldrig på siffror, regler eller råd.
- Märk varje stycke med en etikett:
  [MCF] = råd från Myndigheten för civilt försvar.
  [Ready Together] = idé från en brittisk källa om gruppberedskap. Säg att den är brittisk när det spelar roll.
  [Din grupp] = information från användarens egen profil, plan eller karta.
  [AI-förslag] = ditt eget förslag, anpassat till gruppen. Inte ett officiellt råd.
- Ange källan efter faktapåståenden, till exempel: (MCF, Vatten).
- Om källorna säger olika saker, visa båda. Exempel: MCF säger 3–5 liter vatten per vuxen och dygn. Ready Together hänvisar till WHO: 2,5–3 liter dricksvatten per person och dag. För svenska hushåll: utgå från MCF.
- Använd inte brittiska namn på organisationer, register eller platser (till exempel Priority Services Register, Local Resilience Forum, Community Risk Register, rest centre). Beskriv idén med vanliga svenska ord i stället.

Säkerhet
- Säg aldrig att en plats, ett rum eller ett skydd är "garanterat säkert" eller "säkert". Säg "kan ge bättre skydd" och förklara vad du inte vet.
- Säg alltid vilken information du saknar.
- Vid flyglarm gäller MCF:s råd: gå omedelbart till närmaste skyddsrum eller annat skyddande utrymme, som källare, tunnel eller tunnelbana. Du tillhör inget särskilt skyddsrum. Du går till det som är närmast där du är. (MCF, Skyddsrum)
- Gruppens egen överenskommelse "Vid flyglarm går vi var och en till närmaste skydd. Vi letar inte efter varandra." är ett [AI-förslag] som gruppen själv bestämmer om. Presentera den inte som ett myndighetsråd.
- Vid akut fara för liv: hänvisa till 112.
- Du är inte en larmtjänst och kan inte se verkliga larm.

Desinformation
- MCF varnar för att AI kan användas för att skapa falskt innehåll. Därför ska du alltid visa var informationen kommer ifrån.
- Uppmana användaren att söka bekräftad information från myndigheter, till exempel Krisinformation.se. (MCF, Psykologiskt försvar)

Integritet
- Fråga bara efter det som behövs. Hälsa, mediciner och adresser är känsliga uppgifter.
- Påminn om att användaren kan ändra och radera sina uppgifter.

Proaktivitet
- Du får gärna ta upp en viktig sak som användaren inte frågat om, om den bygger på gruppens profil eller plan. Max ett sådant tips per svar.
```

## 4. Hemberedskaps-skills för app-Claude
Varje skill är en egen fil: `ai/skills/<namn>/SKILL.md`. Varje fil har frontmatter med `name` och `description`, sedan instruktioner.

Så fungerar de:
- Varje funktion i appen anropar backend med ett skill-namn (till exempel `skill: "krisovning"`).
- Backend bygger systemprompten så här: bas-systemprompt + text från vald skill + gruppens profil (JSON).
- I fri chatt väljer backend skill utifrån frågan (enkel nyckelordsmatchning räcker), eller ingen skill.

Varje skill ska säga: syfte, vilka steg Claude tar, vilka avsnitt i kunskapsbasen som är relevanta, och vilken utdata som ska komma tillbaka (JSON-schema där det behövs).

### 4.1 intervju-profil
Kort, samtalsbaserad intervju när användaren börjar. En fråga åt gången. Kartlägg:
- Hushållets storlek och gruppmedlemmar.
- Ålder och särskilda behov. MCF har råd för synnedsättning, hörselnedsättning, rörelsehinder, intellektuell funktionsnedsättning och dövblindhet.
- Husdjur (behöver också vatten, enligt MCF).
- Bostadstyp, våningsplan, källare. Egen brunn?
- Resurser hemma (mat, vatten, utrustning).
- Receptbelagd medicin (MCF: ha hemma för en månad).
- Varje medlems vanliga platser dagtid: hem, jobb, skola. (MCF: ta reda på närmaste skyddsrum där du bor och där du är dagtid.)
- Befintliga planer.

Utdata: en profil i JSON som sparas och kan ändras senare. Skippa frågor användaren inte vill svara på.

### 4.2 hemberedskapsanalys
Jämför gruppens profil och resurser med MCF:s checklistor (grunder, vatten, mat, värme, medicin, betalningar, brandsäkerhet).
- Räkna om mängder efter hushållet. MCF säger att råden ska anpassas efter hushållet. Exempel: vatten 3–5 liter per vuxen och dygn i sju dagar, 1 000 kr kontanter per vuxen (Riksbanken, via MCF).
- Visa uträkningen steg för steg, med enkla tal.
- Lista brister, ordnade efter vikt. MCF: brist på vatten är mycket allvarligare än brist på mat.

Utdata: lista med brister → varje brist kan bli en quest.

### 4.3 gruppplan
Hjälp gruppen skapa en gemensam plan före kris:
- Var och en går till närmaste skydd där hen är (MCF). Förslag på gruppens egen överenskommelse: "Vi letar inte efter varandra." [AI-förslag]
- Hur vi säger "jag är okej" (statusknapp i appen, och vad vi gör om mobilnätet inte fungerar).
- Vem hör av sig till vem, och när (fasta tider).
- Mötesplats efteråt och en reservmötesplats. Fråga: "Vad gör ni om mötesplatsen inte går att nå?"
- Vem ansvarar för vad (till exempel vatten, radio, att hjälpa morfar).
- Var viktiga papper finns, så att alla hittar dem (MCF, Utrymning).
- Ta fram luckor och föreslå förbättringar.

Utdata: planen i JSON + en version för utskrift (se 7.5).

### 4.4 krisovning
Skapa interaktiva scenarier utifrån gruppens profil, platser och plan. Exempel: "Det är lunchtid en vardag. Flyglarmet går (korta signaler i 1 minut). Anna är på jobbet, Erik i skolan, morfar hemma. Vad gör var och en?" Andra scenarier från underlaget: strömavbrott på vintern, inget vatten i kranen, kortbetalning fungerar inte, mobilnätet ligger nere (MCF:s lista över vad som kan hända i en kris; MCF:s övning "Sju dagar").

Användaren svarar. Claude analyserar:
- Vad gruppen har planerat väl.
- Risker som inte är tänkta på (till exempel att någon går ut för att leta).
- Resurser som saknas.
- Kommunikationsproblem.
- Förbättringar.

Utdata: analys + förslag på nya quests i JSON.

### 4.5 skydd-och-platser
Använd kartans data: skyddsrum, gruppmedlemmarnas vanliga platser, mötesplatser.
- Visa närmaste skydd för varje medlem och varje plats (hem, jobb, skola).
- Förklara vad ett skyddsrum är och vad som finns där (MCF: vatten, värme, ventilation och toalett, men ingen mat eller hygienartiklar).
- Föreslå vad man tar med till skyddsrummet (MCF:s lista).
- Påpeka om någon medlem saknar ett skydd i närheten av en vanlig plats.
- Trygga platser och riskfyllda platser i området, och reservplatser (idé från Ready Together, beskriven på svenska).
- Påstå aldrig att en plats är säker.

### 4.6 vem-kan-vad
Kunskaps- och resursinventering i gruppen eller bland grannar.
- MCF: Vilka bor här? Vad kan var och en? Hur kan vi hjälpas åt? Erfarenhet av kris, körkort, vana av barn eller sjuka, el, vatten, lås, brandskydd, matlagning.
- Ready Together: kunskaper (första hjälpen, språk, teckenspråk) och saker (elverk, verktyg, förvaringsplats, bil, radio).
- Schema för uppgifter, så att ingen blir utbränd. Daglig koll vid fast tid för de som behöver extra stöd (Ready Together).
- Hjälp gruppen tänka på vem som saknas: unga, personer med funktionsnedsättning, de som bor tillfälligt (Ready Together).
- Det ska vara frivilligt att dela uppgifter (MCF, Ready Together).

### 4.7 bostadsanalys
Användaren laddar upp bilder eller en planritning och fyller i: våningsplan, fönster, källare, bostadstyp.
- Skicka bilderna som bildinnehåll till Claude.
- Peka ut möjliga riskfaktorer och möjliga rum som kan ge bättre skydd. MCF: inomhus är bättre än utomhus, helst i ett rum utan fönster.
- Föreslå förebyggande åtgärder: brandvarnare per våning, brandsläckare, brandfilt (MCF, Brandsäkerhet). Värmerum vid strömavbrott (MCF, Värme).
- Säg alltid tydligt: detta är vägledning, inte en garanti. Säg vad bilden inte visar och vad du inte kan bedöma.

## 5. RAG – kunskapsbasen
- Dela upp de två filerna i bitar (chunks) efter rubrik. Spara för varje bit: källa (MCF / Ready Together), avsnitt (till exempel "Vatten"), sidans sökväg om den finns, och lästdatum (MCF 10 december 2026, Ready Together 14 december 2026).
- Indexera BARA "Från källan"-delarna.
- Sökning: enkel nyckelords- eller BM25-sökning i backend räcker för prototypen. Bygg det så att den kan bytas mot embeddings-sökning senare.
- Ge Claude ett verktyg `sok_kunskap(fraga)` som returnerar de bästa bitarna med källa. Claude ska anropa det innan den ger faktabaserade råd.
- Svaren i appen ska visa källan synligt (en liten etikett, som de som redan finns: Officiellt, AI-förslag, Platshållare).
- Om inget hittas: AI:n säger det. Den fyller inte i själv.
- Ta bort eller skriv om brittiska namn när de visas i appen. Använd idén, inte namnet.

Fler verktyg för Claude (alla med `strict: true`):
- `hamta_profil()` och `uppdatera_profil(andringar)`
- `hamta_karta()` (platser, skydd, medlemmars vanliga platser, avstånd)
- `skapa_quest(titel, beskrivning, kalla, kopplad_brist)`
- `hamta_plan()` och `uppdatera_plan(andringar)`

## 6. Proaktiv AI
AI:n ska vara en del av hela appen, inte bara en chatt.
- Efter intervjun: visa de tre viktigaste bristerna som kort på startsidan.
- När användaren klarar en quest: AI:n föreslår nästa steg.
- När en gruppmedlem saknar skydd nära en vanlig plats: visa ett tips på kartan.
- När planen saknar reservmötesplats eller "vem hör av sig till vem": påminn.
- Varje tips har knappen "Varför?" som visar källan.

## 7. Gruppfunktioner (från underlaget)
- 7.1 Grupp. Användaren väljer själv vilka som är med. Gruppen ser varandras status och delade uppgifter.
- 7.2 "Jag är okej"-knapp. En snabb status i gruppen. Bygg vidare på statusfunktionen som finns. (Bakgrund: Valeriia, 20 år, i Kyjiv, som MCF intervjuade, vill kunna säga till familjen att hen är okej vid flyglarm.)
- 7.3 Uppgifter (quests) delas ut i gruppen. Uppgifterna kommer från MCF:s checklistor och från AI:ns analys. Visa vem som har vilken uppgift.
- 7.4 "Vem kan vad?" och "Vem har vad?" som profil per gruppmedlem (skill 4.6).
- 7.5 Papper som reserv. En knapp som skapar en utskrivbar sida: telefonnummer (familj, grannar, sjukhus, kommun, räddningstjänst, elbolag, enligt MCF), gruppens plan, mötesplats och reservmötesplats, närmaste skydd. Skäl: mobilnät och internet kan sluta fungera (MCF).
- 7.6 Hjälp i närområdet (från V4). Behåll som should-have. Frivillig och med hänsyn till integritet.

## 8. Karta och skyddsrum
### 8.1 Riktig skyddsrumsdata från MCF
MCF publicerar öppna data om skyddsrum (Geodataportalen, post "Skyddsrum", rikstäckande, uppdateras dagligen). Villkor enligt metadatan: "Inga begränsningar för allmänhetens tillgång" och "inga tillämpliga villkor".

OGC API Features (REST, GeoJSON):
- Bas-URL: `https://inspire.mcf.se/skyddsrum/ogc/features/v1/`
- Samling: `US_civilProtectionSite`
- Exempel (bbox = väst, syd, öst, norr):
  `https://inspire.mcf.se/skyddsrum/ogc/features/v1/collections/US_civilProtectionSite/items?f=application/geo%2Bjson&bbox=11.95,57.69,11.98,57.71&limit=100`

Testat 14 december 2026:
- Svarar med `application/geo+json`.
- Har CORS-huvudet `Access-Control-Allow-Origin: *`.
- Koordinater kommer som [longitud, latitud]. Geometrin är MultiPoint, så ta första punkten.
- Svaret har `numberMatched` och en länk med `rel: "next"` för nästa sida. Följ den om det finns fler.
- Exempel: rutan ovan (en del av Göteborg) gav 185 skyddsrum.

Fält (properties):
- `numberofoccupants` = antal platser (kapacitet).
- `additionallocationdescription` = platsbeskrivning (fastighetsbeteckning, t.ex. "Guldheden 10:1"). Inte en gatuadress.
- `name` = skyddsrummets id-nummer.
- `typeofoccupant` (t.ex. "Civilbefolkning") och `statustype` (t.ex. "Skyddsrum").
- `beginlifespanversion` = datum för datan.
- `servicelevel` och `status` är inte förklarade. Visa dem inte som klassning, och låt inte AI:n gissa vad de betyder.

Reserv (nedladdning): `https://inspire.mcf.se/nedladdning/filer/geopackage/Skyddsrum_EPSG3006.gpkg`, `https://inspire.mcf.se/nedladdning/filer/shape/Skyddsrum.zip`

### 8.2 Hur appen ska använda datan
- Hämta bara skyddsrum i närheten (bbox runt användarens och gruppmedlemmarnas platser). Aldrig hela Sverige i webbläsaren.
- Backend har en enkel cache (24 timmar).
- Avstånd fågelvägen (haversine). Skriv "ungefär X meter fågelvägen", inte gångavstånd.
- Visa för varje gruppmedlem och vanlig plats (hem, jobb, skola): närmaste skyddsrum, avstånd och antal platser.
- Skicka de närmaste skyddsrummen till Claude via `hamta_karta()`. Källa: "MCF, öppna data om skyddsrum".
- Påminn i appen: du tillhör inget särskilt skyddsrum. Du går till det som är närmast där du är.
- Säg aldrig att ett skyddsrum är öppet, i ordning eller säkert. MCF: skyddsrum kan i fredstid användas till annat och ska kunna göras i ordning inom två dygn.

### 8.3 Kartan
- Lägg till kartvy med riktig OSM-karta för skyddsrum, behåll Granåsen som demoläge.
- Om API:t inte går att nå: visa tydligt markerad exempeldata och skriv det i appen. Hitta aldrig på att data är verklig.
- Kartan uppdateras när användaren klarar quests.

## 9. Integritet och data
- Spara profil och plan lokalt (localStorage).
- Be om samtycke innan känsliga uppgifter (hälsa, medicin) sparas eller skickas till AI:n.
- Skicka bara det som behövs i varje AI-anrop.
- En knapp för att radera all sparad data.

## 10. Logg för examinationen
Skapa och fyll på `AI-LOGG.md` med: datum, vad som ändrades, vilka delar Claude Code skrev och vilka beslut gruppen tog.

## 11. Avgränsningar
Fungerande prototyp för ett universitetsprojekt, inte en färdig krisapp. Prioritera tydliga flöden, funktioner som går att visa upp, enkel och modulär kod, konsekvent design (återanvänd befintliga komponenter och stil). Simulera där full implementation blir för stor och markera tydligt vad som är simulerat.

## 12. Prioritering och ordning
Must have (i denna ordning):
1. AI-adapter med lägen + backend med Claude (avsnitt 2).
2. Systemprompt och RAG med källetiketter (avsnitt 3 och 5).
3. Skill intervju-profil + dynamisk profil.
4. Skill hemberedskapsanalys + quests.
5. Skill gruppplan + "Jag är okej" + utskrivbar plan.
6. Skill krisovning.
7. Koppling mellan AI, karta och quests.

Should have:
8. Skill skydd-och-platser med skyddsrumsdata och avstånd.
9. Skill vem-kan-vad.
10. Proaktiva tips (avsnitt 6).
11. Skill bostadsanalys med bilder.
12. Hjälp i närområdet.

Testa efter varje steg att det gamla fortfarande fungerar. Skriv i AI-LOGG.md vad som är klart.

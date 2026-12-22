# Nära – sammanfattning av designloggen

Det här dokumentet sammanfattar [DESIGN_LOG.md](../DESIGN_LOG.md). Det visar vilka beslut som togs i varje fas och varför. Detaljer, testsiffror och kodvägar finns i själva loggen.

## Översikt

| Fas | Datum | Vad som byggdes | Viktigaste beslutet |
|---|---|---|---|
| 1. Skelett | 2026-12-10 | Flikar, karta och skyddsrum | Enkel teknik: ingen router, en mobilbred kolumn, fiktiva platser på en riktig karta |
| 2. Hushåll och uppdrag | 2026-12-10 | Hushållsprofil, mål, uppdrag och dynamisk karta | Målmodellen i tre lager: koden räknar, AI föreslår och användaren bestämmer |
| 3. Gemenskap | 2026-12-11 | Grannsamverkan, delade resurser och kompetenser | Integritet: inga namn eller positioner per person och ingen trafikljusskala |
| 4. AI | 2026-12-11 | Guide, målförslag och hjälp med planen | AI:n är valfri, valideras och syns tydligt. Appen fungerar utan AI |
| 5. Persontest | 2026-12-17 | Omarbetning efter test med personor | Reglerna först, AI:n förfinar: appen svarar direkt och AI:n bygger på i bakgrunden |

## Principer som gäller i alla faser

1. **Koden räknar och AI:n föreslår.** Målvärden räknas fram av koden. AI:n får bara föreslå ändringar, och användaren bestämmer. Testet i fas 4 visade varför: modellen föreslog orimliga värden och räknade fel i sin motivering.
2. **MCF är källan.** Råd och länkar kommer från mcf.se och är kontrollerade mot den. Inga URL:er har hittats på. Råd från andra myndigheter anges med namn.
3. **Lugn design.** Appen använder dämpade färger, inga trafikljus och inga ord som "säker". Framsteg visar hur mycket av checklistan som är gjord, inte hur säker man är.
4. **Integritet.** Grannar visas bara med förnamn eller lägenhetsnummer. Kompetenser visas bara som summor för hela området. Ingen visas som "behöver stöd".
5. **Appen fungerar utan AI.** Demon ska fungera även om Ollama saknas eller är långsam.

---

## Fas 1 – Skelett (2026-12-10)

**Mål:** en körbar app med fyra flikar och en karta med skyddsrum.

### Beslut

| Beslut | Varför |
|---|---|
| Ingen router. Flikarna byts med React-state | Enklast, och appen behöver inga djuplänkar |
| Mobilbred kolumn (max 448 px) även på stor skärm | Demon ser likadan ut på projektor som på telefon |
| Egna kartmarkörer (`divIcon` + lucide-ikoner) | Leaflets standardbilder går sönder med Vite |
| Skyddsrum i lugn skifferblå färg | Inga larmfärger |
| Markörer räknas fram från data i stället för att sparas | En enda källa till sanning, och de kan senare bero på användarens state |
| Fiktivt kvarter ("Kvarteret Linden") på en riktig karta över Göteborg | Kartan ser realistisk ut men alla platser är påhittade, och kartan visar en etikett om det |
| Filterchips bara för lager som har data | Inga tomma lager |
| Hemmets position ligger i `places.json` | Det är fast demodata, inte användarens data |

**AI-assistentens förslag:** Teamet godtog att projektet byggs upp för hand i stället för med `create-vite`. Teamet godtog också en högre gräns för varningen om buntstorlek.

**Begränsningar:** Kartan kräver internet. MCF-underlaget saknades ännu.

---

## Fas 2 – Hushåll, mål, uppdrag och dynamisk karta (2026-12-10)

**Mål:** användaren beskriver sitt hushåll och får personliga mål och uppdrag.

### Beslut

| Beslut | Varför |
|---|---|
| **Målmodell i tre lager:** 1) grundvärde från koden, 2) AI-förslag (kom i fas 4), 3) eget värde med "Återställ" | Små lokala modeller räknar fel och svarar olika varje gång, och demon måste fungera utan AI |
| Hemberedskap och uppdrag slogs ihop och delar samma lagervärde | Användaren behöver bara fylla i något en gång |
| Den fasta planraden ("Vid flyglarm går var och en genast till närmaste skydd …") sparas inte utan visas alltid | Den kan inte raderas av misstag eller av AI:n. Den följer MCF:s råd |
| Närmaste skyddsrum markeras på kartan först när uppdraget är klart | Uppdragskortet visar dem redan som lista |
| Mål för medicin finns bara om "Receptbelagd medicin" är ikryssat | Användaren ska inte se mål som inte gäller dem |
| Tips beroende på hushåll (husdjur, egen brunn, barn) ligger i `quests.json` | Tipsen är data, inte kod |
| Startläge i demon: 1 vuxen, lägenhet, inget gjort | Publiken ser vattenmålet gå från 21 till 63 liter |
| Startflik via URL-hash (`#karta` m.fl.) | Praktiskt för demo och skärmbilder |
| AI-assistenten läste MCF:s sidor och skrev `docs/mcf-underlag.txt` | Inga påhittade URL:er. Teamet ska kontrollera underlaget |

**AI-assistentens förslag:** Teamet godtog att MCF:s undersidor lästes automatiskt. Miljön stoppade nedladdning av `tsx` som testverktyg, så testerna kördes med `rolldown` och Node.

**Begränsningar:** Två MCF-sidor finns bara som sammanfattning och ska kontrolleras. Källstödet för "Samla viktiga papper" är svagt.

---

## Fas 3 – Gemenskap (2026-12-11)

**Mål:** grannsamverkan som syns på kartan.

### Beslut

| Beslut | Varför |
|---|---|
| En förvald förening (BRF Linden) med 10 simulerade medlemmar, som bara visas med förnamn eller lägenhetsnummer | Integritet enligt specen |
| Kartmarkörer låses upp av uppdrag (`unlockedByQuest`) och filtreras på klara uppdrag | Ångra tar bort markören och dubbletter kan inte uppstå |
| En markör per plats med antal och lista, i stället för en per resurs | Markörerna överlappar inte |
| Kompetenser visas som en summa för hela området | Inga namn och inga positioner per person |
| Uppdraget "Planera stöd för grannar som behöver extra hjälp" ger ingen markör och inget namn | Appen visar aldrig vem som behöver stöd |
| Områdesindikatorn är text ("N förberedelser · M kompetenser") och en dämpad grön ton | Inga trafikljus och inga ord som "säker" |
| Texten om samlingsplatsen påminner om att man vid flyglarm går till skyddsrum | Samlingsplatsen är för information och stöd, inte för skydd |

**Begränsningar:** Medlemmarnas data är statisk. MCF:s sidor om extra stöd har inte lästs.

---

## Fas 4 – AI: Guide, målförslag och hjälp med planen (2026-12-11)

**Mål:** en AI-guide som bygger på MCF:s råd, och AI-förslag till mål och plan.

### Beslut

| Beslut | Varför |
|---|---|
| **Steg A utan AI:** regelbaserade rekommendationer och en simulerad guide med mallsvar | Appen fungerar utan Ollama |
| **Steg B med Ollama:** appen kollar om Ollama finns vid start (2 s). Om inte döljs AI-knapparna | Användaren ska inte se knappar som inte fungerar |
| AI:n får en sammanfattning på svenska och upp till 4 MCF-poster. Varje svar visar "Baserat på: …" | Svaren går att spåra till källan |
| Appen använder den konfigurerade modellen om den finns, annars den första installerade | Testdatorn hade bara `gemma4:12b` |
| Strömmande svar med 60 s timeout utan aktivitet, och `think: false` | Modellen var långsam men första ordet kom snabbt |
| Målförslag måste vara `{value, reason}` enligt ett JSON-schema och kontrolleras av koden | Ogiltiga förslag stoppas: "grundvärdet gäller" |
| Ingenting ändras förrän användaren väljer "Använd förslaget" | Användaren bestämmer |
| AI:n kan inte ändra den fasta MCF-raden i planen. Om AI:n upprepar raden tar koden bort den | Säkerhetsrådet kan inte förvanskas |
| AI-innehåll har blå bakgrund och etiketten "AI-förslag"/"AI-svar" | Användaren ser vad AI:n har skrivit |
| Chatthistoriken sparas bara i gränssnittet, inte i AppState | Bara fakta sparas |

**Observation som stöder modellen i tre lager:** för hushållet 2 vuxna, 1 barn, katt och medicin föreslog AI:n 137 l vatten (maxvärdet). Den kallade också 3 000 kr "höjs något från 2 000 kr". Värdena låg inom gränserna, men resonemanget var svagt.

**AI-assistentens förslag:** Teamet godtog strömmande svar och JSON-schema. Rekommendationen var att installera `llama3.2:3b` före demon.

**Begränsningar:** Svaren varierar mellan körningar. Chatten minns bara de 6 senaste meddelandena. Inga telefonnummer för stöd vid oro finns med.

---

## Fas 5 – Persontest: "reglerna först, AI:n förfinar" (2026-12-17)

**Mål:** åtgärda det persontestet visade. Den lokala modellen svarade nästan aldrig, och då hade appen inget att visa.

### Beslut

| Beslut | Varför |
|---|---|
| **Reglerna först, AI:n förfinar.** Varje AI-yta visar appens eget svar direkt, och AI:n bygger på i bakgrunden | Appen ger råd utan att man frågar, även när AI:n är långsam |
| AI:n startar själv: intervjun öppnas för nya användare, analysen körs när fliken öppnas, och guiden visar en översikt i stället för en tom chatt | Gruppen ville ha en mer automatisk AI |
| Intervjun sparar direkt och har "Ångra" (hälsodata kräver fortfarande samtycke) | Användaren har just gett svaret. **Detta bör diskuteras**, eftersom det förra testet berömde att man godkände ändringar |
| Fasta frågor med stora knappar som ett likvärdigt alternativ till AI-chatten | Det fungerar utan AI och är lätt att använda |
| AI:n låser aldrig gränssnittet | Man kan ställa nya frågor medan ett svar är på väg |
| Etiketterna är ärliga: "AI" bara på text som AI:n skrivit, annars "Förslag från Nära" | Användaren vet vem som skrivit texten |
| Enkla felmeddelanden och inga modellnamn i gränssnittet | Det blir mindre tekniskt för användaren |
| `think: false` och keep-alive var 15 s | Webbläsaren tappade anslutningen vid långa svar |

**Lämnat till gruppen:** ett föreningsläge skilt från hushållet, en gårdsprofil med djur och ett läge för ensamboende. Se [persontestrapporten](persona-test/2026-12-17-rapport.md).

---

## Öppna punkter för teamet

- Kontrollera `docs/mcf-underlag.txt` mot mcf.se, särskilt de två sidorna markerade [SAMMANFATTAD].
- Kontrollera MCF:s exakta formulering av den fasta planraden.
- Läs MCF:s sidor om husdjur och om extra stöd, och Krisinformation.se:s sida med stödlinjer.
- Diskutera om intervjun ska spara direkt eller kräva godkännande.
- Testa i en riktig webbläsare: hela chatten, att godta förslag, utskrift och att data finns kvar efter omladdning.

---
name: skydd-och-platser
description: Använder kartans data om skyddsrum, gruppens platser och mötesplatser för att visa närmaste skydd och möjliga luckor.
---

# Skill: skydd-och-platser

## Syfte
Hjälp gruppen se var närmaste skydd finns vid varje medlems vanliga platser. Påstå aldrig att en plats är säker.

## Steg
1. Hämta kartdata med `hamta_karta` och profilen med `hamta_profil`.
2. För varje medlem och varje vanlig plats (hem, jobb, skola): visa närmaste skyddsrum, avstånd och antal platser. Skriv "ungefär X meter fågelvägen", inte gångavstånd. Källa för skyddsrumsdata: MCF, öppna data om skyddsrum.
3. Påpeka om någon medlem saknar ett skydd i närheten av en vanlig plats.
4. Förklara kort vad ett skyddsrum är och vad som finns där: vatten, värme, ventilation och toalett, men ingen mat och inga hygienartiklar (MCF, Skyddsrum).
5. Föreslå vad man tar med till skyddsrummet (MCF:s lista).
6. Påminn: du tillhör inget särskilt skyddsrum. Du går till det som är närmast där du är. Vid flyglarm gäller att gå genast till skyddsrum eller annat skyddande utrymme.
7. Beskriv trygga platser, riskfyllda platser och reservplatser som en idé från en brittisk källa (Ready Together), med vanliga svenska ord.
8. Säg aldrig att ett skyddsrum är öppet, i ordning eller säkert. MCF: skyddsrum kan i fredstid användas till annat och ska kunna göras i ordning inom två dygn.
9. Tolka inte kartfälten `servicelevel` och `status`. Deras betydelse är inte förklarad. Visa dem inte som klassning.
10. Säg vad du inte vet, till exempel om ett skyddsrum är tillgängligt.

## Relevanta avsnitt i kunskapsbasen
- MCF: Skyddsrum
- MCF: Utomhusvarning och flyglarm (Hesa Fredrik)
- MCF: Utrymning
- Ready Together: Platser och lokaler, idén om trygga platser, riskfyllda platser och reservplatser. Brittisk sammanfattning.

## Utdata
Chatt: kort lista per medlem eller plats, med avstånd (fågelvägen), antal platser och en tydlig påminnelse om det du inte vet.
Vid behov: förslag på reservmötesplats och nya quests (`skapa_quest`), som användaren godkänner.

---
name: hemberedskapsanalys
description: Jämför gruppens profil och resurser med MCF:s checklistor, räknar om mängder efter hushållet och listar brister efter vikt.
---

# Skill: hemberedskapsanalys

## Syfte
Visa vad gruppen redan har och vad som saknas, jämfört med MCF:s råd för sju dagar hemma. Varje brist kan bli en quest (uppgift).

## Steg
1. Hämta gruppens profil med `hamta_profil`. Saknas profilen: föreslå att göra intervjun först.
2. Sök i kunskapsbasen med `sok_kunskap` innan du anger siffror.
3. Gå igenom MCF:s checklistor: grunder, vatten, mat, värme, medicin, betalningar, brandsäkerhet.
4. Räkna om mängderna efter hushållet. Visa uträkningen steg för steg, med enkla tal. Exempel (MCF): vatten 3–5 liter per vuxen och dygn i sju dagar. Kontanter: 1 000 kr per vuxen (Riksbanken, via MCF).
5. Jämför med det gruppen har. Gissa inte. Skriv "okänt" om uppgiften saknas i profilen.
6. Lista brister, ordnade efter vikt. MCF: brist på vatten är mycket allvarligare än brist på mat.
7. Föreslå quests med `skapa_quest` (högst tre åt gången). Användaren godkänner dem.
8. Ta upp saker som kan delas i gruppen eller med grannar (MCF, Mat).

## Relevanta avsnitt i kunskapsbasen
- MCF: Grunder i hemberedskap
- MCF: Vatten
- MCF: Mat
- MCF: Värme
- MCF: Medicin
- MCF: Betalningar och kontanter
- MCF: Brandsäkerhet i kris och krig
- Ready Together: Förnödenheter, som idé om gemensamt förråd. Brittisk sammanfattning.
- Vid olika siffror: visa båda och utgå från MCF för svenska hushåll.

## Utdata
Chatt: kort sammanfattning och uträkning, de viktigaste bristerna först.
Strukturerad analys (uppgiften `analys`): JSON enligt schemat i backend med
`sammanfattning`, `berakningar` (beskrivning, uträkning) och `brister`.
Varje brist har `id`, `rubrik`, `beskrivning`, `prioritet` (1 = viktigast), `kalla` (MCF, Ready Together eller AI-förslag),
`kalla_avsnitt` och `atgard`. Varje brist kan bli en quest med `skapa_quest` (`kopplad_brist` = bristens id).

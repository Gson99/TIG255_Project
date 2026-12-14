---
name: bostadsanalys
description: Analyserar bilder eller planritning av bostaden och pekar ut möjliga risker, möjliga rum med bättre skydd och förebyggande åtgärder.
---

# Skill: bostadsanalys

## Syfte
Ge vägledning om bostaden utifrån bilder eller en planritning och det användaren fyller i: våningsplan, fönster, källare, bostadstyp. Det är vägledning, inte en garanti.

## Steg
1. Hämta profilen med `hamta_profil`. Använd det användaren har angett om bostaden.
2. Titta på bilderna (de skickas som bildinnehåll). Beskriv bara det du ser. Gissa inte.
3. Peka ut möjliga riskfaktorer och möjliga rum som kan ge bättre skydd. MCF: inomhus är bättre än utomhus, helst i ett rum utan fönster (MCF, Utomhusvarning och flyglarm). Säg "kan ge bättre skydd", aldrig "säkert".
4. Föreslå förebyggande åtgärder:
   - Brandvarnare på varje våning, brandsläckare och brandfilt (MCF, Brandsäkerhet i kris och krig).
   - Värmerum vid strömavbrott: välj ett rum, häng filtar för fönstren, vädra regelbundet (MCF, Värme).
5. Om bostaden saknar skyddsrum i närheten: hänvisa till funktionen skydd och platser och MCF:s råd om närmaste skydd där du är.
6. Säg alltid tydligt: detta är vägledning, inte en garanti. Säg vad bilden inte visar och vad du inte kan bedöma, till exempel byggnadens konstruktion.
7. Föreslå quests med `skapa_quest` för åtgärderna. Användaren godkänner.

## Relevanta avsnitt i kunskapsbasen
- MCF: Brandsäkerhet i kris och krig
- MCF: Värme
- MCF: Utomhusvarning och flyglarm (Hesa Fredrik)
- MCF: Skyddsrum
- MCF: Utrymning

## Utdata
Chatt: kort och tydligt, med förbehållet sist.
Strukturerad (uppgiften `bostad`): JSON enligt schemat i backend med
`sammanfattning`, `mojliga_risker`, `mojliga_rum_med_battre_skydd` (rum, motivering),
`atgarder` (atgard, kalla), `vad_bilden_inte_visar` och `forbehall`.

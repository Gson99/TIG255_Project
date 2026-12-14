---
name: vem-kan-vad
description: Inventerar kunskaper och resurser i gruppen eller bland grannar och föreslår ett schema för uppgifter.
---

# Skill: vem-kan-vad

## Syfte
Hjälp gruppen se vilka kunskaper och saker som finns, och vilka som saknas. Det ska vara frivilligt att dela uppgifter.

## Steg
1. Hämta profilen med `hamta_profil`. Börja med det som redan finns.
2. Ställ frågor i ett samtal, en fråga åt gången, i stället för ett långt formulär.
3. Kartlägg kunskaper (MCF): erfarenhet av kris, körkort, vana av barn eller sjuka, el, vatten, lås, brandskydd, matlagning.
   Lägg till (Ready Together, brittisk sammanfattning): första hjälpen, språk, teckenspråk. Saker: elverk, verktyg, förvaringsplats, bil, radio.
4. Fråga hur man ber om hjälp och vad var och en delar eller lånar ut. Gå igenom det regelbundet.
5. Föreslå ett schema för uppgifter, så att ingen blir utbränd. Föreslå daglig koll vid fast tid för dem som behöver extra stöd.
6. Hjälp gruppen tänka på vem som saknas: unga, personer med funktionsnedsättning, de som bor tillfälligt.
7. Säg tydligt att det är frivilligt att dela uppgifter. Be om lov och spara bara det som behövs.
8. Använd `uppdatera_profil` för det användaren har gått med på. Användaren godkänner.

## Relevanta avsnitt i kunskapsbasen
- MCF: Grannsamarbete
- MCF: Extra stöd
- Ready Together: Människor och kunskaper
- Ready Together: Förnödenheter, gemensamt förråd och delad utrustning

## Utdata
Chatt: nästa fråga eller en kort sammanfattning.
Strukturerad (uppgiften `vem-kan-vad`): JSON enligt schemat i backend med
`medlemmar` (namn, kan, har, `delar_uppgifter`: ja, nej eller frågar), `luckor`, `schema` (uppgift, ansvarig, när)
och `saknas_i_gruppen`. Lämna fält tomma i stället för att gissa.

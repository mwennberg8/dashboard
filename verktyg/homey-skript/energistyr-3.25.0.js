// energistyr-3.16.0.js
// VERKSTÄLLAREN för energin på Homey Pro i Gottskär. Körs var 1:e minut som
// HomeyScript från advanced flowet "Energi · styrning (kod)" (förut "Batteri ·
// inbokad start (kod)", samma flöde, samma id). Ersätter battboka 1.4.0.
//
// TVÅ DELAR:
//   1. Husbatteriets bokningar (oförändrat från battboka 1.4.0):
//      battladd_start → ladda max, battladd_spara → spara, battladd_stopp →
//      normal drift.
//   2. BILEN (ny i 2.0.0). Laddboxen styrs varje minut i tur och ordning:
//        manuell  – du har startat laddningen själv (dashboarden, bilen,
//                   laddboxen). Rörs inte, utom säkringsvakten.
//        billig   – planen (energiplan, skrivs av laddregeln) säger att timmen
//                   är billig: full ström på tre faser, så mycket säkringen tål.
//                   Husbatteriet sätts i spara under tiden, så det inte laddar
//                   ur i bilen.
//        sol      – solöverskottet som blir över när husbatteriet fått sitt:
//                   3 faser 6–16 A (4,1–11 kW). INTE en fas: se 2.1.0.
//        vänta    – annars pausas laddningen (sessionen behålls).
//      SÄKRINGSVAKTEN gäller alltid: ingen fas över 23 A (huvudsäkring 25 A;
//      gränsen ställs i dashboarden sedan 3.12.0, Logic-variabeln sakring_max_a),
//      mätt med Pulse. Bilens ström sänks först; under 6 A pausas den.
//
// TURORDNINGEN PÅ SOLÖVERSKOTTET (mitt val, säg till om den ska ändras):
//   poolvärmen (dess egen automatik, v12) → husbatteriet (upp till 5 kW tills
//   95 %) → bilen. Poolautomatiken räknar batteriets solladdning som ledigt
//   överskott och går därmed före batteriet; bilen tar det som blir över.
//
// MANUELL LADDNING upptäcks på två sätt: dashboarden skriver billadd_manuell
// (tidsstämpel) när du trycker Ladda, och en laddning som återupptas utan att
// den här koden gjort det räknas som manuell tills bilen kopplas ur.
//
// SLÄPPT: "Laddbox start"-flödet satte 6 A på tre faser vid varje laddstart och
// krockade med styrningen — det stängs av när den här versionen läggs in.
//
// 2.1.0 — RÄTTAT MOT DET SOM ÄR VERIFIERAT PÅ LADDBOXEN (EVN22B):
//   * EN FAS FINNS INTE. Firmware ignorerar numberPhases=1 tyst (verifierat två
//     gånger, fyra metoder) — 2.0.0 trodde att 1,4–3,7 kW gick. Golvet är
//     6 A × 3 faser ≈ 3,8–4,1 kW. Under golvet bär husbatteriet skillnaden en
//     stund (BUFFERT_W), annars väntar bilen.
//   * PAUS MED 0 A FUNGERAR INTE — firmware ignorerar limit=0 tyst. Det enda
//     verifierade stoppet är fjärrstopp (stop_transaction). "Vänta" stoppar
//     därför transaktionen, och en ny start är fjärrstart (start_transaction).
//     Fjärrstarten är INTE verifierad på anläggningen: verkställaren kontrollerar
//     tre minuter efter varje start att bilen faktiskt drar ström, och loggar
//     annars "start utan effekt".
//   * Svaret på ett kommando är inget kvitto — strömmen kontrolleras mot
//     laddboxens uppmätta fasström, aldrig mot set_current-värdet.
//
// 2.2.0 — HUSBATTERIETS LÄGE OCH VÄRDEN UR MODBUS:
//   * SPARA = storagecontrolmode 4 OCH storagedefaultmode 1. 2.1.0 tittade bara
//     på 4 och trodde att batteriet redan sparade. 2026-10-09 stod växelriktaren
//     på 4/7 (fjärrstyrd egenförbrukning) — då sattes aldrig spara, och batteriet
//     laddade ur 5 kW i bilen under en billig timme. Nu jämförs båda registren.
//   * Står läget fel under en billig timme (någon annan har ställt om, eller
//     flödet gick inte fram) skickas spara igen, högst var 5:e minut.
//   * Batteriets effekt och laddnivå läses ur Modbus. Husbatteri-enheten fastnade
//     2026-10-09 (0 W "idle" medan Modbus laddade 5 003 W) och dess measure_power
//     är ett belopp utan tecken, så urladdning drogs aldrig av från överskottet.
//     Effekt = measure_power.batt_charge − measure_power.batt_discharge (båda ≥ 0
//     i Insights 2–9 okt), + = laddar. Husbatteri-enheten används bara om Modbus
//     saknar värdena, och då med tecknet ur battery_charging_state.
//   * Vem som ställde växelriktaren på 4/7 vet jag inte — inget av flödena gör det.
//
// 2.3.0 — BOKAD START OCH LADDSTRÖM FRÅN DASHBOARDEN (v705):
//   * billadd_bokad (ms): när tiden nåtts och bilen är inkopplad startas
//     laddningen och räknas som manuell i 18 h — samma sak som "Ladda nu".
//     Bokningen nollställs. Är bilen inte inkopplad väntar bokningen, högst
//     6 h (FOR_SENT_MS), sedan stryks den.
//   * billadd_strom (A, 6–16): strömmen vid manuell och bokad laddning.
//     0 eller saknas = ingen egen gräns (som förut). Säkringsvakten går före.
//   * Starten är samma fjärrstart (start_transaction) som solstarten, med
//     samma kvitto efter tre minuter. Den är fortfarande inte verifierad.
//
// 2.4.0 — STARTEN GÅR SAMMA VÄG SOM "LADDA NU":
//   * 2026-10-09 bokades start till ca 23–24, men laddningen kom aldrig igång.
//     Kl. 01:26 startade Markus den med dashboardens "Ladda nu" — och den gick
//     direkt. "Ladda nu" sätter capabilityn evcharger_charging = true;
//     verkställaren använde fjärrstartskortet start_transaction, som aldrig
//     verifierats. Laddboxen stod då i OCPP-läget "Finishing" efter förra
//     fjärrstoppet. Om kortet avvisas där vet jag inte — skriptloggen från
//     natten har jag inte sett. Nu startar verkställaren som "Ladda nu" (den
//     väg som bevisligen fungerade), och kortet är reserv.
//   * Kvittot efter tre minuter: drar bilen ingen ström provas den andra vägen
//     en gång. Går ingen av dem loggas VARNING med båda försöken.
//
// 2.5.0 — LADDA MAX SKRIVS INTE LÄNGRE ÖVER AV BILENS SPARA:
//   * 2026-10-10 10:38 tryckte Markus Ladda max medan bilen laddade billigt.
//     Batteriet laddade 5 kW i ca tre minuter och stod sedan i spara. Det var
//     verkställaren: 2.2.0 skickar spara igen (högst var 5:e minut) så fort
//     läget inte är spara under en billig billaddning — och räknade Ladda max
//     (4/3) som "fel läge". Mitt fel i 2.2.0: spärren var tänkt mot 4/7, men
//     slog mot allt utom 4/1. (08:51 samma dag bröts en laddning som pågått
//     sedan 07:15 — troligen samma väg, inte verifierat.)
//   * Nu: står växelriktaren i ladda (4/3) skickas varken bilens spara eller
//     spara igen. Ladda max laddar inte ur i bilen — den laddar batteriet —
//     så bilens krav är uppfyllt. När Ladda max upphör tar spara över igen
//     inom fem minuter om timmen fortfarande är billig.
//
// 3.0.0 — AUTOMATIKEN AVSTÄNGD (Markus beslut 2026-10-10):
//   * Bilen styrs inte längre efter pris eller sol: inga billiga timmar, ingen
//     sol-laddning, ingen paus, och husbatteriet sätts aldrig i spara för
//     bilens skull. Laddregeln (planeraren) är avstängd i samma veva.
//   * KVAR, eftersom det är dina egna kommandon och måste köras i Homey:
//       - batteribokningarna battladd_start/spara/stopp (Ladda max med tid,
//         och dashboardens Spara-knapp som sparar till nästa dyra period),
//       - bokad billaddning och vald laddström (billadd_bokad/billadd_strom).
//   * KVAR som skydd: säkringsvakten (ingen fas över 23 A). Den sänker bilens
//     ström eller stoppar laddningen om huvudsäkringen annars kan lösa ut.
//   * Stod batteriet i spara för bilens skull när 3.0.0 lades in släpps det
//     (normal drift) — men bara om ingen bokning finns.
//
// 3.1.0 — LADDA MAX SLUTAR NÄR BATTERIET ÄR FULLT, PÅ DEN FÄRSKASTE LADDNIVÅN:
//   * Flödet "Batteri · fullt → normal drift" startade på Modbus laddnivå > 99 %
//     och krävde att växelriktaren LÄSTES som 4/3. 2026-10-11 stod Modbus still:
//     laddnivån låg på 85 % i över en timme medan Husbatteri (SolarEdge-molnet)
//     visade 100 %, och läget lästes som 4/0 medan batteriet laddade 5 kW från
//     nätet. Flödet kunde alltså varken starta i tid eller lita på villkoret.
//   * Nu: laddnivån tas från den källa – Modbus eller Husbatteri – vars värde
//     senast ÄNDRADES (samma princip som dashboarden v712). Ändringarna ses av
//     skriptet självt, en gång i minuten, och sparas i global (es_soc). Har
//     ingen ändring setts ännu måste BÅDA vara ≥ 99 %.
//   * Att Ladda max är på läses inte ur registret utan ur Logic-variabeln
//     battladd_max (1 = på). Batteriflödena sätter den själva: ladda max → 1,
//     spara, normal drift och sol-lägena → 0. Den är därför rätt oavsett
//     varifrån Ladda max startades. Variabeln skapas här om den saknas.
//   * Fullt (≥ 99 %) och battladd_max = 1 → normal drift, battladd_max = 0,
//     push och tidslinje – samma text som det gamla flödet, som stängs av.
//
// 3.2.0 — FULLT UNDER BILLIG TID: SPARA TILL DEN DYRA PERIODEN (Markus 2026-10-17):
//   * Förut gick ett fullt batteri i Ladda max direkt till normal drift och
//     började täcka huset – mitt i en billig natt. Nu: finns ett stopp
//     (battladd_stopp) framåt i tiden går batteriet i SPARA (4/1, ingen
//     urladdning) i stället, och det befintliga stoppet slår om till normal
//     drift när den dyra perioden börjar.
//   * Stoppet skrivs av dashboarden när Ladda max startas eller bokas där
//     (början på nästa dyra period, samma beräkning som Spara-knappen). Ladda
//     max som startas på annat sätt har inget stopp och går till normal drift
//     som förut.
//   * Säkerhet: ett stopp mer än SPARA_MAX_MS bort räknas inte – då normal
//     drift. Batteriet ska aldrig bli stående i spara på en gammal bokning.
//
// 3.3.0 — SÄKRINGSVAKTEN STARTAR OM BILEN (Markus 2026-10-18):
//   * Natten 17–18 okt: bokad laddning 19:45, Ladda max på husbatteriet 22:15.
//     L2 nådde ~23 A och vakten pausade bilen 22:42 (62 %). L2 sjönk sedan till
//     ~14–15 A, men ingenting startade om bilen. Morgonen 18 okt: Markus startade
//     07:07, en last i köket tog L2 till 23,3 A 07:12–07:16, vakten sänkte 10 → 6 A
//     och pausade 07:15. Lasten försvann 07:17 – bilen stod still ändå.
//   * Mitt fel i 3.0.0: pausen var ett enkelriktat stopp. Nu, efter en paus som
//     vakten själv gjort: när utrymmet räcker till OMSTART_A (8 A, 2 A över
//     golvet) OMSTART_MIN minuter i rad startas bilen igen, på den ström som får
//     plats (högst vald laddström). Pausas den igen inom 15 min efter en omstart
//     fördubblas väntetiden (3 → 6 → 12 → 24 → 30 min), så ett hus som ligger
//     precis på gränsen inte startar och stoppar varje minut.
//   * Har vakten SÄNKT strömmen höjs den tillbaka mot vald laddström (billadd_strom,
//     annars 16 A) när utrymmet finns – i steg om minst 2 A, sänkning direkt.
//   * Ingen omstart om du själv stoppat (Stoppa i dashboarden), om bilen kopplats
//     ur, eller efter OMSTART_MAX omstarter i samma laddning.
//   * Pausgränsen är OFÖRÄNDRAD (fasen över 23 A så att mindre än 6 A blir kvar).
//     Att tåla korta toppar är ett separat beslut som Markus inte tagit.
//   * Varje paus och omstart loggas med högsta fasström och utrymme.
//
// 3.4.0 — SPARA HÅLLER BARA I 6 TIMMAR (Markus 2026-10-18):
//   * 18 okt: spara skickades 03:47 (fullt efter Ladda max, stopp 15:00). 09:49
//     – 6 h 02 min senare – stod växelriktaren i 4/7 och laddade ur 3,1 kW.
//     Inget av flödena skriver 7.
//   * Orsaken står i Modbus-appens källkod (drivers/invertorwithbatt/device.ts):
//     varje skrivning av storagedefaultmode sätter Remote Control Command
//     Timeout (0xE00B) till 21 600 s. När den går ut faller växelriktaren
//     tillbaka på sitt eget standardläge (0xE00A), som appen aldrig skriver –
//     här 7 = egenförbrukning. Appens "storagedefaultmode" är i själva verket
//     kommandoläget 0xE00D. Alla fjärrlägen (spara 4/1, ladda max 4/3) gäller
//     alltså högst 6 h efter senaste skrivningen.
//   * SPARAVAKTEN: så länge ett stopp (battladd_stopp) ligger framåt och
//     växelriktaren står i spara skickas spara igen var FORNYA_MS (5 h; 1 h från 3.5.0) räknat
//     från senaste kända spara-kommandot (es_sparaAt, sätts nu varje gång
//     energistyr startar spara-flödet). Okänd start (spara från dashboarden
//     eller appen) → förnyas efter 10 min, sedan var 5:e timme.
//   * Har spara redan fallit till 4/annat (t.ex. Homey var nere) och spara var
//     det som gällde, skickas spara igen direkt – högst 3 gånger med 5 min
//     mellanrum, sedan push + tidslinje en gång.
//   * Väljer någon något annat (normal drift, ladda max) släpper vakten. Inget
//     stopp framåt → vakten gör ingenting (spara ska aldrig bli kvar för evigt).
//   * Ladda max förnyas inte här: laddvakten kör flödet igen om 4/3 försvinner.
//
// 3.4.1 — SPARA SOM ALDRIG GICK FRAM (Markus 2026-10-18 11:14):
//   * Spara startades 10:45 (av mig, via flödet – inte via energistyr). Registret
//     stod kvar på 4/7. Urladdningen som upphörde 10:46 var bilen (C40 klar,
//     förbrukningen 8,6 → 2,4 kW), inte spara. När EX40 kopplades in 11:06 laddade
//     batteriet ur igen. 3.4.0 rörde inget: vakten skickar bara om när den sett
//     spara eller själv skickat det, och här hade den gjort ingetdera.
//   * Nu: stopp framåt + Ladda max inte på (battladd_max ≠ 1) = spara ska gälla
//     – samma regel som dashboardens lås. Står växelriktaren då i 4/annat skickas
//     spara igen, vem som än startade det och oavsett varför det föll bort
//     (6 h-gränsen eller ett Modbus-kommando som gick förlorat). Högst 3 försök
//     med 5 min mellanrum. Push bara om batteriet då faktiskt laddar ur –
//     Modbus-appens register kan stå still (11:17 gick spara fram enligt
//     Husbatteri och nätet, medan registret visade 7 och 5 000 W laddning).
//     Annars förnyas spara var 5:e timme som vanligt.
//   * Ladda max på (battladd_max = 1) eller en bokad start framåt rörs inte – där
//     är det laddvakten respektive bokningen som gäller.
//
// 3.5.0 — SPARA SOM INTE GICK FRAM, OCH PÅFYLLNING (Markus 2026-10-19):
//   * Natten 18–19 okt: Ladda max 22:45, fullt 02:37 → spara-flödet körde
//     (battladd_max → 0). 04:45 – exakt 6 h efter Ladda max-skrivningen – föll
//     växelriktaren till egenförbrukning och laddade ur ca 2,8 kW (Husbatteri
//     100 → 94 %, nätimporten 0). Spara-skrivningen 02:37 hade alltså aldrig
//     nollställt 6-timmarsklockan. 05:10 skickade 3.4.1 spara igen – men först
//     när Modbus-registren hunnit ikapp (de låg ca 25 min efter).
//   * Vakten trodde att 4/3 betydde "Ladda max, någon har valt" och rörde
//     ingenting. Men Ladda max sätter alltid battladd_max = 1 (alla flöden),
//     så 4/3 med battladd_max = 0 och stopp framåt betyder att spara INTE gick
//     fram. Behandlas nu som 4/7: spara skickas igen (5 min mellan, 3 försök).
//   * FÖRNYA VARJE TIMME (förut var 5:e). En skrivning kostar ingenting, och
//     ett kommando som tappats syns då inom en timme i stället för efter sex.
//   * BEKRÄFTELSE: spara från fullt-läget eller en bokning skrivs en gång till
//     efter 2 min (es_sparaBekr).
//   * NÄTET SOM VITTNE, inte bara Modbus: ska spara gälla och huset tar mindre
//     än NAT_TOM_W från nätet utan sol (Pulse, solpanelerna) NAT_TOM_MIN
//     minuter i rad, är det batteriet som bär huset – spara skickas igen även
//     om Modbus-registret visar 4/1. Natten 19 okt drog huset 2,5 kW; under
//     150 W utan sol har jag inte sett. Ett falskt larm här skickar bara spara
//     en gång till.
//   * PÅFYLLNING: har batteriet tappat minst PAFYLL_TAPP procentenheter från
//     högsta nivån under sparandet, är elen billig nu (Elpris under 55 % av
//     dagens spann, samma gräns som dashboardens dyra perioder) och hinner det
//     fyllas före stoppet, startas Ladda max. Fullt → spara till stoppet som
//     vanligt. Högst PAFYLL_MAX gånger per stopp.
//
// 3.6.0 — ALLT HÄNGER PÅ ENHETEN AUTOMATIK (Markus 2026-11-03):
//   * Enheten Automatik (virtuell, på/av) är huvudbrytaren för automatiken. Är den
//     AV gör energistyr bara två saker:
//       - säkringsvakten för bilen (sänker strömmen, pausar och startar om) –
//         den skyddar huvudsäkringen och ska aldrig kunna stängas av,
//       - ett Ladda max som du startat själv avslutas vid fullt med normal
//         drift (aldrig spara – inget förnyar spara när Automatik är av).
//     Bokningarna (battladd_start/spara/stopp), sparavakten, påfyllningen och
//     bokad billaddning körs inte.
//   * NÄR AUTO SLÅS AV (en gång): bokningarna och battladd_plan töms,
//     battladd_max = 0, och står växelriktaren i fjärrstyrning (läge 4) går den
//     till normal drift. Push och tidslinje säger vad som gjordes.
//   * NÄR AUTO SLÅS PÅ: tidslinjen säger det. sparaigen (1.3.0) planerar då
//     nästa sparande på samma sätt som efter en dyr period.
//   * Kan enheten inte läsas räknas Automatik som PÅ – en brytare som inte går att
//     läsa ska inte tyst stänga av styrningen. Det loggas.
//   * Bokad billaddning (billadd_bokad) ligger kvar när Automatik är av och startar
//     inte; slås Automatik på inom 6 h efter den bokade tiden startar den då.
//   * 3.6.1 (samma dag): huvudbrytaren är enheten AUTOMATIK (40ec296b…), inte
//     enheten Auto som 3.6.0 läste. Auto rör styrningen inte alls.
//
// 3.7.0 — SPARAVAKTEN LÅTER ETT MANUELLT LADDA MAX VARA (Markus 2026-11-05):
//   * Förut räknades varje 4/3 med battladd_max = 0 och ett stopp framåt som
//     "spara gick inte fram", och spara skickades igen inom 5 min. Ett Ladda max
//     som startats utanför Homeys flöden (växelriktaren, SolarEdge-appen, ett
//     enhetskort) sätter inte battladd_max och skrevs därför över – det var ett
//     av skälen till att manuella kommandon inte höll.
//   * Nu: går registren ÖVER till 4/3 från ett annat läge, och har energistyr inte
//     själv skickat spara de senaste SV_EGET_MS (10 min), räknas det som ditt val.
//     Sparavakten (och 2-minutersbekräftelsen) rör det inte så länge 4/3 står
//     kvar. Släpper läget – t.ex. växelriktarens 6 h-gräns – gäller spara igen.
//   * 4/3 som står kvar OAVBRUTET efter ett spara-kommando (3.5.0-fallet) räknas
//     fortfarande som att spara inte gick fram.
//   * Första gången ett manuellt Ladda max ses skrivs det i loggen och tidslinjen.
//   * En bokning som löser ut (battladd_spara, sparaigens plan) skickar spara
//     som förut – den är också ditt val, gjort i förväg.
//
// 3.8.0 — SPARAVAKTEN FÖRNYAR INTE SPARA ÖVER LADDA MAX (Markus 2026-11-06):
//   * 5 nov 21:00 startade energistyr den bokade laddningen (battladd_max → 1).
//     21:02 förnyade sparavakten spara – en timme efter förra spara 20:02 – och
//     spara-flödet skrev över Ladda max (battladd_max → 0). Modbus-registren
//     visade fortfarande 4/1 (de släpar upp till ~25 min), och vaktens gren för
//     "står i spara" frågade aldrig om Ladda max var på.
//   * Nu: står registren i spara men battladd_max = 1, eller ligger en bokad
//     start (battladd_start) inom START_SNART_MS (10 min) framåt eller har
//     precis lösts ut, förnyas spara inte. Vakten behåller sitt minne; när
//     Ladda max syns i registren (4/3) släpper den som förut.
//
// 3.9.0 — EFTER GENOMGÅNGEN 2026-11-06 (Markus: "fixa allt"):
//   * SÄKRINGSVAKTEN SKICKAR STOPP IGEN. Förut skickades fjärrstoppet bara när
//     läget gick över till "vänta". Kastade stop_transaction fel (timeout) eller
//     tog laddboxen inte emot det, laddade bilen vidare på full ström och inget
//     nytt stopp skickades – fasen kunde ligga kvar över säkringen. Nu: laddar
//     bilen fortfarande EFTER_EGET_MS (3 min) efter en säkringspaus, och
//     säkringen tål den fortfarande inte, skickas stoppet igen.
//   * LADDA MAX FRÅN HOMEY RÄKNAS INTE SOM MANUELLT. 3.7.0 räknade varje
//     övergång till 4/3 som ett Ladda max startat utanför Homey – även bokade,
//     påfyllning och dashboardens (battladd_max = 1). Flaggan stod kvar så länge
//     registren visade 4/3 och stängde då av spara-igen-skyddet från 3.5.0 efter
//     fullt (samma läge som natten 18–19 okt). Nu gäller manuellt bara när
//     battladd_max inte är 1.
//
// 3.10.0 — LÄGSTA PRIS STOPPAR VID NÄSTA DYRA PERIOD (Markus 2026-11-11):
//   * "Ladda nu" och bokning med klockslag eller timer laddar tills bilen är
//     full, oavsett elpris (som förut – inget här stoppar dem).
//   * En bokning med "Lägsta pris" märks av dashboarden (billadd_typ = 'pris').
//     När den startar räknas nästa dyra period ut ur tibber_pris – samma regel
//     som sparaigen: varje dygn för sig, dyrt = minst 55 % av dygnets spann.
//     När perioden börjar stoppas laddningen (fjärrstopp) och läget går
//     tillbaka till ingen automatik. Finns inga priser framåt laddar bilen
//     vidare; tiden räknas om varje minut tills den går att räkna.
//   * Laddar bilen fortfarande EFTER_EGET_MS efter prisstoppet skickas stoppet
//     igen (högst PRIS_IGEN gånger inom PRIS_VAKT_MS) i stället för att räknas
//     som en manuell start. "Ladda nu" efter stoppet gäller som vanligt.
//   * Styrningens text (energi_bil) säger "lägsta pris, stoppar HH:MM".
//
// 3.11.0 — TIDSLINJEN (Markus 2026-11-11): varje batterikommando (starta) sparas med
//   sitt skäl i global es_hand_energistyr, som skriptet "Energi · tidslinje" visar i
//   dashboarden. Inget i styrningen ändras.
//
// 3.12.0 — SÄKRINGSVAKTENS GRÄNS GÅR ATT STÄLLA (Markus 2026-11-14): Logic-
//   variabeln sakring_max_a (A per fas) ersätter de fasta 23 A. Saknas den eller
//   ligger utanför 10–35 A gäller 23 A som förut. Dashboarden skriver den under
//   Inställningar → Energi. Inget annat i styrningen ändras.
//
// 3.13.0 — FÖRDRÖJNING (Markus 2026-11-14): en fas får ligga upp till
//   sakring_tol_a ampere över gränsen i högst sakring_tol_min minuter innan
//   vakten sänker bilens ström eller pausar – så att fasbalanseringen hinner
//   verka. Över gränsen + toleransen, eller efter fördröjningen, gör vakten som
//   förut. 0 (eller saknad variabel) = ingen fördröjning, som innan. Toleransen
//   gäller bara när strömmen ska SÄNKAS; höjning och omstart sker bara under
//   själva gränsen. Båda ställs i dashboarden.
//
// 3.14.0 — AVISERING (Markus 2026-11-14): när säkringsvakten sänker bilens
//   ström eller pausar laddningen skickas en push till alla och en avisering i
//   Homey, med högsta fasen och gränsen. Högst en per SAK_PUSH_MS (15 min), men
//   en paus aviseras alltid om den förra aviseringen bara gällde en sänkning.
//   Inget i styrningen ändras.
//
// 3.16.0 — HÖJNING EFTER SÄNKNING UTAN PENDLING (Markus 2026-11-15): strömmen
//   gick ner när säkringen var hårt belastad men sällan upp igen. Höjningen
//   räknas nu på den HÖGSTA övriga lasten (fasen minus bilen) de senaste
//   HOJ_MIN minuterna, till gränsen minus HOJ_MARG_A (1 A), och tidigast
//   HOJ_MIN minuter efter senaste sänkningen. Sänks strömmen igen inom
//   HOJ_ATER_MS efter en höjning dubblas väntan (högst HOJ_TAK_MIN); efter en
//   lugn timme är den HOJ_MIN igen. Sänkningen är oförändrad (direkt, eller
//   efter fördröjningen från 3.13.0). Höjningen syns i tidslinjen.
//
// 3.17.0 — STRÖMMEN SKICKAS IGEN NÄR LADDBOXEN INTE FÖLJER (Markus 2026-11-21):
//   bilen laddade 6,4 kW (9,3 A) medan styrningen stod på 6–8 A. Insights visade
//   att laddboxen erbjöd 16 A efter varje omstart av laddningen: strömmen
//   skickades före starten och gällde inte den nya laddsessionen. Och eftersom
//   strömmen bara skickades när värdet ÄNDRADES fick boxen aldrig veta igen.
//   Nu, efter beslutet varje minut:
//     * har vi startat laddningen och bilen nu laddar skickas strömmen igen,
//       en gång,
//     * drar bilen mer än KVITTO_A över vald ström i KVITTO_MS efter senaste
//       kommandot skickas strömmen igen, högst KVITTO_MAX gånger i rad.
//   Beslutet om VILKEN ström är oförändrat.
//
// 3.18.0 — ALDRIG ÖVER DIN STRÖMGRÄNS (Markus 2026-11-21): popupen visade 7 A
//   (billadd_strom) men bilen fick 9 A. Säkringsvaktens "sänkning" gick till
//   säkringens utrymme (9 A) utan att se din gräns – när boxen gav 16 A efter en
//   omstart blev en sänkning från 9,3 A till 9 A i själva verket en HÖJNING från
//   dina 7 A. Nu:
//     * sänkningen går till det lägsta av utrymmet och din gräns,
//     * står strömmen över din gräns (du sänkte den medan bilen laddar, eller
//       vakten satte mer) sänks den direkt till gränsen.
//
// 3.19.0 — BOKAD SPARA OCH SPARA TILLS VIDARE (Markus 2026-11-21): Spara-
//   knappen i dashboarden kan nu
//     * boka spara från en tid till en tid: battladd_spara = starten (framåt),
//       battladd_stopp = slutet. Sparavakten räknade förut varje stopp framåt
//       som "spara gäller nu" och började direkt – nu väntar den tills
//       battladd_spara har passerat (sparaFram).
//     * spara tills vidare: battladd_stopp = SPARA_TV_MS (år 2100). Ett stopp
//       mer än 36 h bort räknades inte förut; det här värdet räknas, förnyas
//       var 6:e h som vanligt och släpper först när du avbryter (stoppet
//       nollas). Ingen påfyllning från nätet under tills vidare.
//
// 3.20.0 — STRÖMMEN NÅR BOXEN ÄVEN NÄR DEN REDAN "STÅR RÄTT" (Markus
//   2026-11-22): natten 21–22 nov stod laddboxens set_current på 11 A men den
//   erbjöd 16 A (offered_current) och bilen drog 13,5 A per fas, efter varje
//   start och omstart. L2 har ~10 A annan last, så 24–25 A på L2 och vakten
//   pausade sex gånger. Kvittot (3.17.0) skickade 11 A igen, men boxen gör
//   ingenting åt ett värde som inte ändrats – byten till ETT ANNAT värde tog
//   varje gång (00:45, 01:30, 01:55). Nu knuffas strömmen: först 1 A under
//   (1 A över vid 6 A), tre sekunder, sedan rätt värde. Säkringsvakten gör
//   samma sak direkt när bilen drar mer än vald ström och sänkningen inte
//   ändrar något, i stället för att vänta två minuter på kvittot.
//
// 3.21.0 — OMSTART MED MINDRE UTRYMME (Markus 2026-11-22): kl 04–05 natten
//   till 22 nov laddade husbatteriet från nätet (~6,5 A per fas) och L2 hade
//   ~11 A annan last – 7–8 A ledigt för bilen. Omstart krävde 8 A i tre minuter,
//   så bilen stod i stort sett stilla en timme, och de två omstarterna på 8 A
//   pausades direkt av värmepumparnas toppar. Nu räcker 7 A (bilens minsta 6 A
//   + 1 A), och omstarten sker på ledigt minus OMSTART_MARG_A (1 A), lägst 6 A.
//   Bilen och batteriet kan alltså ladda samtidigt; bilen får det som blir över.
//
// OTESTAT PÅ ANLÄGGNINGEN: att HomeyScript kan köra laddboxens åtgärdskort via
// runFlowCardAction. Koden provar två adressformer och loggar vilken som
// fungerade.

'use strict';

// 3.22.0 — INGEN AVISERING FRÅN SÄKRINGSVAKTEN (Markus 2026-11-28): pushen och
//   Homey-aviseringen när vakten sänker strömmen eller pausar laddningen är
//   borttagna – det räcker att det syns i dashboarden (tidslinjen). Inget i
//   styrningen ändras.
// 3.23.0 — BILEN FÖRST, BATTERIVAKTEN (Markus 2026-11-29): bilen stoppades i
//   stället för att få ladda medan husbatteriet laddade max från nätet. L2 har
//   ~16–17 A annan last (L1/L3 ~4–6 A); batteriet lägger ~7 A på varje fas, så
//   bilens minsta 6 A fick inte plats.
//   * BATTERIVAKTEN: står batteriet i Ladda max (4/3) sänks dess laddeffekt
//     (kortet "Set Charge power to", 0–5 000 W i steg) så att den värsta fasen
//     ryms under säkringsgränsen minus BV_MARG_A. Vill bilen ladda (laddar,
//     Ladda nu, bokad start eller väntar på omstart) får bilen sin ström först
//     – vald laddström eller 16 A, så mycket faserna tål – och batteriet det
//     som blir över. Sänks direkt, höjs när utrymmet funnits BV_HOJ_MIN minuter.
//     Får bilen inte plats ens utan batteriet får batteriet utrymmet tills dess.
//     Samma vakt skyddar säkringen när bara batteriet laddar (topparna på L2).
//   * När Ladda max upphör sätts laddeffekten tillbaka till 5 kW (spara 4/7
//     följer samma gräns för solladdningen).
//   * FÖRDRÖJD START: Ladda nu eller en bokad start medan batteriet sänks väntar
//     en minut, så att fasen hinner gå ner; sedan startas bilen på den ström som
//     får plats. Dashboarden (v945) startar inte själv när batteriet laddar max
//     utan låter energistyr göra det.
//   * battladd_grans = {w, skal, at} för dashboarden när laddeffekten är sänkt.
// 3.24.0 — MJUKSTART FÖR LADDA MAX (Markus 2026-11-29 21:31): Auto slogs på medan
//   bilen laddade; batteriplanen startade Ladda max och flödet satte 5 kW direkt.
//   L2 gick till 33 A i ~40 s innan batterivakten (en gång i minuten) pausade
//   batteriet. Nu sätter flödet "Batteri · ladda max" 1 kW (BV_START) och
//   vakten höjer till det faserna tål efter BV_HOJ_MIN minuter.
//   * Laddgränsen återställs till 5 kW först när batteriet stått utanför Ladda
//     max BV_UTE_MIN varv i rad (registren släpar efter ett nytt Ladda max), och
//     även när den står lägre utan att vakten själv satt den (mjukstarten).
// 3.25.0 — LADDA MAX TILL 100 % (Markus 2026-12-06): Ladda max avslutades första
//   gången laddnivån lästes som 99 %. 6 dec visade batteriet 99 % en minut och
//   föll sedan tillbaka till 98 %, där det stod i spara resten av bokningen.
//   * Nu avslutas Ladda max vid FULLT_SOC = 100 %, eller när laddningen själv
//     stannat: minst STILLA_SOC (99 %) och under STILLA_W i STILLA_MS (kyla,
//     BMS). Den regeln gäller inte medan batterivakten har sänkt laddeffekten
//     eller mjukstarten pågår – då är låg effekt avsiktlig.
//   * Styr batteriplanen just nu (battplan.styr, färsk) låter fullt-stoppet den
//     sköta slutet, så att de två inte skickar spara och normal drift samtidigt.
//     Planen (1.3.3) laddar själv till 100 % och går sedan till spara.
const VERSION = '3.25.0';
const VAR_START = 'battladd_start';
const VAR_SPARA = 'battladd_spara';
const VAR_STOPP = 'battladd_stopp';
const VAR_PLAN = 'energiplan';
const VAR_MANUELL = 'billadd_manuell';
const VAR_BOKAD = 'billadd_bokad';      // 2.3.0: bokad start (ms)
const VAR_STROM = 'billadd_strom';      // 2.3.0: laddström vid manuell/bokad (A)
const VAR_BOKTYP = 'billadd_typ';       // 3.10.0: 'pris' = bokad med Lägsta pris (dashboarden)
const PRIS_VAKT_MS = 15 * 60000;        // 3.10.0: så länge efter prisstoppet räknas laddning som "stoppet tog inte"
const PRIS_IGEN = 2;                    // …och så många gånger skickas stoppet igen
const VAR_MAX = 'battladd_max';         // 3.1.0: 1 = Ladda max på (sätts av batteriflödena)
const FULLT_SOC = 100;                  // 3.1.0 (99), 3.25.0: så här fullt avslutar Ladda max
const STILLA_SOC = 99;                  // 3.25.0: …eller när laddningen stannat här:
const STILLA_W = 300;                   //   laddar under så här mycket
const STILLA_MS = 10 * 60000;           //   så här länge
const SPARA_TV_MS = 4102444800000;       // 3.19.0: 2100-01-01 = spara tills vidare
const SPARA_MAX_MS = 36 * 3600000;      // 3.2.0: längsta sparande efter fullt (mitt val)
const MANUELL_MS = 18 * 3600000;        // samma som dashboardens "Ladda nu"
const FLOW_PA = '565bae12-d675-4bc6-93b4-d3a03edc7af2';     // Batteri · ladda max 5000 W
const FLOW_SPARA = '9d41e63b-eec8-4673-a304-f74521f356b0';  // Batteri · spara (ingen urladdning)
const FLOW_NORMAL = '0e9598ed-9c6b-4a94-9869-5c3d5c69bb39'; // Batteri · normal drift (egenkonsumtion)
const MODBUS = '438aa2c6-7413-4b1e-9e9a-ec66ed54baff';
const LADDBOX = '760b8980-64e5-4321-a03c-8f15cf7864bc';     // OCPP Laddbox
const PULSE = 'b72898a2-1222-456a-877b-018918f9dd34';
const HUSBATT = '331c4824-2fc0-4ebb-90e3-2c6591bba254';
const FLOW_REGEL = 'a9625e19-ad11-47b9-8e92-159418b64f42';  // laddregeln (planeraren)
const AUTO = '40ec296b-6e13-4abc-998b-e2242ba23f6e';        // 3.6.0: enheten Automatik – huvudbrytaren
const VAR_SI_PLAN = 'battladd_plan';                         // 3.6.0: sparaigens väntande plan

/* BILENS PARAMETRAR. Säkringen 25 A per fas är Markus uppgift; 23 A ger 2 A
   marginal. Övriga gränser är mina val, inte uppmätta. */
const SAK_A_STD = 23;            // högsta tillåtna fasström (Pulse) om inget annat är ställt
const VAR_SAK = 'sakring_max_a'; // 3.12.0: ställs i dashboarden
let SAK_A = SAK_A_STD;           // 3.12.0: sätts av kor() varje minut
/* 3.12.0: gränsen ur variabeln, eller standard om den saknas eller är orimlig. */
function sakGrans(v) { const n = Number(v); return (Number.isFinite(n) && n >= 10 && n <= 35) ? Math.floor(n) : SAK_A_STD; }
/* 3.13.0: tillfällig överskridning (A) och hur länge den tillåts (min). */
const VAR_TOL_A = 'sakring_tol_a', VAR_TOL_MIN = 'sakring_tol_min';
let TOL_A = 0, TOL_MS = 0;
const SAK_PUSH_MS = 15 * 60000;   // 3.14.0: högst en avisering så här ofta
function tolA(v) { const n = Number(v); return (Number.isFinite(n) && n > 0 && n <= 5) ? Math.round(n * 10) / 10 : 0; }
function tolMin(v) { const n = Number(v); return (Number.isFinite(n) && n > 0 && n <= 30) ? Math.round(n) : 0; }
const MIN_A = 6;                 // laddboxens/standardens minsta ström
const MAX_A = 16;                // laddboxens högsta
const V = 230;
const BIL_MIN_W = 1000;          // laddar på riktigt
/* Golvet: 6 A på tre faser. 3 × 230 × 6 = 4 140 W i teorin, 3,8 kW uppmätt. */
const GOLV_W = 3 * V * MIN_A;
/* Under golvet får husbatteriet bära upp till 1,5 kW (mitt val). Det händer
   bara när batteriet är över BATT_FORST_SOC — under det tar batteriet själv de
   första 5 kW av solen, och bilen får ingen sol att buffra. */
const BUFFERT_W = 1500;
const SOL_START_W = GOLV_W;      // ledigt överskott för att börja sol-ladda…
const SOL_START_MIN = 3;         // …så här många minuter i rad
const SOL_STOPP_W = GOLV_W - BUFFERT_W; // under det (batteriet bär resten)…
const SOL_STOPP_MIN = 5;         // …så här länge → paus
const BATT_FORST_SOC = 95;       // under det får husbatteriet överskottet först
const BATT_LADD_W = 5000;
const PLAN_MAX_ALDER = 3 * 3600000;
const EFTER_EGET_MS = 3 * 60000; // efter eget kommando: mätningen hinner ikapp
/* 3.3.0: omstart efter säkringspaus. Gränserna är mina val, inte uppmätta. */
const OMSTART_A = 7;             // utrymme som krävs för omstart (golvet + 1 A; 3.21.0, förut 8)
const OMSTART_MARG_A = 1;        // 3.21.0: omstart på ledigt minus så här mycket (lägst MIN_A)
const OMSTART_MIN = 3;           // …så här många minuter i rad
const OMSTART_TAK_MIN = 30;      // längsta väntan efter upprepade pauser
const OMSTART_ATER_MS = 15 * 60000; // paus inom så här lång tid efter omstart → längre väntan
const OMSTART_MAX = 12;          // högst så här många omstarter per laddning
const HOJ_STEG_A = 2;            // höj strömmen bara i steg om minst 2 A
/* 3.16.0: höjning efter säkringssänkning – mina val, inte uppmätta. */
const HOJ_MARG_A = 1;            // höj bara upp till gränsen minus så här mycket
const HOJ_MIN = 5;               // minuter med utrymme (och sedan sänkningen) innan höjning
const HOJ_TAK_MIN = 30;          // längsta väntan efter upprepade sänkningar
const HOJ_ATER_MS = 15 * 60000;  // sänkning så här snart efter en höjning → dubbel väntan
/* 3.23.0: BATTERIVAKTEN – mina val, inte uppmätta. */
const BV_STEG = [0, 100, 250, 500, 1000, 1500, 2000, 2500, 3000, 4000, 5000];   // laddgränser som kortet erbjuder (W)
const BV_MAX = 5000;              // Ladda max-flödets laddeffekt
const BV_FAS_W = 3 * 230;         // W per ampere och fas – batteriet laddar lika på tre faser
const BV_MARG_A = 1;              // marginal under säkringsgränsen
const BV_HOJ_MIN = 3;             // minuter med utrymme innan laddeffekten höjs
const BV_START = 1000;            // 3.24.0: Ladda max-flödet startar på så här mycket
const BV_UTE_MIN = 2;             // 3.24.0: varv utanför Ladda max innan 5 kW återställs
const START_VANT_MS = 30 * 60000; // längsta väntan på en uppskjuten start
const VAR_BV = 'battladd_grans';  // dashboarden: {w, skal, at} när laddeffekten är sänkt
const KVITTO_A = 1;              // 3.17.0: bilen drar så här mycket mer än vald ström …
const KVITTO_MS = 2 * 60000;     // … så här länge efter senaste kommandot → skicka igen
const KVITTO_MAX = 5;            // högst så många omsändningar i rad
const KNUFF_MS = 3000;           // 3.20.0: väntan mellan knuffen och rätt värde
/* 3.20.0: strömmen som "knuffar" boxen – ett annat värde än a, åt det säkra hållet. */
function knuffA(a) { return a > MIN_A ? a - 1 : a + 1; }
const HOJ_LUGN_MS = 60 * 60000;  // ingen sänkning på så länge → väntan tillbaka till HOJ_MIN
/* 3.4.0: sparavakten (Modbus-appens fjärrkommandon gäller 6 h). */
const FORNYA_MS = 1 * 3600000;       // 3.5.0: förnya spara varje timme (förut 5 h)
const FORNYA_OKAND_MS = 10 * 60000;  // okänd start: första förnyelsen efter 10 min
const FORNYA_IGEN_MS = 5 * 60000;    // spara fallit bort: nytt försök tidigast efter 5 min
const FORNYA_MAX = 3;                // …högst så många, sedan larm
/* 3.5.0. Gränserna är mina val, inte uppmätta. */
const BEKR_MS = 2 * 60000;           // spara skrivs en gång till efter 2 min
const NAT_TOM_W = 150;               // nätimport under detta…
const SOL_NATT_W = 200;              // …utan sol…
const NAT_TOM_MIN = 2;               // …så här många minuter i rad = batteriet bär huset
const PAFYLL_TAPP = 3;               // procentenheter under högsta nivån i sparandet
const PAFYLL_MAX = 2;                // påfyllningar per stopp
const PAFYLL_MARG_MS = 15 * 60000;   // marginal före stoppet
const BATT_KWH = 24.3;               // Modbus batterymaxcap
const BILLIG_FRAC = 0.55;            // som dashboardens SPARA_DYR_FRAC
const SOLPANEL = 'b47e45d7-9485-4eea-af9c-23e852b843d8';
/* 3.7.0: 4/3 som dyker upp så här länge efter vårt eget spara räknas inte som manuellt. */
const SV_EGET_MS = 10 * 60000;
/* 3.8.0: ingen förnyelse av spara så här nära en bokad laddstart. */
const START_SNART_MS = 10 * 60000;

// Hur länge efter den bokade tiden en start fortfarande får lösa ut, om
// skriptet varit avstängt eller Homey omstartad. Sex timmar: en nattbokning ska
// inte plötsligt starta mitt på dagen efter en lång nedtid.
const FOR_SENT_MS = 6 * 60 * 60 * 1000;

/* Ren funktion för starten: 'starta', 'vanta', 'for-sent' eller 'ingen'. */
function beslut(varde, nuMs) {
  const v = Number(varde);
  if (!Number.isFinite(v) || v <= 0) return 'ingen';
  if (nuMs < v) return 'vanta';
  if (nuMs - v > FOR_SENT_MS) return 'for-sent';
  return 'starta';
}

/* Ren funktion för spara och stopp: 'ingen', 'vanta' eller 'nu'. Ett passerat
   spara eller stopp verkställs även sent — stoppet avgör när fönstret är slut. */
function beslutTid(varde, nuMs) {
  const v = Number(varde);
  if (!Number.isFinite(v) || v <= 0) return 'ingen';
  if (nuMs < v) return 'vanta';
  return 'nu';
}


/* ===== 3.10.0: NÄSTA DYRA PERIOD (som sparaigen 1.5.0+) — rena funktioner ===== */
function esSvDag(ms) {
  const q = {};
  for (const p of new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ms))) q[p.type] = p.value;
  return { y: +q.year, m: +q.month, d: +q.day };
}
function esSvKlMs(y, m, d, h) {
  const off = (ms) => {
    const q = {};
    for (const p of new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms))) q[p.type] = p.value;
    return Date.UTC(+q.year, +q.month - 1, +q.day, +q.hour, +q.minute, +q.second) - Math.floor(ms / 1000) * 1000;
  };
  const vagg = Date.UTC(y, m - 1, d, h, 0, 0);
  return vagg - off(vagg - off(vagg));
}
function esKl(ms) {
  const p = {};
  for (const q of new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms))) p[q.type] = q.value;
  return p.hour + ':' + p.minute;
}
/* Timpriser idag och imorgon ur tibber_pris ({d:{'YYYY-MM-DD':[…]}}), kvartar
   slås ihop till timmedel. Varje timme får t.dyr efter sitt eget dygns gräns. */
function esPrisTimmar(prisJ, nu) {
  if (!prisJ || typeof prisJ !== 'object' || !prisJ.d) return [];
  const d0 = esSvDag(nu), d1 = esSvDag(esSvKlMs(d0.y, d0.m, d0.d, 12) + 24 * 3600000);
  const nyck = (d) => d.y + '-' + String(d.m).padStart(2, '0') + '-' + String(d.d).padStart(2, '0');
  const ut = [];
  [d0, d1].forEach((d) => {
    const rad = prisJ.d[nyck(d)];
    if (!Array.isArray(rad)) return;
    const steg = rad.length > 48 ? 0.25 : 1, sum = {}, n = {};
    const mid = esSvKlMs(d.y, d.m, d.d, 0), antal = Math.round(rad.length * steg);
    rad.forEach((v, i) => {
      if (typeof v !== 'number' || !Number.isFinite(v)) return;
      const h = Math.floor(i * steg); if (h >= antal || h > 24) return;
      sum[h] = (sum[h] || 0) + v; n[h] = (n[h] || 0) + 1;
    });
    const tim = [];
    for (let h = 0; h < 25; h++) if (n[h]) { const t0 = mid + h * 3600000; tim.push({ t0, t1: t0 + 3600000, kr: sum[h] / n[h] }); }
    if (!tim.length) return;
    const lo = Math.min(...tim.map((t) => t.kr)), hi = Math.max(...tim.map((t) => t.kr));
    const gr = (hi - lo > 0.05) ? lo + (hi - lo) * BILLIG_FRAC : null;
    tim.forEach((t) => { t.dyr = gr != null && t.kr >= gr; ut.push(t); });
  });
  return ut.sort((a, b) => a.t0 - b.t0);
}
/* Början på nästa dyra period efter nu: står vi i en dyr timme räknas först
   den till slut (då är det ju inte "nästa"). 0 = ingen i sikte (för få
   priser, platta dygn eller mer än 36 h bort). */
function nastaDyrMs(prisJ, nu) {
  const fr = esPrisTimmar(prisJ, nu).filter((t) => t.t1 > nu);
  let i = 0; while (i < fr.length && fr[i].dyr) i++;
  while (i < fr.length && !fr[i].dyr) i++;
  if (i >= fr.length) return 0;
  const t = Math.max(fr[i].t0, nu);
  return t - nu <= SPARA_MAX_MS ? t : 0;
}

/* ===== BILEN — rena funktioner, testade i t_es.js ===== */

/* 3.14.0: ska säkringsvaktens ingrepp aviseras nu? fore = {at, vad} från förra. */
function sakPushNu(fore, vad, nu) {
  if (!fore || !Number.isFinite(Number(fore.at))) return true;
  if (nu - Number(fore.at) >= SAK_PUSH_MS) return true;
  return vad === 'paus' && fore.vad !== 'paus';
}

/* Hur mycket ström laddboxen får ge per fas utan att någon fas går över SAK_A.
   fasMaxA = högsta fasströmmen enligt Pulse (inklusive bilen), bilA = bilens
   egen ström per fas just nu. */
function sakringsTak(fasMaxA, bilA, grans) {
  if (!Number.isFinite(fasMaxA)) return MAX_A;           // ingen mätning: laddboxens egen gräns
  return Math.floor((grans || SAK_A) - (fasMaxA - (Number(bilA) || 0)));
}

/* Ström för ett givet överskott — alltid tre faser (en fas fungerar inte på
   den här laddboxen). Under golvet: 6 A, och husbatteriet bär skillnaden. */
function solStrom(tillgW) {
  const amps = Math.max(MIN_A, Math.min(MAX_A, Math.floor(tillgW / (3 * V))));
  return { amps, faser: '3' };
}

/* Beslutet för en minut. x = mätningar, st = tillståndet från förra minuten.
   Returnerar { st, gor: [...], lage, skal }. gor innehåller
   {typ:'strom', amps, faser}, {typ:'paus'}, {typ:'start'}, {typ:'battSpara'},
   {typ:'battNormal'}, {typ:'fraga'} (laddregeln ska räkna om). */
/* 3.17.0: KVITTOT. Efter beslutet: skicka strömmen igen när laddboxen inte
   följer den (ny laddsession efter en start, eller ett kommando som inte tog).
   Ändrar aldrig vilken ström som gäller – bara att den faktiskt når boxen. */
/* 3.23.0: BATTERIVAKTEN – ren funktion. x = { lageNu, battW (batteriets
   laddeffekt, W), laddset (växelriktarens laddgräns, W), fasMaxA, bilA,
   laddar, bilVill, bilMal }. st = { satt (W eller null = ingen sänkning), rum }.
   Returnerar { st, gor (W att skicka eller null), skal, sanker, fasMaxA }:
   fasMaxA är högsta fasen som den blir när batteriet följt gränsen – bilens
   beslut i samma minut räknar med den. */
function bvSteg(w) { let s = 0; for (const t of BV_STEG) if (t <= w + 1) s = t; return s; }
function battVakt(x, st0) {
  const st = Object.assign({ satt: null, rum: [], skal: '' }, st0 || {});
  const battA = Math.max(0, Number(x.battW) || 0) / BV_FAS_W;
  const tom = { st, gor: null, skal: '', sanker: false, fasMaxA: x.fasMaxA };
  if (x.lageNu !== 'ladda') {
    st.rum = []; st.ute = (st.ute || 0) + 1;
    /* 3.24.0: mjukstarten (eller vår sänkning) ligger kvar – 5 kW igen, men först
       efter BV_UTE_MIN varv: precis efter ett nytt Ladda max visar registren
       ofta det gamla läget medan gränsen redan är 1 kW. */
    const lag = st.satt != null || (Number.isFinite(Number(x.laddset)) && Number(x.laddset) < BV_MAX - 50);
    if (lag && st.ute >= BV_UTE_MIN) { st.satt = null; st.skal = ''; return Object.assign(tom, { gor: BV_MAX, skal: 'laddeffekten tillbaka till 5 kW (inte längre Ladda max)' }); }
    return tom;
  }
  st.ute = 0;
  if (!Number.isFinite(x.fasMaxA)) return tom;
  const bilA = x.laddar ? (Number(x.bilA) || 0) : 0;
  const annan = Math.max(0, x.fasMaxA - bilA - battA);   // värsta fasen utan bil och batteri
  /* Bilen först: den får sin ström om den alls får plats (6 A när den laddar,
     omstartens 7 A när den väntar). Annars får batteriet utrymmet så länge. */
  let bilRes = 0;
  if (x.bilVill) {
    const fri = SAK_A - annan, krav = x.laddar ? MIN_A : OMSTART_A;
    if (fri >= krav) bilRes = Math.min(x.bilMal || MAX_A, fri);
  }
  const rumW = Math.max(0, Math.min(BV_MAX, (SAK_A - BV_MARG_A - annan - bilRes) * BV_FAS_W));
  st.rum = (st.rum || []).concat([Math.round(rumW)]).slice(-BV_HOJ_MIN);
  const avl = Number(x.laddset);
  const nu0 = st.satt != null ? st.satt : (Number.isFinite(avl) && avl > 0 ? Math.min(avl, BV_MAX) : BV_MAX);
  let mal = nu0;
  if (rumW < nu0 - 1) mal = bvSteg(rumW);
  else if (st.rum.length >= BV_HOJ_MIN) { const h = bvSteg(Math.min(...st.rum)); if (h > nu0) mal = h; }
  const skal = bilRes > 0 ? 'bilen går först' : 'säkringen';
  const battAny = Math.min(battA, mal / BV_FAS_W);
  /* Skickas: ett nytt värde, eller vårt står inte i växelriktaren (Ladda max-flödet satte 5 kW igen). */
  let gor = null;
  if (mal !== nu0) gor = mal;
  else if (st.satt != null && Number.isFinite(avl) && Math.abs(avl - st.satt) > 50) gor = st.satt;
  st.satt = mal >= BV_MAX ? null : mal;
  st.skal = st.satt != null ? skal : '';
  const kw = (w) => String(Math.round(w / 100) / 10).replace('.', ',') + ' kW';
  return { st, gor, sanker: mal < nu0 && battA - battAny >= 0.5, fasMaxA: x.fasMaxA - battA + battAny, rumW,
    skal: gor == null ? '' : (mal >= BV_MAX ? 'laddeffekten tillbaka till 5 kW' : 'laddeffekten ' + (mal < nu0 ? 'sänkt' : (mal > nu0 ? 'höjd' : 'skickad igen')) + (mal === 0 ? ' till 0 (pausad)' : ' till ' + kw(mal)) + ' – ' + skal) };
}

function bilBeslut(x, st0) {
  const r = bilBeslutKarna(x, st0);
  const st = r.st, nu = x.nu, har = (typ) => r.gor.some((a) => a.typ === typ);
  if (har('start')) { st.efterStart = true; return r; }
  if (har('paus') || !x.inkopplad) { st.efterStart = false; st.kvitto = 0; return r; }
  if (!x.laddar || st.amps == null || har('strom')) { if (har('strom') && !r.knuff) st.kvitto = 0; return r; }
  /* 3.20.0: knuffen först – samma värde igen gör boxen ingenting åt. */
  const skicka = (varfor) => {
    r.gor.push({ typ: 'strom', amps: knuffA(st.amps), faser: st.faser || '3', igen: 'knuff', knuff: true });
    r.gor.push({ typ: 'strom', amps: st.amps, faser: st.faser || '3', igen: varfor });
    st.egetAt = nu; st.kvittoAt = nu; };
  if (st.efterStart) { st.efterStart = false; skicka('efter start'); return r; }
  if (!(Number(x.bilA) > st.amps + KVITTO_A)) { st.kvitto = 0; return r; }
  if (nu - (st.egetAt || 0) < KVITTO_MS || nu - (st.kvittoAt || 0) < KVITTO_MS) return r;
  if ((st.kvitto || 0) >= KVITTO_MAX) return r;
  st.kvitto = (st.kvitto || 0) + 1;
  skicka('boxen ger ' + x.bilA + ' A');
  return r;
}
function bilBeslutKarna(x, st0) {
  const st = Object.assign({ lage: 'ingen', amps: null, faser: null, fasAt: 0, solOk: 0, solDalig: 0,
    pausadAt: 0, egetAt: 0, startAt: 0, manuell: false, spara: false, manVarde: 0,
    sakPaus: false, sakOk: 0, sakKrav: OMSTART_MIN, omstartAt: 0, omstarter: 0, sakHoj: false,
    annan: [], sankAt: 0, hojAt: 0, hojKrav: HOJ_MIN,
    prisBokad: false, prisStopp: 0, prisStoppAt: 0, prisIgen: 0, startVantar: 0 }, st0 || {});
  const gor = [];
  const nu = x.nu;
  const ut = (lage, skal) => { st.lage = lage; return { st, gor, lage, skal, knuff: knuffad }; };

  /* Urkopplad: allt nollställs. Satte vi husbatteriet i spara släpps det. */
  if (!x.inkopplad) {
    if (st.spara) gor.push({ typ: 'battNormal' });
    return { st: { lage: 'ingen', manVarde: st.manVarde }, gor, lage: 'ingen', skal: 'ingen bil' };
  }

  const tak = sakringsTak(x.fasMaxA, x.laddar ? x.bilA : 0);
  /* 3.13.0: TOLERANSEN. takVakt avgör om strömmen ska sänkas: under en
     pågående överskridning som är liten nog och ännu inte varat TOL_MS räknas
     gränsen som SAK_A + TOL_A. Sänkningen görs ändå till tak (själva gränsen). */
  let takVakt = tak;
  if (Number.isFinite(x.fasMaxA) && x.fasMaxA > SAK_A) {
    if (!st.overAt) st.overAt = nu;
    if (TOL_A > 0 && TOL_MS > 0 && x.fasMaxA <= SAK_A + TOL_A && nu - st.overAt < TOL_MS)
      takVakt = sakringsTak(x.fasMaxA, x.laddar ? x.bilA : 0, SAK_A + TOL_A);
  } else st.overAt = 0;
  /* 3.16.0: övrig last på den värsta fasen (fasen minus bilen), en per minut. */
  if (x.laddar && Number.isFinite(x.fasMaxA)) st.annan = (st.annan || []).concat([Math.round((x.fasMaxA - (Number(x.bilA) || 0)) * 10) / 10]).slice(-HOJ_TAK_MIN);
  else if (!x.laddar) st.annan = [];
  const sankt = () => {
    if (st.hojAt && nu - st.hojAt < HOJ_ATER_MS) st.hojKrav = Math.min(HOJ_TAK_MIN, (st.hojKrav || HOJ_MIN) * 2);
    st.sankAt = nu;
  };
  /* 3.20.0: sänkningen ändrar inget (vi står redan på det värdet) men bilen
     drar mer – boxen har inte tagit emot det. Knuffa direkt. */
  let knuffad = false;
  const tvinga = (amps, faser) => {
    if (st.amps !== amps || !(Number(x.bilA) > amps + KVITTO_A)) return false;
    if ((st.kvitto || 0) >= KVITTO_MAX || nu - (st.kvittoAt || 0) < KVITTO_MS) return false;   // boxen hinner svara
    gor.push({ typ: 'strom', amps: knuffA(amps), faser: faser || '3', igen: 'knuff', knuff: true });
    gor.push({ typ: 'strom', amps, faser: faser || '3', igen: 'boxen ger ' + x.bilA + ' A' });
    st.kvitto = (st.kvitto || 0) + 1; st.kvittoAt = nu; st.egetAt = nu; knuffad = true;
    return true;
  };
  const sattStrom = (amps, faser) => {
    if (st.amps !== amps || st.faser !== faser) {
      gor.push({ typ: 'strom', amps, faser });
      if (st.faser && st.faser !== faser) st.fasAt = nu;
      if (!st.faser) st.fasAt = nu;
      st.amps = amps; st.faser = faser; st.egetAt = nu;
    }
  };
  /* Starta (återuppta) — men inte varje minut: en full bil drar inget och
     ser ut som "laddar inte". Högst var 15:e minut i samma läge. */
  const startOm = (lage) => {
    if (x.laddar) return;
    if (st.lage !== lage || nu - (st.startAt || 0) > 15 * 60000) { gor.push({ typ: 'start' }); st.startAt = nu; st.egetAt = nu; }
  };
  /* Paus skickas EN gång när läget blir vänta. Laddar bilen ändå tre minuter
     senare har någon startat den — då är det manuellt (se ovan), inte ett fel
     att rätta genom att pausa om och om igen. */
  const fasTxt = Number.isFinite(x.fasMaxA) ? ' (högsta fas ' + (Math.round(x.fasMaxA * 10) / 10) + ' A, utrymme ' + tak + ' A)' : '';
  const pausa = (varfor, sak) => {
    /* 3.9.0: säkringspaus som inte tog – laddar bilen fortfarande efter
       EFTER_EGET_MS skickas stoppet igen. */
    const igen = sak && x.laddar && nu - (st.egetAt || 0) >= EFTER_EGET_MS;
    if (st.lage !== 'vänta' || igen) { gor.push({ typ: 'paus' }); st.egetAt = nu; }
    st.pausadAt = nu; st.amps = null;
    /* 3.3.0: vaktens egen paus kommer ihåg att den ska startas om. Pausas bilen
       igen strax efter en omstart fördubblas väntetiden. */
    if (sak) {
      gor.push({ typ: 'sakLarm', vad: 'paus', fas: x.fasMaxA });   // 3.14.0
      sankt();   // 3.16.0
      st.sakPaus = true; st.sakOk = 0;
      if (st.omstartAt && nu - st.omstartAt < OMSTART_ATER_MS) st.sakKrav = Math.min(OMSTART_TAK_MIN, (st.sakKrav || OMSTART_MIN) * 2);
      varfor += fasTxt;
    }
    if (st.spara) { gor.push({ typ: 'battNormal' }); st.spara = false; }
    return ut('vänta', varfor);
  };

  /* MANUELL. Dashboardens knapp skriver billadd_manuell. Ett nytt värde som
     ligger i det förflutna (Stoppa) häver det manuella läget. En laddning som
     kommit igång utan oss efter att vi pausat räknas också som manuell. */
  if (x.manVarde !== st.manVarde) {
    st.manVarde = x.manVarde;
    st.manuell = x.manVarde > nu;
    /* 3.3.0: ny knapptryckning (Ladda nu eller Stoppa) – vaktens minne nollställs. */
    st.sakPaus = false; st.sakOk = 0; st.sakKrav = OMSTART_MIN; st.omstarter = 0; st.sakHoj = false;
    /* 3.10.0: …och prisläget (en bokad start sätter det igen nedan). */
    st.prisBokad = false; st.prisStopp = 0; st.prisStoppAt = 0; st.prisIgen = 0;
    /* 3.23.0: Ladda nu – startas här om bilen inte redan laddar (dashboarden startar inte själv när batteriet laddar max). */
    st.startVantar = (x.manVarde > nu && !x.laddar) ? nu : 0;
  }
  /* 3.3.0: laddar bilen igen utan vår omstart (du, bilen, appen) är pausen över. */
  if (x.laddar && st.sakPaus && nu - (st.egetAt || 0) > EFTER_EGET_MS) { st.sakPaus = false; st.sakOk = 0; }
  /* 3.3.0: OMSTART efter vaktens paus. Returnerar ett resultat, eller null om
     inget ska göras här. mal = strömmen bilen ska ha (vald eller 16 A). */
  const omstart = (lage, mal) => {
    if (!st.sakPaus || x.laddar) return null;
    if ((st.omstarter || 0) >= OMSTART_MAX) {
      st.sakPaus = false;
      return ut(lage, 'säkringsvakten – ' + OMSTART_MAX + ' omstarter, startar inte fler (starta själv)');
    }
    st.sakOk = tak >= OMSTART_A ? (st.sakOk || 0) + 1 : 0;
    const krav = st.sakKrav || OMSTART_MIN;
    if (st.sakOk < krav) { st.lage = 'vänta'; return { st, gor, lage: 'vänta', skal: 'säkringsvakten – väntar på utrymme, ' + tak + ' A (' + st.sakOk + '/' + krav + ' min)' + fasTxt }; }
    const a = Math.max(MIN_A, Math.min(mal, tak - OMSTART_MARG_A));   // 3.21.0: 1 A marginal
    st.amps = null; sattStrom(a, '3');
    gor.push({ typ: 'start' }); st.startAt = nu; st.egetAt = nu;
    st.sakPaus = false; st.sakOk = 0; st.omstartAt = nu; st.omstarter = (st.omstarter || 0) + 1;
    st.sakHoj = a < mal;
    return ut(lage, 'säkringsvakten – omstart ' + st.omstarter + ' på ' + a + ' A' + fasTxt);
  };
  /* 3.3.0: höj tillbaka mot mal efter en sänkning. Sänker direkt, höjer i steg.
     3.16.0: efter en säkringssänkning (sakHoj) höjs bara när utrymmet varit
     stabilt i st.hojKrav minuter, till gränsen minus HOJ_MARG_A. */
  const hoj = (mal) => {
    if (!st.sakHoj) {
      const a1 = Math.min(mal, tak);
      if (a1 < MIN_A || st.amps === a1) return false;
      if (st.amps != null && a1 > st.amps && a1 < mal && a1 - st.amps < HOJ_STEG_A) return false;
      sattStrom(a1, '3');
      return true;
    }
    if (st.sankAt && nu - st.sankAt > HOJ_LUGN_MS) st.hojKrav = HOJ_MIN;
    const krav = st.hojKrav || HOJ_MIN, h = st.annan || [];
    if (h.length < krav || nu - (st.sankAt || 0) < krav * 60000) return false;
    const topp = Math.max(...h.slice(-krav));
    const a1 = Math.min(mal, Math.floor(SAK_A - HOJ_MARG_A - topp));
    if (a1 < MIN_A || st.amps == null || a1 <= st.amps) return false;
    if (a1 < mal && a1 - st.amps < HOJ_STEG_A) return false;
    sattStrom(a1, '3'); st.hojAt = nu;
    if (a1 >= mal) st.sakHoj = false;
    return 'höjd';
  };
  /* 2.3.0: bokad start = manuell från och med nu. 3.10.0: med Lägsta pris
     stoppas den när nästa dyra period börjar. */
  if (x.bokadNu) {
    st.manuell = true;
    st.prisBokad = !!x.bokadPris; st.prisStopp = st.prisBokad ? (Number(x.nastaDyr) || 0) : 0;
    st.prisStoppAt = 0; st.prisIgen = 0;
  }
  /* 3.10.0: strax efter prisstoppet är en laddning som pågår stoppet som inte
     tog – inte en manuell start. */
  const efterPris = st.prisStoppAt && nu - st.prisStoppAt < PRIS_VAKT_MS;
  if (!st.manuell && !efterPris && st.lage === 'vänta' && x.laddar && x.bilW >= BIL_MIN_W && nu - (st.egetAt || 0) > EFTER_EGET_MS) {
    st.manuell = true;
  }
  if (st.manuell && st.prisBokad) {
    if (!st.prisStopp && x.nastaDyr) st.prisStopp = Number(x.nastaDyr);
    if (st.prisStopp && nu >= st.prisStopp) {
      const kl0 = esKl(st.prisStopp);
      st.manuell = false; st.prisBokad = false; st.prisStopp = 0; st.prisStoppAt = nu; st.prisIgen = 0;
      if (x.laddar) return pausa('lägsta pris – dyr period från ' + kl0 + ', laddningen stoppad');
      return ut('av', 'lägsta pris – dyr period från ' + kl0 + ', ingen laddning');
    }
  }
  if (st.manuell) {
    /* 3.10.0: tillägg i texten när laddningen är bokad med Lägsta pris. */
    const pt = st.prisBokad ? (st.prisStopp ? ' · lägsta pris, stoppar ' + esKl(st.prisStopp) : ' · lägsta pris, ingen dyr period i sikte') : '';
    const utM = (lage, skal) => ut(lage, skal + pt);
    if (st.spara) { gor.push({ typ: 'battNormal' }); st.spara = false; }
    /* 2.3.0: önskad ström (billadd_strom), aldrig över säkringstaket. */
    const egen = (x.manStrom >= MIN_A && x.manStrom <= MAX_A) ? x.manStrom : 0;
    if (x.bokadNu) {
      st.sakPaus = false; st.omstarter = 0; st.sakKrav = OMSTART_MIN; st.sakHoj = false;
      /* 3.23.0: batteriet sänker sin laddning – starta nästa minut, när fasen gått ner. */
      if (x.battSanker) { st.startVantar = nu; return utM('manuell', 'bokad start – väntar en minut medan husbatteriet sänker sin laddning'); }
      if (tak < MIN_A) return pausa('bokad start, men säkringen tål inte mer', true);
      const a0 = Math.min(egen || MAX_A, tak);
      st.amps = null;                       // skicka strömmen även om den "redan" stod så
      sattStrom(a0, '3');
      gor.push({ typ: 'start' }); st.startAt = nu; st.egetAt = nu;
      return utM('manuell', 'bokad start – ' + a0 + ' A, 3 faser');
    }
    /* 3.23.0: UPPSKJUTEN START (Ladda nu, eller bokad start medan batteriet sänktes). */
    if (x.laddar && x.bilW >= BIL_MIN_W) st.startVantar = 0;
    if (st.startVantar && !x.laddar) {
      if (nu - st.startVantar > START_VANT_MS) st.startVantar = 0;
      else if (x.battSanker) return utM('manuell', 'start väntar – husbatteriet sänker sin laddning');
      else if (tak >= MIN_A) {
        const a0 = Math.max(MIN_A, Math.min(egen || MAX_A, tak - OMSTART_MARG_A));
        st.amps = null; sattStrom(a0, '3');
        gor.push({ typ: 'start' }); st.startAt = nu; st.egetAt = nu; st.startVantar = 0;
        st.sakHoj = a0 < (egen || MAX_A);
        return utM('manuell', 'start – ' + a0 + ' A, 3 faser' + fasTxt);
      } else {
        st.startVantar = 0; st.sakPaus = true; st.sakOk = 0;
        return utM('vänta', 'säkringsvakten – väntar på utrymme för start, ' + tak + ' A' + fasTxt);
      }
    }
    /* 3.3.0: vaktens paus – starta om när utrymmet finns. */
    const om = omstart('manuell', egen || MAX_A);
    if (om) return om;
    /* Säkringen gäller ändå. */
    if (x.laddar && x.bilA > takVakt) {
      const ned = Math.min(tak, egen || MAX_A);   // 3.18.0: aldrig över din gräns
      if (tak >= MIN_A && tvinga(ned, st.faser || '3')) return utM('manuell', 'manuell – boxen gav ' + x.bilA + ' A, ' + ned + ' A skickat igen för säkringen' + fasTxt);
      if (tak >= MIN_A) { sattStrom(ned, st.faser || '3'); st.sakHoj = ned < (egen || MAX_A); sankt(); gor.push({ typ: 'sakLarm', vad: 'sänkt', amps: ned, fas: x.fasMaxA }); }
      else return pausa('manuell, men säkringen tål inte mer', true);
      return utM('manuell', 'manuell – strömmen sänkt till ' + ned + ' A för säkringen' + fasTxt);
    }
    /* 3.18.0: strömmen står över din gräns – ner till den direkt. */
    if (x.laddar && egen && st.amps != null && st.amps > egen) {
      const ned = Math.min(egen, tak);
      if (ned >= MIN_A) { sattStrom(ned, st.faser || '3'); st.sakHoj = ned < egen; return utM('manuell', 'manuell – ' + ned + ' A (din gräns ' + egen + ' A)'); }
    }
    /* Vald ström – och 3.3.0: tillbaka upp efter en sänkning. */
    if (x.laddar && (egen || st.sakHoj)) {
      if (hoj(egen || MAX_A) === 'höjd') return utM('manuell', 'säkringsvakten – strömmen höjd till ' + st.amps + ' A' + fasTxt);
      return utM('manuell', 'manuell – ' + (st.amps || Math.min(egen || MAX_A, tak)) + ' A');
    }
    return utM('manuell', 'manuell');
  }

  /* 3.0.0: INGEN AUTOMATIK. Billig timme, sol och vänta är borttagna.
     Satte en tidigare version husbatteriet i spara för bilens skull släpps det. */
  if (st.spara) { gor.push({ typ: 'battNormal' }); st.spara = false; }
  st.solOk = 0; st.solDalig = 0;
  /* 3.3.0: vaktens paus – starta om (laddningen var startad av dig på annat sätt). */
  const egenAv = (x.manStrom >= MIN_A && x.manStrom <= MAX_A) ? x.manStrom : MAX_A;
  const omAv = omstart('av', egenAv);
  if (omAv) return omAv;
  /* 3.10.0: prisstoppet som inte tog – skicka stoppet igen, högst PRIS_IGEN gånger. */
  if (efterPris && x.laddar && x.bilW >= BIL_MIN_W && nu - (st.egetAt || 0) >= EFTER_EGET_MS && (st.prisIgen || 0) < PRIS_IGEN) {
    st.prisIgen = (st.prisIgen || 0) + 1;
    gor.push({ typ: 'paus' }); st.egetAt = nu; st.pausadAt = nu; st.amps = null;
    return ut('vänta', 'lägsta pris – dyr period, stoppet skickat igen (' + st.prisIgen + ')');
  }
  /* Under vakttiden står läget kvar på vänta – efter den räknas en laddning
     som pågår som manuell (någon har startat den), som efter andra pauser. */
  if (efterPris && !(x.laddar && x.bilA > takVakt)) return ut('vänta', x.laddar ? 'lägsta pris – dyr period, väntar på att stoppet tar' : 'lägsta pris – dyr period, stoppad');
  /* Säkringsvakten gäller alltid. */
  if (x.laddar && x.bilA > takVakt) {
    const ned = Math.min(tak, egenAv);   // 3.18.0: aldrig över din gräns
    if (tak >= MIN_A && tvinga(ned, st.faser || '3')) return ut('av', 'säkringsvakten – boxen gav ' + x.bilA + ' A, ' + ned + ' A skickat igen' + fasTxt);
    if (tak >= MIN_A) { sattStrom(ned, st.faser || '3'); st.sakHoj = ned < egenAv; sankt(); gor.push({ typ: 'sakLarm', vad: 'sänkt', amps: ned, fas: x.fasMaxA }); return ut('av', 'säkringsvakten – strömmen sänkt till ' + ned + ' A' + fasTxt); }
    return pausa('säkringen tål inte mer', true);
  }
  if (x.laddar && st.sakHoj && hoj(egenAv) === 'höjd') return ut('av', 'säkringsvakten – strömmen höjd till ' + st.amps + ' A' + fasTxt);
  return ut('av', x.laddar ? 'laddar – ingen automatik' : 'ingen automatik');
}

/* ===== FULLT → NORMAL DRIFT (3.1.0) — ren funktion =====
   x = {nu, socMb, socHb, maxPa}. st = {mb:{v,t}, hb:{v,t}} (förra varvet).
   Ett värde som skiljer sig från förra varvet räknas som ändrat nu. Första
   gången ett värde ses är ändringstiden okänd (0). Vid lika tid (t.ex. ingen
   ändring sedd ännu) gäller den LÄGRE av de två – hellre en minut för sent än
   att stoppa Ladda max på ett gammalt högt värde.
   3.25.0: x.laddW (batteriets laddeffekt, W) och x.strypt (batterivakten eller
   mjukstarten håller nere effekten). st.stilla = sedan när laddningen stått
   still på minst STILLA_SOC; efter STILLA_MS räknas batteriet som fullt.
   Returnerar {st, soc, kalla, normal, stilla}. */
function fulltBeslut(x, st0) {
  const st = { mb: (st0 && st0.mb) || null, hb: (st0 && st0.hb) || null, stilla: (st0 && Number(st0.stilla)) || 0 };
  const noter = (k, v) => {
    if (v == null || !Number.isFinite(Number(v))) return -1;
    const n = Number(v);
    if (!st[k]) { st[k] = { v: n, t: 0 }; return 0; }
    if (st[k].v !== n) { st[k] = { v: n, t: x.nu }; }
    return st[k].t;
  };
  const ta = noter('mb', x.socMb), tb = noter('hb', x.socHb);
  let soc = null, kalla = null;
  if (ta < 0 && tb < 0) { st.stilla = 0; return { st, soc, kalla, normal: false, stilla: false }; }
  if (ta > tb) { soc = Number(x.socMb); kalla = 'Modbus'; }
  else if (tb > ta) { soc = Number(x.socHb); kalla = 'Husbatteri'; }
  else { soc = Math.min(Number(x.socMb), Number(x.socHb)); kalla = 'båda'; }
  if (x.maxPa && !x.strypt && soc >= STILLA_SOC && Number.isFinite(Number(x.laddW)) && Number(x.laddW) < STILLA_W) { if (!st.stilla) st.stilla = x.nu; }
  else st.stilla = 0;
  const stilla = st.stilla > 0 && x.nu - st.stilla >= STILLA_MS;
  return { st, soc, kalla, normal: !!x.maxPa && (soc >= FULLT_SOC || stilla), stilla };
}

/* 3.2.0: vart går ett fullt batteri? 'spara' om stoppet ligger framåt (och inte
   orimligt långt bort), annars 'normal'. Ren funktion. */
function fulltMal(stoppVarde, nu) {
  const v = Number(stoppVarde);
  return sparaGiltig(v, nu) ? 'spara' : 'normal';   // 3.19.0: även tills vidare
}

/* Klockslag i svensk tid. Sandlådan kör i UTC – därför Intl, aldrig getHours. */
/* 3.19.0: ett stopp som gäller spara – inom 36 h, eller tills vidare. */
function sparaGiltig(varde, nu) {
  const v = Number(varde);
  return Number.isFinite(v) && v > nu && (v - nu <= SPARA_MAX_MS || v >= SPARA_TV_MS);
}
function klSv(ms) {
  if (Number(ms) >= SPARA_TV_MS) return 'tills vidare';   // 3.19.0
  const p = {};
  for (const x of new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms))) p[x.type] = x.value;
  return p.hour + ':' + p.minute;
}

async function fulltStopp(arr, nu, auto) {
  const g = (typeof global !== 'undefined' && global && typeof global.get === 'function') ? global : null;
  let vMax = arr.find((y) => y && y.name === VAR_MAX);
  if (!vMax) {
    try { await Homey.logic.createVariable({ variable: { name: VAR_MAX, type: 'number', value: 0 } }); console.log(`energistyr ${VERSION}  skapade ${VAR_MAX}`); } catch (e) {}
    return;
  }
  const cap = async (id) => { try { const d = await Homey.devices.getDevice({ id }); return (d && d.capabilitiesObj) || {}; } catch (e) { return {}; } };
  const v = (c, k) => (c[k] && c[k].value != null ? c[k].value : null);
  const mb = await cap(MODBUS), hb = await cap(HUSBATT);
  const socMb = v(mb, 'measure_battery') != null ? v(mb, 'measure_battery') : v(mb, 'battery');
  let st0 = null;
  try { st0 = g ? JSON.parse(g.get('es_soc') || 'null') : null; } catch (e) {}
  /* 3.25.0: laddeffekten (den högre av Modbus och Husbatteri – båda ska visa stopp)
     och om effekten hålls nere med flit (batterivakten, mjukstarten under 5 kW). */
  const hbW = v(hb, 'battery_charging_state') === 'charging' ? Math.abs(Number(v(hb, 'measure_power'))) || 0 : 0;
  const laddW = Math.max(Number(v(mb, 'measure_power.batt_charge')) || 0, hbW);
  let strypt = Number(v(mb, 'measure_power.chargesetting')) < 4900;
  try { const b = g ? JSON.parse(g.get('es_batt') || 'null') : null; if (b && b.satt != null) strypt = true; } catch (e) {}
  const r = fulltBeslut({ nu, socMb, socHb: v(hb, 'measure_battery'), maxPa: Number(vMax.value) === 1, laddW, strypt }, st0);
  if (g) g.set('es_soc', JSON.stringify(r.st));
  if (!r.normal) return;
  /* 3.25.0: styr batteriplanen just nu sköter den slutet själv (laddar till 100 % → spara). */
  try {
    const bp = JSON.parse((arr.find((y) => y && y.name === 'battplan') || {}).value || 'null');
    if (auto !== false && bp && bp.styr === true && bp.auto === true && nu - Number(bp.at) < 20 * 60000) return;
  } catch (e) {}
  /* Variabeln först: hellre ett missat stopp än ett som upprepas varje minut. */
  try { await Homey.logic.updateVariable({ id: vMax.id, variable: { value: 0 } }); } catch (e) {
    console.log(`energistyr ${VERSION}  fullt: kunde inte nollställa ${VAR_MAX} (${e.message}) – gör inget`); return;
  }
  /* 3.2.0: billig tid kvar och ett stopp framåt → spara till stoppet. */
  const vStopp = arr.find((y) => y && y.name === VAR_STOPP);
  /* 3.6.0: Automatik av → alltid normal drift (inget förnyar spara då). */
  if (auto !== false && fulltMal(vStopp ? vStopp.value : 0, nu) === 'spara') {
    const kl = klSv(Number(vStopp.value));
    await starta(FLOW_SPARA, `fullt (${Math.round(r.soc)} % enligt ${r.kalla}${r.stilla ? ', laddningen stannade' : ''}): spara till ${kl}`);
    if (g) g.set('es_sparaBekr', String(nu + BEKR_MS));   // 3.5.0
    const textS = Number(vStopp.value) >= SPARA_TV_MS ? 'Husbatteriet är fullt. Det sparas tills vidare – tills du avbryter i dashboarden.'
      : `Husbatteriet är fullt. Det sparas till ${kl}, när den dyra perioden börjar – då går det tillbaka till normal drift.`;
    try { await Homey.flow.runFlowCardAction({ id: 'homey:manager:mobile:push_text', args: { user: { id: '__all__', name: 'Alla' }, text: textS } }); } catch (e) { console.log(`energistyr ${VERSION}  push: ${e.message}`); }
    try { await Homey.flow.runFlowCardAction({ id: 'homey:manager:notifications:create_notification', args: { text: `Husbatteriet nådde ${Math.round(r.soc)} % (${r.kalla}) i läget ladda max. Det sparas (ingen urladdning) till ${kl}.` } }); } catch (e) {}
    return;
  }
  await starta(FLOW_NORMAL, `fullt (${Math.round(r.soc)} % enligt ${r.kalla}): normal drift`);
  const text = 'Husbatteriet är fullt. Ladda max är avslutat – tillbaka till normal drift (egenkonsumtion).';
  try { await Homey.flow.runFlowCardAction({ id: 'homey:manager:mobile:push_text', args: { user: { id: '__all__', name: 'Alla' }, text } }); } catch (e) { console.log(`energistyr ${VERSION}  push: ${e.message}`); }
  try { await Homey.flow.runFlowCardAction({ id: 'homey:manager:notifications:create_notification', args: { text: `Husbatteriet nådde ${Math.round(r.soc)} % (${r.kalla}) i läget ladda max. Växelriktaren är återställd till normal drift.` } }); } catch (e) {}
}

/* ===== HUSBATTERIET (2.2.0) — rena funktioner ===== */

/* Växelriktarens läge ur de två registren: 'spara' (4/1), 'ladda' (4/3),
   'fjarr' (4/annat, t.ex. 7 = egenförbrukning), 'normal' (styrning ≠ 4) eller
   null (Modbus svarar inte). */
/* 3.15.0 (Markus 2026-11-15): SPARA ÄR NU 4/7 MED URLADDNING 0 W. 4/1 ("Charge
   excess PV power only") laddade aldrig med solöverskottet – SolarEdges
   "excess" är bara det som en exportgräns skulle strypa. 4/7 (egenförbrukning)
   med urladdningsgränsen ≤ 50 W laddar med överskottet men laddar inte ur.
   4/1 räknas fortfarande som spara (gamla kommandon som ligger kvar). */
function battLage(km, dm, ds) {
  if (km == null) return null;
  if (String(km) !== '4') return 'normal';
  const d = String(dm);
  if (d === '1') return 'spara';
  if (d === '3') return 'ladda';
  if (d === '7' && ds != null && Number.isFinite(Number(ds)) && Number(ds) <= 50) return 'spara';
  return 'fjarr';
}

/* Effekt (+ = laddar) och laddnivå. mb/hb = capabilitiesObj för Modbus och
   Husbatteri-enheten. */
function battVarden(mb, hb) {
  const v = (c, k) => (c && c[k] && c[k].value != null && Number.isFinite(Number(c[k].value)) ? Number(c[k].value) : null);
  let w = null, soc = null, kalla = null;
  const ch = v(mb, 'measure_power.batt_charge'), di = v(mb, 'measure_power.batt_discharge');
  if (ch != null || di != null) {
    w = (ch != null && ch < 0) ? ch : (ch || 0) - Math.abs(di || 0);
    kalla = 'modbus';
  }
  soc = v(mb, 'measure_battery');
  if (soc == null) soc = v(mb, 'battery');
  if (w == null) {
    const hw = v(hb, 'measure_power');
    const st = hb && hb.battery_charging_state ? String(hb.battery_charging_state.value) : '';
    if (hw != null) {
      w = st === 'discharging' ? -Math.abs(hw) : st === 'charging' ? Math.abs(hw) : st === 'idle' ? 0 : null;
      if (w != null) kalla = 'husbatteri';
    }
  }
  if (soc == null) soc = v(hb, 'measure_battery');
  return { w: w == null ? 0 : w, soc: soc == null ? NaN : soc, kalla };
}

/* Ska spara skickas (igen) under en billig timme? Bara om läget inte redan är
   spara, ingen bokning är aktiv, och senaste försöket är minst 5 min gammalt. */
const SPARA_IGEN_MS = 5 * 60000;
function sparaIgen(lageNu, bokat, senast, nu) {
  /* 2.5.0: ladda max (4/3) laddar inte ur i bilen — rörs inte. */
  if (bokat || lageNu === null || lageNu === 'spara' || lageNu === 'ladda') return false;
  return !(nu - (Number(senast) || 0) < SPARA_IGEN_MS);
}

/* ===== SPARAVAKTEN (3.4.0) — ren funktion =====
   x = {nu, lage ('spara'|'ladda'|'fjarr'|'normal'|null), stopp (battladd_stopp),
   senast (es_sparaAt, senaste spara-kommandot från energistyr),
   maxPa (battladd_max = 1: Ladda max ska vara på – då rör vakten inget i 4/annat),
   startFram (en bokad Ladda max-start ligger framåt – samma undantag som
   dashboardens lås), urladdning (batteriet laddar ur > 300 W enligt någon källa)}.
   st = {aktiv, bas, forsok, larm}: aktiv = spara är det som gäller, bas = när
   växelriktarens 6-timmarsklocka senast startades (så gott vi vet).
   3.7.0: st.forra = läget förra minuten, st.manuell = ett 4/3 som dykt upp utan
   oss (manuellt Ladda max) – rörs inte så länge det står kvar.
   Returnerar {st, gor: null | 'fornya' | 'igen' | 'larm', manuellNy}. */
const SV_NOLL = { aktiv: false, bas: 0, forsok: 0, larm: false, natMin: 0, socTopp: 0, forra: null, manuell: false };

/* 3.7.0: är 4/3 ett manuellt val? Ren funktion. Kräver en övergång från ett
   annat känt läge och att vårt senaste spara är minst SV_EGET_MS gammalt. */
function manuellLadda(lage, forra, manuell0, senast, nu) {
  if (lage == null) return !!manuell0;          // Modbus svarar inte – minnet står kvar
  if (lage !== 'ladda') return false;
  if (manuell0) return true;
  if (forra == null || forra === 'ladda') return false;
  const s = Number(senast) || 0;
  if (s && s <= nu && nu - s < SV_EGET_MS) return false;
  return true;
}

function sparaVakt(x, st0) {
  const forra0 = (st0 && st0.forra) || null;
  const man0 = !!(st0 && st0.manuell);
  /* 3.9.0: battladd_max = 1 betyder att Homey själv startade Ladda max. */
  const manuell = !x.maxPa && manuellLadda(x.lage, forra0, man0, x.senast, x.nu);
  const minne = { forra: x.lage == null ? forra0 : x.lage, manuell };
  const manuellNy = manuell && !man0;
  const s = Number(x.stopp);
  /* 3.19.0: tills vidare räknas; ett bokat spara som inte börjat än gör inget. */
  if (!sparaGiltig(s, x.nu) || x.sparaFram) return { st: Object.assign({}, SV_NOLL, minne), gor: null, manuellNy };
  const st = Object.assign({}, SV_NOLL, st0 || {}, minne);
  if (x.lage == null) return { st, gor: null, manuellNy };   // Modbus svarar inte – vänta
  const senast = Number(x.senast) || 0;
  if (senast > st.bas && senast <= x.nu) st.bas = senast;    // vårt eget kommando
  const skaSpara = !x.maxPa && !x.startFram && !manuell;
  /* 3.5.0: nätet som vittne – räknas bara när spara ska gälla. */
  st.natMin = (skaSpara && x.natTomNu) ? (Number(st.natMin) || 0) + 1 : 0;
  const natTom = st.natMin >= NAT_TOM_MIN;
  /* Spara gick inte fram eller har släppt:
       4/7 (6 h-gränsen),
       4/3 utan Ladda max (3.5.0: Ladda max sätter alltid battladd_max = 1, så
           4/3 här är Ladda max-kommandot som spara aldrig ersatte; 3.7.0: utom
           när 4/3 dykt upp av sig självt – då är det manuellt, se ovan),
       4/1 enligt Modbus men batteriet bär huset enligt nätet (3.5.0: registret
           kan ligga 25 min efter). */
  const fel = skaSpara && (x.lage === 'fjarr' || x.lage === 'ladda' || (x.lage === 'spara' && natTom));
  if (fel) {
    st.aktiv = true;
    if (Number.isFinite(x.soc)) st.socTopp = Math.max(Number(st.socTopp) || 0, x.soc);
    if (st.bas && x.nu - st.bas < FORNYA_IGEN_MS) return { st, gor: null, manuellNy };   // nyss skickat
    const varfor = natTom ? 'natet' : x.lage;   // nätet är färskare än registret
    if (st.forsok < FORNYA_MAX) { st.forsok += 1; st.bas = x.nu; return { st, gor: 'igen', varfor, manuellNy }; }
    /* 3.5.0: laddar batteriet ur enligt nätet fortsätter försöken var 5:e min
       (en skrivning kostar inget, urladdningen gör det) – larm en gång. */
    if (natTom) { st.forsok += 1; st.bas = x.nu; if (!st.larm) { st.larm = true; return { st, gor: 'larm', varfor, manuellNy }; } return { st, gor: 'igen', varfor, manuellNy }; }
    /* Registret kan stå still i Modbus-appen (18 okt: "7" och 5 000 W laddning
       medan Husbatteri stod på 0 W och huset tog 600 W från nätet – alltså
       spara). Larm bara om batteriet faktiskt laddar ur. */
    if (!st.larm && (x.urladdning || natTom)) { st.larm = true; return { st, gor: 'larm', manuellNy }; }
    if (x.nu - st.bas >= FORNYA_MS) { st.bas = x.nu; return { st, gor: 'fornya', manuellNy }; }
    return { st, gor: null, manuellNy };
  }
  if (x.lage === 'spara') {
    /* 3.8.0: Ladda max är på (registren har inte hunnit ikapp) eller en bokad
       start är nära – förnya inte, då skrivs laddningen över. */
    if (x.maxPa || x.startSnart) return { st, gor: null, manuellNy };
    if (!natTom) { st.forsok = 0; st.larm = false; }
    if (!st.aktiv) {
      st.aktiv = true;
      /* Okänd eller orimligt gammal start: någon annan skickade spara nyss. */
      if (!st.bas || x.nu - st.bas >= FORNYA_MS) st.bas = x.nu - FORNYA_MS + FORNYA_OKAND_MS;
    }
    if (Number.isFinite(x.soc)) st.socTopp = Math.max(Number(st.socTopp) || 0, x.soc);
    if (x.nu - st.bas >= FORNYA_MS) { st.bas = x.nu; return { st, gor: 'fornya', manuellNy }; }
    return { st, gor: null, manuellNy };
  }
  /* Ladda max (med battladd_max = 1), normal drift, ett fjärrläge med
     Ladda max/bokad start, eller (3.7.0) ett manuellt Ladda max: någon har valt. */
  return { st: Object.assign({}, SV_NOLL, minne), gor: null, manuellNy };
}

/* 3.5.0: laddnivån ur den källa som senast ändrades (es_soc, samma regel som
   fulltBeslut). NaN om ingen finns. */
function socFarsk(stSoc) {
  const a = stSoc && stSoc.mb, b = stSoc && stSoc.hb;
  if (!a && !b) return NaN;
  if (a && !b) return Number(a.v);
  if (b && !a) return Number(b.v);
  if ((a.t || 0) > (b.t || 0)) return Number(a.v);
  if ((b.t || 0) > (a.t || 0)) return Number(b.v);
  return Math.min(Number(a.v), Number(b.v));
}

/* 3.5.0: billig el nu? Elpris i nedre 55 % av dagens spann (Elprislägst –
   Elprishögst, Homeys egna variabler). null = vet inte. */
function billigNuPris(pris, lag, hog) {
  if (pris == null || lag == null || hog == null || pris === '' || lag === '' || hog === '') return null;   // Number(null) = 0 vore "billigt"
  const p = Number(pris), l = Number(lag), h = Number(hog);
  if (![p, l, h].every(Number.isFinite)) return null;
  if (!(h - l > 0.05)) return true;            // platt dygn: ingen dyr period att spara till
  return p < l + (h - l) * BILLIG_FRAC;
}

/* 3.5.0: ska batteriet fyllas på? Ren funktion.
   x = {nu, stopp, soc, socTopp, billig, gjorda} → {fyll:bool, skal} */
function pafyllBeslut(x) {
  const s = Number(x.stopp);
  if (!(Number.isFinite(s) && s > x.nu)) return { fyll: false, skal: 'inget stopp' };
  if (!Number.isFinite(x.soc) || !Number.isFinite(x.socTopp)) return { fyll: false, skal: 'laddnivå saknas' };
  if (x.socTopp - x.soc < PAFYLL_TAPP) return { fyll: false, skal: 'inget tapp' };
  if ((Number(x.gjorda) || 0) >= PAFYLL_MAX) return { fyll: false, skal: 'redan påfyllt' };
  if (x.billig !== true) return { fyll: false, skal: x.billig === false ? 'dyr el' : 'priset okänt' };
  const kwh = (100 - x.soc) / 100 * BATT_KWH;
  const behovMs = kwh / (BATT_LADD_W / 1000) * 1.15 * 3600000;   // 15 % för förluster och avtagande effekt
  if (x.nu + behovMs + PAFYLL_MARG_MS > s) return { fyll: false, skal: 'hinner inte före stoppet' };
  return { fyll: true, skal: `tappat ${Math.round(x.socTopp - x.soc)} %, ca ${Math.round(behovMs / 60000)} min laddning` };
}

async function sparaFornya(arr, nu) {
  const g = (typeof global !== 'undefined' && global && typeof global.get === 'function') ? global : null;
  if (!g) return;
  let mb = {}, hb = {};
  try { const d = await Homey.devices.getDevice({ id: MODBUS }); mb = (d && d.capabilitiesObj) || {}; } catch (e) {}
  try { const d = await Homey.devices.getDevice({ id: HUSBATT }); hb = (d && d.capabilitiesObj) || {}; } catch (e) {}
  const v = (k) => (mb[k] && mb[k].value != null ? mb[k].value : null);
  const hv = (k) => (hb[k] && hb[k].value != null ? hb[k].value : null);
  const urladdning = (Number(v('measure_power.batt_discharge')) > 300)
    || (hv('battery_charging_state') === 'discharging' && Math.abs(Number(hv('measure_power'))) > 300);
  const lageNu = battLage(v('storagecontrolmode'), v('storagedefaultmode'), v('measure_power.dischargesetting'));
  const vStopp = arr.find((y) => y && y.name === VAR_STOPP);
  const vMax = arr.find((y) => y && y.name === VAR_MAX);
  /* 3.5.0: nätet och solen – Pulse är lokal och färsk, Modbus kan ligga efter. */
  let natW = null, solW = null;
  try { const d = await Homey.devices.getDevice({ id: PULSE }); const c = (d && d.capabilitiesObj) || {}; if (c.measure_power && c.measure_power.value != null) natW = Number(c.measure_power.value); } catch (e) {}
  try { const d = await Homey.devices.getDevice({ id: SOLPANEL }); const c = (d && d.capabilitiesObj) || {}; if (c.measure_power && c.measure_power.value != null) solW = Number(c.measure_power.value); } catch (e) {}
  const natTomNu = Number.isFinite(natW) && natW < NAT_TOM_W && !(Number(solW) > SOL_NATT_W);
  let socSt = null; try { socSt = JSON.parse(g.get('es_soc') || 'null'); } catch (e) {}
  const soc = socFarsk(socSt);
  const maxPa = !!vMax && Number(vMax.value) === 1;
  const startFram = (() => { const q = arr.find((y) => y && y.name === VAR_START); return !!q && Number(q.value) > nu; })();
  /* 3.8.0: en bokad start inom 10 min framåt, eller en som löses ut nu. */
  const startSnart = (() => { const q = arr.find((y) => y && y.name === VAR_START); const t = q ? Number(q.value) : 0; return t > 0 && t - nu <= START_SNART_MS; })();
  /* 3.19.0: ett bokat spara som inte har börjat. */
  const sparaFram = (() => { const q = arr.find((y) => y && y.name === VAR_SPARA); return !!q && Number(q.value) > nu; })();
  let st0 = null;
  try { st0 = JSON.parse(g.get('es_sparaVakt') || 'null'); } catch (e) {}
  const r = sparaVakt({ nu, lage: lageNu, stopp: vStopp ? vStopp.value : 0, senast: g.get('es_sparaAt'),
    maxPa, startFram, startSnart, urladdning, natTomNu, soc, sparaFram }, st0);
  g.set('es_sparaVakt', JSON.stringify(r.st));
  /* 3.7.0: ett Ladda max som startats utanför Homey – säg det en gång. */
  if (r.manuellNy) {
    const stoppTxt = vStopp && Number(vStopp.value) > nu ? ` Spara gäller igen när läget släpper (stopp ${klSv(Number(vStopp.value))}).` : '';
    console.log(`energistyr ${VERSION}  sparavakten: Ladda max (4/3) startat utanför Homey – rörs inte`);
    try { await Homey.flow.runFlowCardAction({ id: 'homey:manager:notifications:create_notification', args: { text: `🔋 Husbatteriet står i Ladda max, startat utanför Homey. Automatiken låter det vara så länge läget står kvar.${stoppTxt}` } }); } catch (e) {}
  }
  const stoppFram = !!vStopp && sparaGiltig(vStopp.value, nu) && !sparaFram;   // 3.19.0
  if (!r.gor) {
    /* 3.5.0: bekräftelsen 2 min efter spara. */
    const bekr = Number(g.get('es_sparaBekr')) || 0;
    if (bekr && nu >= bekr) {
      g.set('es_sparaBekr', '');
      if (stoppFram && !maxPa && !startFram && !r.st.manuell) {
        await starta(FLOW_SPARA, `sparavakten: spara bekräftat (${`läge ${v('storagecontrolmode') ?? '?'}/${v('storagedefaultmode') ?? '?'}`}, stopp ${klSv(Number(vStopp.value))})`);
        const st1 = JSON.parse(g.get('es_sparaVakt') || 'null') || {}; st1.bas = nu; g.set('es_sparaVakt', JSON.stringify(st1));
      }
      return;
    }
    /* 3.5.0: påfyllning efter ett tapp under sparandet. */
    /* Bara när spara faktiskt håller just nu (4/1 och nätet bär huset) – står
       vakten och väntar på ett nytt spara-försök fylls inget på. */
    if (stoppFram && Number(vStopp.value) < SPARA_TV_MS && !maxPa && !startFram && r.st.aktiv && lageNu === 'spara' && !r.st.natMin) {
      let pf = null; try { pf = JSON.parse(g.get('es_pafyll') || 'null'); } catch (e) {}
      const gjorda = (pf && Number(pf.stopp) === Number(vStopp.value)) ? Number(pf.n) || 0 : 0;
      const pv = (namn) => { const q = arr.find((y) => y && String(y.name || '').trim().toLowerCase() === namn); return q ? q.value : null; };
      const billig = billigNuPris(pv('elpris'), pv('elprislägst'), pv('elprishögst'));
      const b = pafyllBeslut({ nu, stopp: Number(vStopp.value), soc, socTopp: Number(r.st.socTopp), billig, gjorda });
      if (b.fyll) {
        g.set('es_pafyll', JSON.stringify({ stopp: Number(vStopp.value), n: gjorda + 1, at: nu }));
        const kl = klSv(Number(vStopp.value));
        await starta(FLOW_PA, `påfyllning: ${b.skal} (${Math.round(soc)} % av högst ${Math.round(r.st.socTopp)} %) – Ladda max, sedan spara till ${kl}`);
        try { await Homey.flow.runFlowCardAction({ id: 'homey:manager:notifications:create_notification', args: { text: `Husbatteriet tappade till ${Math.round(soc)} % under sparandet. Elen är billig – det fylls på till 100 % och sparas sedan till ${kl}.` } }); } catch (e) {}
      }
    }
    return;
  }
  const kl = vStopp ? klSv(Number(vStopp.value)) : '?';
  const lageTxt = `läge ${v('storagecontrolmode') ?? '?'}/${v('storagedefaultmode') ?? '?'}`;
  if (r.gor === 'fornya') await starta(FLOW_SPARA, `sparavakten: spara förnyat (${lageTxt}, gäller till ${kl}; växelriktaren släpper efter 6 h)`);
  else if (r.gor === 'igen') {
    const varfor = r.varfor === 'ladda' ? 'spara gick inte fram, står kvar i ladda'
      : r.varfor === 'natet' ? `huset tar ${Math.round(Number(natW))} W från nätet – batteriet bär huset fast registret säger ${lageNu === 'spara' ? 'spara' : lageNu === 'ladda' ? 'ladda' : lageNu}`
      : 'spara hade släppt';
    await starta(FLOW_SPARA, `sparavakten: ${varfor} (${lageTxt}) – skickat igen, försök ${r.st.forsok}/${FORNYA_MAX}, stopp ${kl}`);
  }
  else if (r.gor === 'larm') {
    if (r.varfor) await starta(FLOW_SPARA, `sparavakten: batteriet laddar fortfarande ur (${lageTxt}) – spara skickat igen, försök ${r.st.forsok}`);
    const text = `🔋⚠️ Husbatteriet skulle spara till ${kl} men laddar ur och står i ${lageTxt} efter ${FORNYA_MAX} nya försök. Kontrollera växelriktaren eller Modbus-appen.`;
    try { await Homey.flow.runFlowCardAction({ id: 'homey:manager:mobile:push_text', args: { user: { id: '__all__', name: 'Alla' }, text } }); } catch (e) { console.log(`energistyr ${VERSION}  push: ${e.message}`); }
    try { await Homey.flow.runFlowCardAction({ id: 'homey:manager:notifications:create_notification', args: { text } }); } catch (e) {}
    console.log(`energistyr ${VERSION}  sparavakten: larm – ${lageTxt}`);
  }
}

/* 2.3.0: bokad start. 'ingen' | 'vanta' | 'nu' | 'for-sent'. Inte inkopplad
   vid tiden → 'vanta' (bokningen ligger kvar) tills FOR_SENT_MS passerat. */
function bokadBeslut(varde, nu, inkopplad) {
  const v = Number(varde);
  if (!Number.isFinite(v) || v <= 0) return 'ingen';
  if (nu < v) return 'vanta';
  if (nu - v > FOR_SENT_MS) return 'for-sent';
  return inkopplad ? 'nu' : 'vanta';
}

/* Rensar dubbletter i åtgärdslistan (t.ex. två start). */
function unika(gor) {
  const sett = {}; const ut = [];
  for (const g of gor) { const k = g.typ + (g.amps || '') + (g.faser || ''); if (sett[k]) continue; sett[k] = 1; ut.push(g); }
  return ut;
}

/* Är timmen billig enligt planen? Planen är för gammal → nej. */
function billigNu(plan, nu) {
  if (!plan || !Array.isArray(plan.billiga) || !(nu - Number(plan.satt) < PLAN_MAX_ALDER)) return false;
  return plan.billiga.some((t) => nu >= t && nu < t + 3600000);
}

/* ===== HOMEY-DELEN FÖR BILEN ===== */

async function kortAtgard(kort, args, enhet) {
  const dev = enhet || LADDBOX;   // 3.23.0: även växelriktaren (batteriets laddeffekt)
  const helt = 'homey:device:' + dev + ':' + kort;
  try { await Homey.flow.runFlowCardAction({ id: helt, args: args || {} }); return 'id'; }
  catch (e1) {
    try { await Homey.flow.runFlowCardAction({ uri: 'homey:device:' + dev, id: kort, args: args || {} }); return 'uri+id'; }
    catch (e2) { throw new Error(kort + ': ' + e1.message + ' / ' + e2.message); }
  }
}

/* 2.4.0: start. 'kapacitet' = evcharger_charging = true, samma som
   dashboardens "Ladda nu" (fungerade 2026-10-10 01:26). 'kort' =
   fjärrstartskortet start_transaction (inte verifierat). Utan vald väg provas
   kapaciteten först och kortet om den kastar. Returnerar vägen som användes. */
async function startaLaddning(vag) {
  if (vag !== 'kort') {
    try {
      await Homey.devices.setCapabilityValue({ deviceId: LADDBOX, capabilityId: 'evcharger_charging', value: true });
      return 'kapacitet';
    } catch (e) { if (vag === 'kapacitet') throw e; }
  }
  await kortAtgard('start_transaction');
  return 'kort';
}

async function bilstyr(arr, nu, auto) {
  const g = (typeof global !== 'undefined' && global && typeof global.get === 'function') ? global : null;
  const cap = async (id) => { try { const d = await Homey.devices.getDevice({ id }); return (d && d.capabilitiesObj) || {}; } catch (e) { return {}; } };
  const v = (c, k) => (c[k] && c[k].value != null ? c[k].value : null);
  const lb = await cap(LADDBOX), pu = await cap(PULSE), hb = await cap(HUSBATT), mb = await cap(MODBUS);
  const tillst = String(v(lb, 'evcharger_charging_state') || '');
  const bilA = Math.max(Number(v(lb, 'measure_current.l1')) || 0, Number(v(lb, 'measure_current.l2')) || 0, Number(v(lb, 'measure_current.l3')) || 0);
  const fas = ['measure_current.L1', 'measure_current.L2', 'measure_current.L3'].map((k) => Number(v(pu, k))).filter(Number.isFinite);
  const bv = battVarden(mb, hb);
  const battW = bv.w;
  const lageNu = battLage(v(mb, 'storagecontrolmode'), v(mb, 'storagedefaultmode'), v(mb, 'measure_power.dischargesetting'));
  const bokat = [VAR_START, VAR_SPARA, VAR_STOPP].some((n) => { const q = arr.find((y) => y && y.name === n); return q && Number(q.value) > nu; });
  let plan = null, manVarde = 0;
  const vPlan = arr.find((x) => x && x.name === VAR_PLAN);
  try { plan = vPlan ? JSON.parse(String(vPlan.value || '')) : null; } catch (e) {}
  const vMan = arr.find((x) => x && x.name === VAR_MANUELL);
  manVarde = vMan ? Number(vMan.value) || 0 : 0;
  /* 2.3.0: bokad start och egen laddström. */
  const vBok = arr.find((y) => y && y.name === VAR_BOKAD);
  const vStr = arr.find((y) => y && y.name === VAR_STROM);
  const manStrom = vStr ? Number(vStr.value) || 0 : 0;
  /* 3.10.0: bokningens typ ('pris' = Lägsta pris). */
  const vTyp = arr.find((y) => y && y.name === VAR_BOKTYP);
  const bokTyp = vTyp ? String(vTyp.value || '') : '';
  let bokadPris = false;
  const inkopplad0 = !!tillst && tillst !== 'plugged_out';
  /* 3.6.0: Automatik av → bokad billaddning väntar (säkringsvakten gäller ändå). */
  const bBok = auto === false ? 'ingen' : bokadBeslut(vBok ? vBok.value : 0, nu, inkopplad0);
  let bokadNu = false;
  /* Värdet följer variabelns typ (en strängvariabel får text). Saknas den
     skapas den som tal. */
  const sattVar = async (v0, namn, varde) => {
    if (v0) await Homey.logic.updateVariable({ id: v0.id, variable: { value: v0.type === 'string' ? String(varde) : varde } });
    else await Homey.logic.createVariable({ variable: { name: namn, type: 'number', value: varde } });
  };
  /* Variablerna skapas av verkställaren (som tal) om de saknas, så att
     dashboarden har något att skriva till. */
  try { if (!vBok) await Homey.logic.createVariable({ variable: { name: VAR_BOKAD, type: 'number', value: 0 } }); } catch (e) {}
  try { if (!vStr) await Homey.logic.createVariable({ variable: { name: VAR_STROM, type: 'number', value: 0 } }); } catch (e) {}
  if (bBok === 'for-sent') {
    try { await sattVar(vBok, VAR_BOKAD, 0); } catch (e) {}
    console.log(`energistyr ${VERSION}  bokad billaddning ${Math.round((nu - Number(vBok.value)) / 60000)} min gammal utan inkopplad bil – struken`);
  } else if (bBok === 'nu') {
    /* Bokningen nollställs FÖRST: hellre en missad start än en som löser ut
       varje minut. Lyckas inte nollställningen görs ingenting. */
    try {
      await sattVar(vBok, VAR_BOKAD, 0);
      manVarde = nu + MANUELL_MS;
      await sattVar(vMan, VAR_MANUELL, manVarde);
      bokadNu = true;
      /* 3.10.0: typen följer med starten och nollställs (nästa bokning sätter sin egen). */
      bokadPris = bokTyp === 'pris';
      if (vTyp && bokTyp) { try { await Homey.logic.updateVariable({ id: vTyp.id, variable: { value: '' } }); } catch (e) {} }
    } catch (e) { console.log(`energistyr ${VERSION}  bokad start: kunde inte nollställa (${e.message}) – startar inte`); }
  }
  /* 3.10.0: nästa dyra period – bara när en Lägsta pris-laddning behöver den. */
  let st0 = null;
  try { st0 = g ? JSON.parse(g.get('es_bil') || 'null') : null; } catch (e) {}
  let nastaDyr = 0;
  if (bokadPris || (st0 && st0.prisBokad && !st0.prisStopp)) {
    try { const vP = arr.find((y) => y && y.name === 'tibber_pris'); nastaDyr = nastaDyrMs(JSON.parse(String((vP && vP.value) || '') || 'null'), nu); } catch (e) { nastaDyr = 0; }
  }
  const x = {
    nu, inkopplad: !!tillst && tillst !== 'plugged_out',
    laddar: v(lb, 'evcharger_charging') === true, bilW: Number(v(lb, 'measure_power')) || 0, bilA,
    gridW: Number(v(pu, 'measure_power')) || 0, fasMaxA: fas.length ? Math.max(...fas) : NaN,
    battW, battSoc: bv.soc, billig: billigNu(plan, nu), manVarde, manStrom, bokadNu, bokadPris, nastaDyr,
  };
  /* 3.23.0: BATTERIVAKTEN – före bilens beslut, som räknar med fasen efter sänkningen. */
  let bvk = null, stB0 = null;
  try { stB0 = g ? JSON.parse(g.get('es_batt') || 'null') : null; } catch (e) {}
  try {
    /* Batteriets laddeffekt: sänks den med X W minskar fasen med X/690 A, sol eller inte. */
    /* Modbus står ibland still – Husbatteriets värde när det säger att batteriet laddar. */
    const hbW = Number(v(hb, 'measure_power')), hbLaddar = String(v(hb, 'battery_charging_state') || '') === 'charging';
    const battNatW = Math.max(0, Number(battW) || 0, hbLaddar && Number.isFinite(hbW) ? Math.abs(hbW) : 0);
    const nyStart = x.manVarde > nu && x.manVarde !== Number(st0 && st0.manVarde);
    const bilVill = x.inkopplad && ((x.laddar && x.bilW >= BIL_MIN_W) || nyStart || x.bokadNu || !!(st0 && (st0.startVantar || st0.sakPaus)));
    const bilMal = (manStrom >= MIN_A && manStrom <= MAX_A) ? manStrom : MAX_A;
    bvk = battVakt({ lageNu, battW: battNatW, laddset: Number(v(mb, 'measure_power.chargesetting')), fasMaxA: x.fasMaxA, bilA: x.bilA, laddar: x.laddar, bilVill, bilMal }, stB0);
    if (g) g.set('es_batt', JSON.stringify(bvk.st));
    x.fasMaxA = bvk.fasMaxA; x.battSanker = bvk.sanker;
  } catch (e) { bvk = null; console.log(`energistyr ${VERSION}  batterivakten: ${e.message}`); }
  const r = bilBeslut(x, st0);
  if (g) g.set('es_bil', JSON.stringify(r.st));
  const gor = unika(r.gor);
  const logg = [];
  /* 3.23.0: batteriets laddeffekt först, sedan bilen. */
  if (bvk && bvk.gor != null) {
    try {
      logg.push('batteriet: ' + bvk.skal + ' (' + await kortAtgard('setcharging', { chargepower: String(bvk.gor) }, MODBUS) + ')');
      const fore = stB0 && stB0.satt != null, efter = bvk.st.satt != null;
      if (fore !== efter) handelse('batterivakten: ' + bvk.skal);
    } catch (e) { logg.push('FEL batteriets laddeffekt: ' + e.message); }
  }
  if (bvk && ((stB0 && stB0.satt != null ? stB0.satt : null) !== bvk.st.satt || (stB0 && stB0.skal) !== bvk.st.skal)) {
    const txt = bvk.st.satt != null ? JSON.stringify({ w: bvk.st.satt, skal: bvk.st.skal, at: nu }) : '';
    const vB = arr.find((y) => y && y.name === VAR_BV);
    try {
      if (vB) await Homey.logic.updateVariable({ id: vB.id, variable: { value: txt } });
      else await Homey.logic.createVariable({ variable: { name: VAR_BV, type: 'string', value: txt } });
    } catch (e) {}
  }
  for (const a of gor) {
    try {
      if (a.typ === 'strom') {
        logg.push('ström ' + a.amps + 'A/' + a.faser + (a.igen ? ' igen, ' + a.igen : '') + ' (' + await kortAtgard('set_current', { amps: a.amps, phases: a.faser }) + ')');
        /* 3.20.0: HomeyScript har wait(); setTimeout som reserv, och utan
           någon av dem skickas rätt värde direkt efter knuffen. */
        if (a.knuff) { try { if (typeof wait === 'function') await wait(KNUFF_MS); else if (typeof setTimeout === 'function') await new Promise((res) => setTimeout(res, KNUFF_MS)); } catch (e) {} }
      }
      /* 2.1.0: fjärrstopp/fjärrstart. 0 A-pausen ignoreras av firmware. */
      else if (a.typ === 'paus') logg.push('stopp (' + await kortAtgard('stop_transaction') + ')');
      else if (a.typ === 'start') {
        const vag = await startaLaddning();
        logg.push('start (' + vag + ')');
        if (g) { g.set('es_startKoll', String(nu)); g.set('es_startVag', vag); g.set('es_startForsok', '1'); }
      }
      else if (a.typ === 'battSpara' || a.typ === 'battNormal') {
        /* Bara om inga bokningar är aktiva — en bokning går alltid före.
           2.2.0: läget jämförs med BÅDA registren (spara = 4/1). */
        if (bokat) logg.push(a.typ + ' hoppas över (bokning aktiv)');
        /* 2.5.0: Ladda max (4/3) går före bilens spara. */
        else if (a.typ === 'battSpara' && lageNu === 'ladda') logg.push('spara skickas inte – ladda max pågår');
        else if (a.typ === 'battSpara' && lageNu !== 'spara') {
          await Homey.flow.triggerFlow({ id: FLOW_SPARA });
          if (g) g.set('es_sparaAt', String(nu));
          logg.push('batteriet sparar (bilen laddar billigt, läget var ' + (lageNu || 'okänt') + ')');
        }
        /* Normal bara om batteriet står i spara — det är det läge bilstyrningen
           själv satte. Ladda max (4/3) eller annat som någon valt rörs inte. */
        else if (a.typ === 'battNormal' && lageNu === 'spara') { await Homey.flow.triggerFlow({ id: FLOW_NORMAL }); logg.push('batteriet normal drift'); }
      } else if (a.typ === 'fraga') {
        const fl = Homey.flow;
        const vag = typeof fl.triggerAdvancedFlow === 'function' ? 'triggerAdvancedFlow' : 'triggerFlow';
        await fl[vag]({ id: FLOW_REGEL }); logg.push('laddregeln startad (manuell laddning)');
      }
    } catch (e) { logg.push('FEL ' + a.typ + ': ' + e.message); }
  }
  /* 3.14.0: AVISERING när säkringsvakten har ingripit. */
  try {
    const larm = gor.filter((a) => a.typ === 'sakLarm').pop();
    if (larm) {
      let fore = null; try { fore = JSON.parse((g && g.get('es_sakPush')) || 'null'); } catch (e) {}
      if (sakPushNu(fore, larm.vad, nu)) {
        const fas = Number.isFinite(larm.fas) ? String(Math.round(larm.fas * 10) / 10).replace('.', ',') + ' A' : 'okänd';
        const text = '⚡ Säkringsvakten: högsta fasen ' + fas + ' (gräns ' + SAK_A + ' A). '
          + (larm.vad === 'paus' ? 'Bilens laddning är pausad och startas om när det finns utrymme.' : 'Bilens laddström sänkt till ' + larm.amps + ' A.');
        /* 3.22.0: ingen push eller Homey-avisering – texten loggas bara. */
        console.log(`energistyr ${VERSION}  ${text}`);
        if (g) g.set('es_sakPush', JSON.stringify({ at: nu, vad: larm.vad }));
        logg.push('avisering: ' + larm.vad);
      }
    }
  } catch (e) { console.log(`energistyr ${VERSION}  säkringsavisering: ${e.message}`); }
  /* 2.2.0: SPARA SOM INTE HÅLLER. Under en billig timme ska batteriet stå i
     spara. Har läget ändrats sedan (eller gick flödet inte fram) skickas spara
     igen, högst var 5:e minut, och det loggas med det läge som hittades. */
  try {
    const skickat = gor.some((a) => a.typ === 'battSpara');
    if (r.lage === 'billig' && r.st && r.st.spara && !skickat
      && sparaIgen(lageNu, bokat, g ? g.get('es_sparaAt') : 0, nu)) {
      await Homey.flow.triggerFlow({ id: FLOW_SPARA });
      if (g) g.set('es_sparaAt', String(nu));
      logg.push('spara skickat igen (läget var ' + lageNu + ', batteriet ' + Math.round(battW) + ' W)');
    }
  } catch (e) { logg.push('FEL sparaIgen: ' + e.message); }
  /* KVITTO PÅ STARTEN (2.1.0): tre minuter efter en fjärrstart ska bilen dra
     ström. Gör den inte det loggas det — fjärrstarten är inte verifierad. */
  try {
    const sk = g ? Number(g.get('es_startKoll')) || 0 : 0;
    if (sk && nu - sk >= 3 * 60000) {
      g.set('es_startKoll', '0');
      const vag0 = String(g.get('es_startVag') || '?'), forsok = Number(g.get('es_startForsok')) || 1;
      const skaLadda = x.inkopplad && (r.lage === 'manuell' || r.lage === 'billig' || r.lage === 'sol'
        || (r.st && r.st.omstartAt && nu - r.st.omstartAt < 10 * 60000 && r.lage !== 'vänta'));
      if (x.bilA >= MIN_A - 1) console.log(`energistyr ${VERSION}  start bekräftad: ${x.bilA} A (via ${vag0})`);
      else if (!skaLadda) console.log(`energistyr ${VERSION}  startkollen: läget är nu ${r.lage}, ingen ny start`);
      else if (forsok < 2) {
        /* 2.4.0: provar den andra vägen en gång. */
        const annan = vag0 === 'kort' ? 'kapacitet' : 'kort';
        try {
          await startaLaddning(annan);
          g.set('es_startKoll', String(nu)); g.set('es_startVag', annan); g.set('es_startForsok', '2');
          console.log(`energistyr ${VERSION}  VARNING: start via ${vag0} utan effekt (${x.bilA} A efter 3 min) — provar ${annan}`);
        } catch (e2) { console.log(`energistyr ${VERSION}  VARNING: start via ${vag0} utan effekt, ${annan} gick inte: ${e2.message}`); }
      } else console.log(`energistyr ${VERSION}  VARNING: start utan effekt via båda vägarna (${x.bilA} A) — laddningen kom inte igång`);
    }
  } catch (e) { console.log(`energistyr ${VERSION}  startkollen: ${e.message}`); }
  /* Kvitto på strömmen: uppmätt mot önskat. */
  if (r.st && r.st.amps && x.laddar && x.bilA > r.st.amps + 2) console.log(`energistyr ${VERSION}  laddboxen ger ${x.bilA} A, önskat ${r.st.amps} A`);
  /* Läget för dashboarden ("På nu"): energi_bil = {lage, skal, satt}. */
  if (g) g.set('es_bil_lage', JSON.stringify({ lage: r.lage, skal: r.skal, satt: nu }));
  const vLage = arr.find((y) => y && y.name === 'energi_bil');
  if (vLage) { try { await Homey.logic.updateVariable({ id: vLage.id, variable: { value: r.lage + '|' + r.skal } }); } catch (e) {} }
  else { try { await Homey.logic.createVariable({ variable: { name: 'energi_bil', type: 'string', value: r.lage + '|' + r.skal } }); } catch (e) {} }
  if (gor.length || logg.length || (g && g.get('es_bil_logg') !== r.lage)) {
    console.log(`energistyr ${VERSION}  bil: ${r.skal}${logg.length ? ' → ' + logg.join(', ') : ''}`);
    if (g) g.set('es_bil_logg', r.lage);
  }
}

async function nolla(v) {
  if (v) await Homey.logic.updateVariable({ id: v.id, variable: { value: 0 } });
}

/* TIDSLINJEN: händelsen sparas i en egen global (es_hand_<källa>), högst 40,
   som tidslinje-skriptet läser. Egen nyckel per skript – inga kapplöpningar. */
function handelse(txt) {
  try {
    const k = 'es_hand_energistyr', a = JSON.parse(global.get(k) || '[]');
    a.push([Date.now(), String(txt).slice(0, 200)]);
    global.set(k, JSON.stringify(a.slice(-40)));
  } catch (e) {}
}
async function starta(id, vad) {
  handelse(vad);
  /* 3.4.0: sparavakten räknar från senaste spara-kommandot. */
  if (id === FLOW_SPARA) { try { if (typeof global !== 'undefined' && global && typeof global.set === 'function') global.set('es_sparaAt', String(Date.now())); } catch (e) {} }
  try {
    await Homey.flow.triggerFlow({ id: id });
    console.log(`energistyr ${VERSION}  ${vad}`);
  } catch (e) {
    /* Svaret är inget kvitto: flödet skriver modbus-register och kan svara
       med fel medan det körs. Enhetens läge är facit. */
    console.log(`energistyr ${VERSION}  ${vad} skickat, Homey svarade: ${e.message}`);
  }
}

async function lage() {
  try {
    const d = await Homey.devices.getDevice({ id: MODBUS });
    const c = (d && d.capabilitiesObj) || {};
    if (c.storagecontrolmode && c.storagecontrolmode.value != null) return String(c.storagecontrolmode.value);
  } catch (e) {}
  return null;
}

/* 3.6.0: enheten Automatik. true = på, false = av, null = kunde inte läsas. */
async function autoLage() {
  try {
    const d = await Homey.devices.getDevice({ id: AUTO });
    const c = (d && d.capabilitiesObj) || {};
    if (c.onoff && typeof c.onoff.value === 'boolean') return c.onoff.value;
  } catch (e) {}
  return null;
}

/* 3.6.0: Automatik har just slagits av. Bokningar och planer töms, Ladda max-
   markeringen nollas och växelriktaren lämnas i normal drift. Variablerna
   först, så att inget hinner verkställas efteråt. */
async function autoAv(arr, nu) {
  const g = (typeof global !== 'undefined' && global && typeof global.get === 'function') ? global : null;
  const gjort = [];
  for (const namn of [VAR_START, VAR_SPARA, VAR_STOPP, VAR_MAX]) {
    const q = arr.find((y) => y && y.name === namn);
    if (q && Number(q.value)) { try { await nolla(q); gjort.push(namn); } catch (e) { console.log(`energistyr ${VERSION}  auto av: kunde inte nollställa ${namn}: ${e.message}`); } }
  }
  const qp = arr.find((y) => y && y.name === VAR_SI_PLAN);
  if (qp && String(qp.value || '')) { try { await Homey.logic.updateVariable({ id: qp.id, variable: { value: '' } }); gjort.push(VAR_SI_PLAN); } catch (e) {} }
  if (g) { g.set('es_sparaBekr', ''); g.set('es_sparaVakt', JSON.stringify(SV_NOLL)); }
  const l = await lage();
  if (l === '4') { await starta(FLOW_NORMAL, 'Automatik av: normal drift'); gjort.push('normal drift'); }
  const text = `⏸️ Automatiken är avstängd (Automatik av). Husbatteriet går i normal drift${gjort.some((x) => x !== 'normal drift') ? ' och bokningarna är borttagna' : ''}. Säkringsvakten för bilen är kvar.`;
  try { await Homey.flow.runFlowCardAction({ id: 'homey:manager:mobile:push_text', args: { user: { id: '__all__', name: 'Alla' }, text } }); } catch (e) { console.log(`energistyr ${VERSION}  push: ${e.message}`); }
  try { await Homey.flow.runFlowCardAction({ id: 'homey:manager:notifications:create_notification', args: { text } }); } catch (e) {}
  console.log(`energistyr ${VERSION}  Automatik av – ${gjort.length ? gjort.join(', ') : 'inget att ändra'}`);
}

async function kor() {
  const alla = await Homey.logic.getVariables();
  const arr = Array.isArray(alla) ? alla : Object.values(alla || {});
  const vStart = arr.find((x) => x && x.name === VAR_START);
  const vSpara = arr.find((x) => x && x.name === VAR_SPARA);
  const vStopp = arr.find((x) => x && x.name === VAR_STOPP);
  const vSak = arr.find((x) => x && x.name === VAR_SAK);
  SAK_A = sakGrans(vSak ? vSak.value : null);   // 3.12.0
  const vTolA = arr.find((x) => x && x.name === VAR_TOL_A), vTolM = arr.find((x) => x && x.name === VAR_TOL_MIN);
  TOL_A = tolA(vTolA ? vTolA.value : null); TOL_MS = tolMin(vTolM ? vTolM.value : null) * 60000;   // 3.13.0

  if (!vStart) {
    try {
      await Homey.logic.createVariable({ variable: { name: VAR_START, type: 'number', value: 0 } });
      console.log(`energistyr ${VERSION}  skapade ${VAR_START}`);
    } catch (e) {
      console.log(`energistyr ${VERSION}  kunde inte skapa ${VAR_START}: ${e.message}`);
    }
    return true;
  }

  const nu = Date.now();

  /* 3.6.0: HUVUDBRYTAREN. Automatik av → bara säkringsvakten och slutet på ett
     eget Ladda max. Övergången på → av görs en gång (es_auto). */
  const gA = (typeof global !== 'undefined' && global && typeof global.get === 'function') ? global : null;
  const autoL = await autoLage();
  const auto = autoL !== false;
  if (autoL === null) console.log(`energistyr ${VERSION}  Automatik kunde inte läsas – räknas som på`);
  const autoForra = gA ? String(gA.get('es_auto') || '') : '';
  if (gA) gA.set('es_auto', auto ? '1' : '0');
  if (!auto) {
    if (autoForra !== '0') { try { await autoAv(arr, nu); } catch (e) { console.log(`energistyr ${VERSION}  auto av: ${e.message}`); } }
    try { await fulltStopp(arr, nu, false); } catch (e) { console.log(`energistyr ${VERSION}  fullt: ${e.message}`); }
    try { await bilstyr(arr, nu, false); } catch (e) { console.log(`energistyr ${VERSION}  bilstyrning: ${e.message}`); }
    return true;
  }
  if (autoForra === '0') {
    console.log(`energistyr ${VERSION}  Automatik på igen`);
    try { await Homey.flow.runFlowCardAction({ id: 'homey:manager:notifications:create_notification', args: { text: '▶️ Automatiken är på igen (Automatik på).' } }); } catch (e) {}
  }

  let bStart = beslut(vStart.value, nu);
  let bSpara = vSpara ? beslutTid(vSpara.value, nu) : 'ingen';
  const bStopp = vStopp ? beslutTid(vStopp.value, nu) : 'ingen';

  /* 1. STOPP. Fönstret är slut: allt som inte hunnit lösa ut stryks. */
  if (bStopp === 'nu') {
    try { await nolla(vStopp); } catch (e) {
      console.log(`energistyr ${VERSION}  kunde inte nollställa stoppet: ${e.message}`);
      return true;   // hellre ett missat stopp än en slinga
    }
    if (bSpara === 'nu') { try { await nolla(vSpara); } catch (e) {} bSpara = 'ingen'; }
    if (bStart === 'starta' || bStart === 'for-sent') {
      try { await nolla(vStart); } catch (e) {}
      console.log(`energistyr ${VERSION}  fönstret passerat – startar inget`);
      bStart = 'ingen';
    }
    const l = await lage();
    if (l !== null && l !== '4') {
      console.log(`energistyr ${VERSION}  stopp: redan läge ${l}, inget att göra`);
    } else {
      await starta(FLOW_NORMAL, 'stopp: normal drift');
    }
  }

  /* 2. SPARA. Kräver ett stopp efteråt — annars skulle batteriet stå stilla
     tills någon märker det. Saknas stopp stryks sparandet. */
  if (bSpara === 'nu') {
    try { await nolla(vSpara); } catch (e) {
      console.log(`energistyr ${VERSION}  kunde inte nollställa spara: ${e.message}`);
      return true;
    }
    if (bStopp !== 'vanta') {
      console.log(`energistyr ${VERSION}  spara utan kommande stopp – hoppar över`);
    } else {
      /* En laddning som inte hunnit starta ska inte starta efter sparandet. */
      if (bStart === 'starta' || bStart === 'for-sent') {
        try { await nolla(vStart); } catch (e) {}
        bStart = 'ingen';
        console.log(`energistyr ${VERSION}  laddfönstret passerat – går direkt till spara`);
      }
      await starta(FLOW_SPARA, 'spara (ingen urladdning)');
      try { if (typeof global !== 'undefined' && global && typeof global.set === 'function') global.set('es_sparaBekr', String(nu + BEKR_MS)); } catch (e) {}   // 3.5.0
    }
  }

  /* 3.1.0: Ladda max slutar när batteriet är fullt. */
  try { await fulltStopp(arr, nu, true); } catch (e) { console.log(`energistyr ${VERSION}  fullt: ${e.message}`); }

  /* BILEN: laddas på solöverskott och billiga timmar, manuellt när du vill. */
  try { await bilstyr(arr, nu, true); } catch (e) { console.log(`energistyr ${VERSION}  bilstyrning: ${e.message}`); }

  /* 3.4.0: spara gäller bara 6 h i växelriktaren – förnya medan stoppet ligger framåt. */
  try { await sparaFornya(arr, nu); } catch (e) { console.log(`energistyr ${VERSION}  sparavakten: ${e.message}`); }

  /* 3. START, som förut. */
  if (bStart === 'ingen' || bStart === 'vanta') return true;
  try {
    await nolla(vStart);
  } catch (e) {
    console.log(`energistyr ${VERSION}  kunde inte nollställa: ${e.message}`);
    return true;   // hellre missa en start än starta i en slinga
  }
  if (bStart === 'for-sent') {
    const alder = Math.round((nu - Number(vStart.value)) / 60000);
    console.log(`energistyr ${VERSION}  bokningen var ${alder} min gammal – hoppar över`);
    return true;
  }
  await starta(FLOW_PA, 'startade ladda max (inbokad)');
  return true;
}


await kor();

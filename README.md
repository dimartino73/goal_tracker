# Dagräknare

Följ hur många dagar du klarat en vana: dagar i rad, dagar totalt och hur långt det är kvar till målet. Du kan rätta tidigare dagar i kalendern. Flera vanor, eget mål per vana. PWA för telefonen och en widget för iOS via Scriptable.

Eget projekt med eget bygge och egna databasmigrationer (körs för hand i Supabase Studio).

```sh
cd dagraknare
npm install
npm run dev          # http://localhost:8081
npm test             # stats + widgetkopian (vitest)
npm run test:db      # RLS, synk och widgetnyckel mot riktig Postgres (PGlite)
npm run typecheck
npm run build
npm run icons        # ritar om ikonerna i public/icons
```

## Så sätter du upp det

### 1. Databasen (Supabase)

Rekommendation: ett **eget Supabase-projekt**, så att kvoten (egress, lagring) inte delas med andra appar. Free-nivån tillåter två aktiva projekt. Det går också bra att återanvända ett befintligt projekt: tabellerna heter `habits`, `habit_days` och `habit_widget_tokens`.

1. Supabase → SQL Editor → klistra in och kör `supabase/migrations/20261014090000_habits.sql`. Filen går att köra om utan skada.
   Kör därefter `supabase/migrations/20261202090000_daily_target_icon.sql` (dagligt antal gånger och ikon per vana). Även den går att köra om.
   Kör sist `supabase/migrations/20261204090000_description.sql` (kort beskrivning per vana). Går också att köra om.
   Kör därefter `supabase/migrations/20261211090000_weekly_target.sql` (veckomål: dagar per vecka). Går också att köra om. Widgeten behöver den för att räkna streaken likadant som appen.
   Kör sist `supabase/migrations/20261212090000_interval_timer.sql` (kolumnen `habits.timer_plan` för intervalltimerns plan). Går också att köra om. Utan den sparas timerplanen bara på enheten där den ställdes in.
2. Authentication → URL Configuration: lägg in appens adress som **Site URL** och under **Redirect URLs** (`https://<din-adress>/**` och `http://localhost:8081/**`).
3. Vill du stänga för andra: Authentication → Sign In / Providers → stäng av "Allow new users to sign up" när du själv har skapat ditt konto.

Migrationen körs för hand. Inget i repot kör den automatiskt.

### 2. Miljövariabler

Kopiera `.env.example` till `.env` och fyll i `VITE_SUPABASE_URL` och `VITE_SUPABASE_ANON_KEY` (Project Settings → API). Anon/publishable-nyckeln är avsedd att vara publik. Lägg aldrig `service_role` här.

### 3. Publicera (Cloudflare)

Koppla repot i Cloudflare (Workers & Pages → Create → Import a repository).

- Root directory: tomt (repots rot)
- Build command: `npm run build`
- Deploy command: `npx wrangler deploy` (standard för Workers). Den läser `wrangler.jsonc`, som pekar på `dist/`.
- **Build variables** (Settings → Build → Variables and secrets): `VITE_SUPABASE_URL` och `VITE_SUPABASE_ANON_KEY`. De ska ligga som *build*-variabler, inte som körningsvariabler. Vite bakar in dem vid bygget, så ändrar du dem måste du bygga om.
- Worker-namnet i Cloudflare måste vara samma som `name` i `wrangler.jsonc` (`goal-tracker`).

Lägg sedan in den nya adressen i Supabase (steg 1.2).

### 4. På telefonen

Öppna adressen i Safari → Dela → Lägg till på hemskärmen. Logga in en gång. Appen fungerar utan nät och synkar när du är online igen.

### 5. Widgeten (Scriptable)

I appen: Inställningar → Widget för hemskärmen → Skapa widget-nyckel → Kopiera widget-skript. Klistra in i ett nytt skript i Scriptable och lägg till en Scriptable-widget på hemskärmen. Skriv en vanas namn i widgetens Parameter om du vill välja vana.

Storlekar: liten, medel, stor (upp till fyra vanor) samt låsskärmens cirkel, rektangel och rad.

### 6. Mac-appen (Electron, valfri)

Ett tunt Electron-skal i `desktop/` runt samma webbapp. Webbappen byggs med `vite build --mode electron` till `desktop/web/` (relativa sökvägar, ingen service worker) och laddas som lokala filer. Electron och electron-builder ligger i `desktop/package.json`, inte i rotens, så att Cloudflare-bygget inte laddar ner Electron.

Lägg repot utanför iCloud (t.ex. `~/Developer/goal_tracker`, inte `~/Documents` eller Skrivbordet), annars synkas `node_modules` och byggen.

```sh
cp .env.example .env    # samma VITE_SUPABASE_URL och VITE_SUPABASE_ANON_KEY som webben; bakas in vid bygget
npm install
npm run mac:install     # Electron + electron-builder i desktop/
npm run mac:dev         # bygger webben och startar appen
npm run mac:build       # bygger desktop/release/Dagraknare-<version>-arm64.dmg och mac-arm64/Dagraknare.app
```

Intel-Mac: `npm run mac:web && npm --prefix desktop run dist:x64`.

**Filnamnet är `Dagraknare.app` utan ä, med flit.** Med "ä" i appens filnamn kraschade Electron 45 direkt vid start (SIGTRAP i ElectronMain), trolig orsak att ä lagras olika i filnamn (NFD) och Info.plist (NFC). Finder och Dock visar ändå "Dagräknare" via `CFBundleDisplayName`. Byt inte tillbaka utan att provstarta.

**Signering:** ingen Developer ID, ingen notarisering. Appen ad-hoc-signeras (`identity: "-"`), vilket krävs för att arm64-appar ska starta alls. Första gången: högerklicka på appen → Öppna (eller Systeminställningar → Integritet och säkerhet → Öppna ändå). Kontroll: `codesign -dv --verbose=2 desktop/release/mac-arm64/Dagraknare.app` ska visa `Signature=adhoc`.

**Skillnader mot webben**
- Kortkommandon under ett pass: mellanslag = paus/fortsätt, ← / → = föregående/nästa fas, M = ljud av/på, Esc = avsluta (frågar om passet pågått mer än 10 s). Inte när markören står i ett textfält.
- Menyraden visar fas och tid kvar (t.ex. "Arbete 0:12"), annars ⏱. Klick visar fönstret.
- Fönstret ligger överst medan ett pass pågår, eller alltid om du väljer Visa → Ligg alltid överst. Litet (420 × 780) och går att ändra storlek på.
- Skärmen hålls tänd under passet (`powerSaveBlocker`), timern stryps inte när fönstret ligger bakom (`backgroundThrottling: false`) och ljudet kräver inget första klick.
- Stäng fönstret = göm. Appen lever kvar i menyraden; avsluta med ⌘Q eller menyradens Avsluta.

**Nackdelar**
- *Storlek:* appen är 258 MB installerad och dmg:n 114 MB (uppmätt med Electron 45.7.0), eftersom en hel Chromium följer med. Själva webbappen är under 1 MB.
- *Uppdateringar:* ingen automatisk uppdatering. Ny version = `git pull` + `npm run mac:build` + dra in appen i Program igen. Utan Developer ID kan Gatekeeper fråga igen efter varje ny build, och macOS kan be om behörigheter på nytt.
- *Timern är bunden till enheten:* ett pågående pass finns bara i Mac-appen (dess egen localStorage, skild från webbläsarens), och följer inte med till telefonen. Planen synkas som vanligt.
- *Inloggning:* Mac-appen har en egen inloggning (egen lagring), även om du är inloggad i webbläsaren.
- Supabase-uppgifterna bakas in vid bygget. Byter du projekt måste appen byggas om.

## Hur det hänger ihop

**Lokalt först.** Skärmen läser alltid ur `localStorage` (`src/lib/store.ts`). Ändringar sparas direkt och skickas till Supabase i bakgrunden. Det som ändrats på andra enheter hämtas med `server_ts > senast hämtat`, så egress hålls nere. Hämtningen är sidindelad (Supabase kapar tyst svar vid 1 000 rader).

**Nyast vinner, per vana och per dag.** `upsert_habits` och `upsert_habit_days` skriver bara över en rad om den inkommande ändringen är nyare. En enhet som legat offline en vecka kan därför inte skriva över nyare rättelser.

**Allt räknas ur dagposterna** (`src/lib/stats.ts`): streak, längsta, totalt, avbrott och månadssiffror. Inget av det lagras. Rättar du en dag bakåt räknas hela historiken om, och kalendern visar vad som hände ("Dagar i rad: 18 → 25 (två perioder slogs ihop)").

**Tre lägen per dag:** klarad, missad och ej angiven. Båda de två sista bryter streaken. Skillnaden är att "ej angiven" visas annorlunda, så du ser vilka dagar du kan ha glömt.

**Veckomål.** Per vana väljer du hur många dagar per vecka (måndag–söndag, 1–7) som ska klaras. 7 är som förut: varje dag som inte är klarad bryter streaken. Under 7 finns det vilodagar. Streaken bryts först den första dag då veckans mål inte längre går att nå (klarade dagar + dagar kvar av veckan < målet). Resten av den veckan räknas bara i "totalt", och en ny vecka börjar på måndag. En första vecka som börjar mitt i veckan får ett sänkt mål (högst så många dagar som finns kvar). "Dagar i rad" betyder med veckomål klarade dagar utan avbrott, inte kalenderdagar i följd, och beräknat måldatum räknar om med veckomålet. Dagsmålet ("gånger per dag") avgör fortfarande vad som är en klarad dag.

**En oregistrerad idag bryter inte streaken.** Dagen är inte slut. Markerar du idag som missad är streaken noll.

**Dygnsgräns.** Per vana kan du välja att dygnet byter klockan 01–06 i stället för midnatt, så en registrering efter midnatt hamnar på rätt dag. Widgeten använder samma inställning.

**Intervalltimer (valfri, per vana).** Timern är helt skild från dagens status: ett färdigt pass registrerar inte vanan och rör inte dagposterna. När passet är slut visas "Pass klart" med total tid, och du bockar av dagen själv med den vanliga knappen. Därför hör ett pass som slutar efter midnatt inte heller till någon dag.

- *Plan* (Redigera vana → Timer): uppvärmning, arbete, vila, ronder och nedvarvning, i sekunder. Under Avancerat finns set och setvila; setvilan ersätter rondvilan mellan två set, och det blir ingen vila efter sista ronden. Förval: Tabata 20/10×8, 40/20×8, EMOM 10 min (60 s per rond, ingen separat vila) och Egen. Förvalen ändrar bara arbete, vila och ronder. En rad räknar totaltiden live ("Totalt 8:40 (4:00 arbete, 2:40 vila, 2:00 upp-/nedvarvning)"). *Passa till totaltid* väljer det antal ronder per set som ger tid närmast målet och visar den faktiska tiden.
- *Sparas:* bara planen, i `habits.timer_plan` (jsonb, null = ingen timer). Statistiken, widgeten och dagposterna ändras inte. Äldre klienter (gammal PWA-cache, Mac-appen) skriver inte över planen: servern sätter den bara när fältet skickas med.
- *Pågående pass* finns bara lokalt på enheten (`localStorage`), så det överlever en omladdning men syns inte på andra enheter.
- *Motorn* (`src/lib/timer.ts`) är rena funktioner: `phaseAt(plan, förfluten tid)` ger fas, rond och tid kvar. Tiden räknas som nu − start − summan av pauser, aldrig genom att räkna tick. Därför visar klockan rätt även efter att appen legat i bakgrunden.
- *Ljud* (`src/lib/audio.ts`, `timerSound.ts`): arbete = ljus stigande tvåton, vila = lägre fallande ton, pip de sista 3 sekunderna i varje fas, tre stigande toner och en markering "Sista ronden" för passets sista arbetsrond, klart = det valda firandeljudet. Signalerna schemaläggs på AudioContext-klockan cirka 120 ms i förväg (inte med setTimeout). En signal som missats med mer än 0,25 s, till exempel medan skärmen var låst, spelas inte i efterhand. Volym och signalpaket ställs in per enhet under Inställningar → Intervalltimer. **Mute** (högtalarknappen på timerkortet och mellan Avsluta och Paus under passet, eller Inställningar) stänger av allt ljud från timern, även klart-ljudet, och kan slås av och på mitt i ett pass. Valet sparas per enhet tills du ändrar det; volymen behålls. Vibrationen på Android påverkas inte.
- Medan ett pass går ber appen om att skärmen hålls tänd (Wake Lock).

**Arkivera, inte radera.** En vana arkiveras (döljs, historiken sparas) och kan återställas. Permanent radering finns inte, eftersom en raderad rad inte når andra enheter i en synk som bygger på ändringstid.

### Widgetens åtkomst

Widgeten loggar inte in. Den anropar `habit_widget(p_token)` anonymt med en slumpad nyckel (UUID) som bara kan **läsa** dina icke-arkiverade vanor. Funktionen är `security definer` och returnerar bara data för nyckelns ägare. Byter du nyckel i appen slutar den gamla fungera direkt. Skriptet i Scriptable innehåller nyckeln, så behandla det som ett lösenord.

Widgeten kan inte bocka av en dag. Scriptable saknar knappar i widgets, och ett tryck öppnar appen i **Safari**, inte den installerade hemskärmsappen (iOS skickar inte webblänkar vidare till PWA:er). Bocka av i appen.

### Två kopior av räknelogiken

`widget/dagraknare-widget.cjs` har en egen kopia av `computeStats`, eftersom Scriptable inte kan importera från appen. `src/lib/stats.test.ts` kör 200 slumpade historier genom båda och kräver samma svar. Ändrar du räkningen i `stats.ts`: ändra i widgetfilen också, annars slår testet till.

## Begränsningar

- Widgeten är **ej provkörd på en riktig iPhone**. Den är skriven mot Scriptables dokumenterade API och logiken är testad i Node, men själva ritandet (storlekar, marginaler, låsskärmen) behöver ses på en enhet och kan behöva justeras.
- Widgeten uppdateras när iOS bestämmer (cirka var 30:e minut som mest). Appen kan inte tvinga fram en uppdatering.
- Ingen realtid mellan enheter: synk sker vid start, när appen kommer i förgrunden, när nätet återkommer och efter varje ändring.
- Intervalltimern är **ej provkörd på en riktig iPhone**. På iOS kan ljudet tystas av ringlägesknappen (tyst läge). Signaler spelas inte medan skärmen är låst eller appen ligger i bakgrunden. Wake Lock i hemskärmsappen kräver en nyare iOS. Efter en omladdning mitt i ett pass är ljudet låst tills du trycker någonstans. Vibration finns bara på Android.
- Inloggning med e-post och lösenord. Ingen återställning av lösenord är inbyggd i appen; använd Supabase-dashboarden.

## Ljud, version och uppdatering

- Ljudfilerna i `public/sounds/` kommer från paketet [uisfx](https://github.com/romainsimon/uisfx) (CC0, se `public/sounds/LICENSE-AUDIO.txt`). Applåder och konfettikanon är syntetiska (Web Audio).
- Versionen visas längst ned på startsidan, i inloggningen och i Inställningar: `package.json`-versionen plus commit och datum för bygget. Höj `version` i `package.json` vid större ändringar.
- Uppdatering: appen söker efter ny version vid start, när den kommer i förgrunden och var 30:e minut. Inställningar → Sök efter uppdatering gör det direkt. `public/_headers` gör att Cloudflare inte cachar `sw.js` och `index.html`.

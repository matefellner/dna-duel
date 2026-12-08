# DNS-párbaj — többjátékos mód, terv

*2026-12-08. Állapot: terv, jóváhagyásra vár. A játékszabályok forrása továbbra is `design.md` (v3).*

## Miről szól, és miért

A DNS-párbajt élőben, több gépről lehessen játszani barátokkal és idegenekkel is. A belépés egy React-alapú főoldalon történik: felhasználónév, generált kódú szobák, nyilvános szobalista. Cél továbbra is a szórakozás. A mostani egyjátékos mód (botok ellen) megmarad, ahogy van.

## Célok

- Főoldal: név megadása, új szoba (nyilvános vagy privát), belépés kóddal vagy linkkel, élőben frissülő nyilvános szobalista, „Egyedül, botok ellen” gomb.
- Egy szobában 1–4 ember; a szabad helyeken botok. Ugyanazok a szabályok, mint az egyjátékos v3-ban.
- Csalásbiztos: a kockát a szerver dobja, minden szabályt a szerver ellenőriz.
- Kilépő vagy tétlen játékos nem akasztja meg a meccset.
- Fut a fly.io-n.

## Nem célok (első változat)

- Fiók, jelszó, ranglista, statisztika, mentés.
- Chat (idegenek között moderálni kellene).
- Szerver-újraindítást túlélő szobák; több fly-gép.
- Belépés már futó meccsbe (csak a saját helyére való visszatérés).
- Mobilra optimalizálás (de mobilon se törjön szét a főoldal).

## Anti-célok (akkor is kudarc, ha technikailag működik)

- Bármit a kliens dönt el (dobás, találat, sebzés, tárgyfelvétel) — csalható.
- Egy lecsatlakozott vagy tétlen ember miatt a többiek várnak.
- Az egyjátékos mód elromlik, vagy szervert, fiókot, buildet kér.
- A többiek köre (ember vagy bot) követhetetlen: nem látszik, ki hova lépett, kire lőtt, mit dobott.

## Megkötések

- Az egyjátékos `index.html` + `rules.js` változatlanul fut `file://`-ból és a GitHub Pages-ről; a `design.md` megkötései rá továbbra is érvényesek. A „nincs szerver, nincs build” megkötést ez a terv **csak a többjátékos részre** írja felül.
- A `rules.js` közös: a szerver ugyanazt a fájlt tölti be (Node `vm`-mel, ahogy a `test.js`), nincs második példány. Csak visszafelé kompatibilisen bővülhet; a meglévő 52 teszt zöld marad, az egyjátékos viselkedés nem változik.
- Szerver: Node 22, egyetlen futásidejű függőség, a `ws`. Felület: Vite + React. Más függőség csak, ha nélküle sokkal több kód kellene.
- fly.io: **egyetlen gép** (a szobák memóriában élnek; két gép szétvágná őket). `Dockerfile` és `fly.toml` a repóban. Az első `fly launch` / `fly deploy` Máté fly-fiókján, az ő jóváhagyásával.
- Magyar felület, látható Auto / Világos / Sötét téma-kapcsoló, a mostani játék kinézete.
- Minden a meglévő `experiments/dna_game` repóban marad (Máté döntése).

## Megközelítések

1. **Saját Node szerver a fly.io-n, a szerver vezeti a játékot** — *választott.* A szerver futtatja a `rules.js`-t, a kliensek WebSocketen csak szándékot küldenek („lépek ide”, „rálövök”, „kör vége”), a szerver ellenőriz, dob, és visszaküldi az új állapotot. Ugyanez a szerver szolgálja ki a React oldalt. Egy app, egy deploy, adatbázis nélkül; a szabálymotor és tesztjei egy az egyben átjönnek.
2. Szerver csak közvetít, a házigazda böngészője futtatja a játékot — elvetve: ha a házigazda bezárja a lapot, vége a meccsnek, és ő csalhat. Idegenekkel ez nem jó.
3. Kész szolgáltatás (Supabase Realtime, PartyKit) — elvetve: a szabálymotort így is valakinek futtatnia kell, ez lényegében a 2. változat egy idegen platformon, és Máté a fly.io-t választotta.

## Felépítés

### Mappák
- Gyökér: a meglévő `index.html`, `rules.js`, `test.js` (a Pages innen szolgál, nem változik).
- `server/`: Node szerver — HTTP + WebSocket, szobák, körök, időzítők, botok. Kiszolgálja a megépített React oldalt, és `/solo/` alatt a meglévő `index.html` + `rules.js`-t változatlanul.
- `web/`: Vite + React — főoldal, várószoba, játéktábla.

### Szabálymotor-bővítés (`rules.js`)
- `newGame` kapjon opcionális helykiosztást (4 hely: név, ember vagy bot). Nélküle a mostani viselkedés.
- Többjátékos vége-feltétel: a meccs véget ér, ha legfeljebb egy figura él, vagy egy ember sem él már. A győztes (az utolsó élő, vagy senki) az állapotból kiolvasható. Az egyjátékos `win` / `lose` működés változatlan.
- Egy hely futás közben átválthat emberről botra és vissza (lecsatlakozás). A `botAction` bármelyik helyre működjön, ne feltételezze, hogy a 0-s az ember.

### Szobák
- Kód: 4 nagybetű, a könnyen összekeverhetők nélkül (nincs `I`, `O`, és számjegy sincs). Link: `/r/KXPT`.
- Állapotok: **várakozik → játékban → vége.** A nyilvános listában csak a várakozó, nem teli, nyilvános szobák látszanak. Belépni csak várakozó szobába lehet; futó meccsbe csak a saját helyére tér vissza valaki.
- A létrehozó a házigazda. Ha kilép a várószobából, a következő ember lesz az. A házigazda bármikor indíthat (akár egyedül is), a szabad helyekre botok ülnek.
- A meccs vége után a szoba visszaáll várakozóra, a házigazda új meccset indíthat.
- Megszűnés: várakozó szoba, ha kiürült; vége állapotú szoba 10 perc után; futó meccs, ha 2 percnél tovább egy ember sincs csatlakozva.
- Idegenek miatti korlátok: egy kapcsolat egyszerre egy szobában; a szobák számának és az üzenetek méretének/gyakoriságának felső határa (pontos számok az építőre).

### Név és azonosítás
- Fiók nincs. A böngésző `localStorage`-ban tárol egy véletlen azonosítót és a nevet.
- Név: 3–16 karakter, betű (ékezetes is), szám, szóköz, `_`, `-`; levágott szélekkel. Ha a szobában már foglalt, számot kap a végére.
- Az azonosító köti a helyet: ugyanaz a böngésző visszacsatlakozva visszakapja a figuráját.

### Kapcsolat
- Egy WebSocket a `/ws` úton, JSON üzenetek.
- Kliens → szerver: bemutatkozás (azonosító, név), szoba létrehozása (nyilvános/privát), belépés kóddal, kilépés, indítás, lépés (cél mező), lövés (célpont), kör vége.
- Szerver → kliens: nyilvános szobalista, szobaállapot (helyek: név, ember/bot, csatlakozva-e, melyik vagy te; házigazda; állapot), játékállapot, és mellette az animációhoz szükséges események (lépés útja, dobás, találat, sebzés, burst/pajzs, tárgyfelvétel, kör eleji dobás), valamint hibaüzenet.
- A szerver minden változás után a teljes játékállapotot küldi (a pályát nem: azt a kliens a sorrendből maga építi). Érvénytelen szándék → hibaüzenet, az állapot nem változik.

### Körök, időzítők, botok
- Kör elején a szerver dob. Ember körére 60 mp jut; lejártakor a kör magától véget ér. A visszaszámláló minden kliensen látszik: a szerver minden állapotküldésnél megadja, hány ezredmásodperc van még hátra, a kliens ebből számol vissza a saját órájával (nem a szerver és a kliens órájának összevetéséből). Mindig a szerver időzítője dönt. *(az én döntésem)*
- A botok körét a szerver akciónként, valódi szünettel hajtja végre (mint most a felületen): minden akció után azonnal kiküldi az eseményt és az új állapotot, a kliens pedig csak lejátssza, ami megérkezett. Így a kliensnek nem kell sort vezetnie, és mindenki ugyanazt látja ugyanakkor. *(az én döntésem)*
- Lecsatlakozás: rövid türelmi idő után a helyet bot veszi át (a név marad, „bot” jelzéssel). Visszacsatlakozáskor az ember visszakapja.
- A kiesett ember nézőként bent marad a meccs végéig.

### Felület
```
DNA Duel                                [Auto|Világos|Sötét]
Neved: [ Máté________ ]

[ + Új szoba ]   [ Belépés kóddal: ____ ]   [ Egyedül, botok ellen ]

Nyitott szobák
  KXPT   Anna        2/4   várakozik     [Belépek]
  MRWD   béla99      1/4   várakozik     [Belépek]
```
- Főoldal: mint fent. Az „Egyedül” a `/solo/`-ra visz.
- `/r/KXPT` link: ha még nincs név, előbb azt kéri, aztán belép. Ha a szoba már játékban van (és ennek a böngészőnek nincs benne helye), vagy teli, vagy nem létezik: rövid üzenet („A meccs már fut” / „A szoba megtelt” / „Nincs ilyen szoba”), és vissza a főoldalra. Kívülálló néző nincs. *(az én döntésem)*
- Várószoba: a négy hely, „Link másolása” gomb, nyilvános/privát jelzés, „Indítás” (csak a házigazdának).
- Játék: a tábla a mostani kinézettel (SVG, figurák, jelvények, tárgyak visszaszámlálóval), panelen játékosok + bónuszok, eseménynapló, kör-visszaszámláló, „Kör vége”. Mindenkinél a saját figurája a „Te”. Lépés és lövés kattintással, ahogy most. A „Szabályok” tutorial itt is elérhető.
- Vége képernyő a győztessel, vissza a várószobába.

## Tesztelés

- A meglévő 52 teszt zöld.
- Szerver szobalogika `node:test`-tel, hálózat nélkül, vezérelt idővel: kódgenerálás, belépés, teli szoba, indítás botokkal, érvénytelen szándék elutasítása, időkorlát → kör vége, lecsatlakozás → bot, visszacsatlakozás azonosítóval, vége-feltétel, szobatakarítás.
- Egy végponttól végpontig teszt: két WebSocket kliens a futó szerveren létrehoz, belép, indít, és lejátszik egy-egy kört.
- Böngészős ellenőrzés helyben két lappal (két „játékos”), mindkét témában.

## Az építőre bízva

- Az üzenetek pontos alakja, mezőnevei.
- Időzítések (bot-szünet, türelmi idő), a korlátok pontos számai.
- A React oldal szerkezete, állapotkezelés (külön könyvtár nélkül, ha megoldható), stílusok.
- Hogyan kerül át a mostani tábla-rajzoló kód a React táblába.
- fly régió (Európa, pl. `fra`), `Dockerfile` és `fly.toml` részletei.

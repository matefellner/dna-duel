# DNA Duel (DNS-párbaj)

Körökre osztott lövöldözés egy DNS-szakaszon, egyedül, 3 gépi ellenfél ellen.

**Játék:** https://matefellner.github.io/dna-duel/ (vagy töltsd le, és nyisd meg az `index.html`-t)

## Szabályok röviden

A játékban is megnézheted: **Szabályok** gomb a fejlécben (első megnyitáskor magától feljön).

- Te + 3 bot, mindenki mindenki ellen. Az nyer, aki utolsóként áll; ha te esel ki, vége.
- Kör elején dobsz egy kockával: annyi akciód van, amennyit dobtál. Ami megmarad, elvész.
- **Lépés:** kötésenként 1 akció. Foglalt mezőn át lehet haladni, de megállni nem.
- **Lövés:** 2 akció, legfeljebb 3 kötés távolságra. Talál, ha dobás + támadó bónusz > távolság + védő bónusz; lőtávon belül a 6-os mindig talál. Sebzés 1, mindenki 4 élettel indul.
- **Bázisok** (egy-egy szoba a két szál között). A bónusz csak addig él, amíg a bázison állsz:
  - **A**denin (Álca): téged 1-gyel nehezebb eltalálni.
  - **T**imin (Találat): 1-gyel könnyebben találsz.
  - **C**itozin (Céltávcső): 1-gyel messzebbre lősz.
  - **G**uanin (Golyó): 1-gyel nagyobbat sebzel.
- Mindenki egy foszfáton (P) kezd.
- **Tárgyak** a foszfátok két szélső oxigénjén; rálépéssel, ingyen veszed fel. Felvétel után 4 kör múlva újratermelődnek (az oxigénen visszaszámláló):
  - **+1 élet** (legfeljebb 4-ig), **fegyver** (+1 lőtáv, egyszerre egy),
  - **burst**: +3 töltet (legfeljebb 9); minden lövés egyet elhasznál, és amíg van töltet, dupla sebzést ad,
  - **gyorsítás**: +1 ingyen lépés körönként, 5 saját körön át; halmozható, csak lépésre,
  - **pajzs**: elnyeli a következő találatot, aztán eltörik; amíg nálad van, 1-gyel kevesebb akciót kapsz (legalább 1). Egyszerre egy.
- A bónuszok (fegyver, burst-töltet, gyorsítás, pajzs) jelvényként látszanak a figurákon és oldalt a panelen.

## Többjátékos

Körökre osztott többjátékos mód (legfeljebb 4 fő), szobákban. Az egyjátékos oldal változatlan marad GitHubon és a `/solo/` útvonalon.

### Hogyan működik

- Szobát kóddal vagy linkkel lehet csatlakozni; a nyilvános szobák a főoldalon láthatók.
- Ha valamelyik ülőhely üres, bot tölti ki.
- Körönként 60 másodperc van; ha lejár, a kör automatikusan lezárul.
- Ha lecsatlakozol, egy bot veszi át a helyedet; ha visszatérsz, folytathatod ott, ahol abbahagytad.

### Helyi fejlesztés

```bash
npm install

# Vite fejlesztői szerver (5173) + Node szerver (8790):
npm run dev

# Vagy gyártási build + indítás:
npm run build && npm start  # → http://localhost:8790
```

### Tesztek

```bash
npm test
```

### Deploy (fly.io)

```bash
# Első alkalommal (egyszer kell):
fly launch --no-deploy

# Minden deploy:
fly deploy --ha=false   # egy gép kötelező; a szobák memóriában élnek
```

## Fejlesztés

- `rules.js`: a pálya, a szabályok és a botok, DOM nélkül.
- `index.html`: az egyjátékos felület.
- `server/`: Node WebSocket-szerver (szobák, hub).
- `web/`: React kliens (többjátékos felület).
- `design.md`: az egyjátékos terv.
- `design-multiplayer.md`: a többjátékos terv.
- Tesztek: `npm test`

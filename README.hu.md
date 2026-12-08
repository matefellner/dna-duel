# DNS-párbaj (DNA Duel)

Körökre osztott lövöldözés egy DNS-szakaszon — egyedül 3 bot ellen, vagy többjátékos módban (2–4 játékos).

**Játék (egyjátékos):** https://matefellner.github.io/dna-duel/

Az angol verzióért lásd: [README.md](README.md).

## Szabályok röviden

A játékban is megnézheted: **Szabályok** gomb a fejlécben (első megnyitáskor automatikusan feljön).

- Te + legfeljebb 3 bot (vagy más játékos), mindenki mindenki ellen. Az nyer, aki utolsóként áll.
- Kör elején dobsz egy kockával: annyi **akciód** van, amennyit dobtál. Ami megmarad, elvész.
- **Lépés:** kötésenként 1 akció. Foglalt mezőn át lehet haladni, de megállni nem.
- **Lövés:** 2 akció, legfeljebb 3 kötés távolságra (a szál mentén mérve). Talál, ha dobás + támadó bónusz > távolság + védő bónusz; lőtávon belül a 6-os mindig talál. Sebzés 1; mindenki 4 élettel indul.
- **Bázisok** (szobák a két szál között). A bónusz csak addig él, amíg a bázison állsz:
  - **A**denin — **Álca**: védő bónusz +1 (nehezebb eltalálni)
  - **T**imin — **Távcső**: lőtáv +1 (egy kötéssel messzebbre lősz)
  - **C**itozin — **Célzás**: támadó bónusz +1 (könnyebben találsz)
  - **G**uanin — **Golyó**: sebzés +1 (2-t sebzel 1 helyett)
- Mindenki egy foszfáton (P) kezd. Tárgyak az oxigéneken spawnolnak; rálépsz, és felszeded ingyen.

## Tárgyak

| Tárgy | Hatás |
|-|-|
| +1 élet | Visszatölt 1 életet, legfeljebb 4-ig. |
| Fegyver | +1 lőtáv. Egyszerre egy lehet nálad. |
| Burst | +3 töltet (legfeljebb 9). Minden lövés egyet fogyaszt; töltettel dupla sebzés. |
| Gyorsítás | +1 ingyen lépés körönként, 5 saját körön át. Halmozható; csak lépésre. |
| Pajzs | Elnyeli a következő találatot, aztán eltörik. Amíg nálad van: −1 akció/kör (min. 1). |

## Bot-személyiségek

| Profil | Viselkedés |
|-|-|
| Sniper | A legjobb találati esélyű ellenfelet célozza. |
| Rusher | A legközelebbi ellenfélt üldözi agresszívan. |
| Cautious | Kerüli az alacsony életpontot; fedezéket keres. |
| Hunter | A legsebezhetőbb ellenfélt vadássza. |

## Egyjátékos mód

Nyisd meg az `index.html`-t közvetlenül a böngészőben — nincs szükség szerverre.

## Többjátékos mód

A multiplayer kliens a `web/` mappában, a szerver a `server/` mappában van.

```bash
# Függőségek telepítése
npm install

# Szerver indítása (alapértelmezett port: 8080)
npm start          # vagy: node server/hub.js

# Kliens megnyitása
open http://localhost:8080
```

A felhasználói felületen **HU / EN** nyelvválasztás érhető el (gomb a fejlécben, minden képernyőn).

## Fejlesztői beállítás

```bash
npm install
npm start          # szerver :8080-on, statikus fájlkiszolgálással
cd web && npx vite # hot-reload dev szerver :5173-on (WS-t :8080-ra proxyzza)
npm test           # összes teszt futtatása
npm run build      # web kliens produkciós buildje
```

# DNA Duel (DNS-párbaj)

Körökre osztott lövöldözés egy DNS-szakaszon, egyedül, 3 gépi ellenfél ellen.

**Játék:** https://matefellner.github.io/dna-duel/ (vagy töltsd le, és nyisd meg az `index.html`-t)

## Szabályok röviden

- Kör elején dobsz egy kockával, és annyi akciód van, amennyit dobtál.
- **Lépés:** kötésenként 1 akció. **Lövés:** 2 akció, legfeljebb 3 kötés távolságra. Akkor találsz, ha a dobásod nagyobb a távolságnál. A 6-os mindig talál.
- Mindenki 4 élettel indul. Az nyer, aki utolsóként marad életben.
- **Bázisok** (szobák a két szál között). A bónusz csak addig él, amíg a bázison állsz:
  - **A**denin (Álca): téged 1-gyel nehezebb eltalálni.
  - **T**imin (Találat): 1-gyel könnyebben találsz.
  - **C**itozin (Céltávcső): 1-gyel messzebbre lősz.
  - **G**uanin (Golyó): 1-gyel nagyobbat sebzel.
- Mindenki egy foszfáton (P) kezd.
- **Tárgyak** a foszfátok két szélső oxigénjén; felvétel után 4 kör múlva újratermelődnek (az oxigénen visszaszámláló):
  - **+1 élet** (max 4), **fegyver** (+1 lőtáv),
  - **burst**: a következő 3 lövésed dupla sebzést ad,
  - **gyorsítás**: +1 ingyen lépés az adott körben.

## Fejlesztés

- `rules.js`: a pálya, a szabályok és a botok, DOM nélkül.
- `index.html`: a felület.
- `design.md`: a terv.
- Tesztek: `node --test test.js`

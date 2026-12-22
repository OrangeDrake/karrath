# KARRATH: Války o koření

Strategie v reálném čase ve stylu klasických pouštních RTS. Běží v prohlížeči, bez instalace a bez internetu.

**Spuštění:** dvojklik na `index.html` (Chrome, Edge nebo Firefox).

## Co ve hře je

- 4 frakce, každá se 4 unikátními jednotkami, pasivní výhodou a superzbraní
- 12 společných jednotek; schopnost má každá jednotka kromě transportéru a používá ji sama, jen stavební dvůr rozkládáte ručně; pravým tlačítkem na ikonu se automatika vypne
- těžba koření, energie, výzkum, písční červi, zkušenosti jednotek
- počítačoví protivníci s volitelnou obtížností, 2 až 4 hráči, týmy
- generátor náhodných map: 5 typů krajiny, 4 prostředí, velikost, hory, koření, červi, souměrnost; stejné semínko se stejným nastavením dá stejnou mapu

## Ovládání

| Akce | Ovládání |
| --- | --- |
| Výběr, výběr více | levé tlačítko, tažení |
| Pohyb, útok, těžba | pravé tlačítko |
| Útok za pohybu | A, pak levé tlačítko |
| Zastavit, rozptýlit | S, X |
| Schopnosti | Q, W, E, R, T, F |
| Celá armáda | Tab |
| Uložit a vyvolat skupinu | Shift + číslo, číslo |
| Na základnu | H |
| Přiblížení | kolečko myši |
| Pauza a nabídka | Esc |

Úplný přehled je ve hře pod tlačítkem Ovládání.

## Kód

Čistý JavaScript bez sestavování a bez obrázků; grafika i zvuk vznikají výpočtem. Čísla jednotek a budov jsou v `js/data.js`, schopnosti v `js/abilities.js`, generátor map v `js/mapgen.js`.

## Testy (Node.js)

```
node test/abilities.js            účinek schopností, zbraní a superzbraní
node test/duel.js 25 normal       zápasy počítače proti počítači
node test/balance.js 10 normal    turnaj frakcí (několik minut, 14 vláken)
```

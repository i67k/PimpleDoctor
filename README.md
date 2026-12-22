# PimpleDoctor

Ein 3D-Spiel für den Browser: Mitesser und Pickel ausdrücken, allein oder zusammen. Läuft auf Handy und Computer, ohne Installation und ohne Konto.

**Spielen:** https://i67k.github.io/PimpleDoctor/ (sobald GitHub Pages eingeschaltet ist, siehe unten)

## So geht's

- **Mitesser** (schwarz): gedrückt halten, bis alles raus ist. Du kannst beim Halten weiterwischen.
- **Pickel** (gelb): gedrückt halten, bis er platzt. Loslassen im grünen Bereich gibt Extrapunkte.
- **Goldpore**: schnell sein, bevor sie zugeht.
- Eine lange Kombo bringt dich in den Modus „Locked in“.

| Modus | |
|---|---|
| Praxis | 12 Patienten, je 60 Sekunden, bis zu 3 Sterne |
| Zusammen spielen | Duell oder Team, bis zu 6 Leute, per Link, Code oder offenem Raum, mit Bots |
| Patient des Tages | für alle dasselbe Gesicht |
| Zen | ohne Uhr |

## Auf GitHub Pages stellen

1. Repository öffentlich machen (oder GitHub Pro nutzen).
2. **Settings → Pages → Deploy from a branch**, Branch wählen, Ordner `/ (root)`, speichern.

Es gibt keinen Build-Schritt. Alle Dateien liegen fertig im Repository.

## Entwickeln

```bash
npm start   # http://localhost:8080
npm test    # Spielregeln, Node 20 oder neuer
```

- `js/sim.js` Regeln, `js/game.js` Eingabe und Ablauf, `js/room.js` und `js/net.js` Mehrspieler
- `js/model.js`, `js/skin.js`, `js/hair.js`, `js/character.js` die Gesichter
- `js/patients.js` Aussehen der Patienten (Haut, Haare, Kleidung, Akne)
- `tools/bake_face.py` erzeugt `assets/face` und `js/spots.js` aus [ICT-FaceKit](https://github.com/USC-ICT/ict-facekit), `tools/portraits.mjs` die Porträts

## Mehrspieler

Die Browser verbinden sich direkt (WebRTC). Zum Finden dient der öffentliche Vermittlungsserver von PeerJS. Mitspieler können technisch deine IP-Adresse sehen. In sehr strengen Netzen (Schule, Firma) kann die Verbindung blockiert sein.

## Lizenzen

Alle fremden Teile dürfen frei genutzt werden, auch kommerziell. Ihre Lizenztexte müssen dabei bleiben, sie liegen neben den Dateien.

| Teil | Lizenz |
|---|---|
| Kopfformen: ICT-FaceKit, © 2020 USC Institute for Creative Technologies | MIT |
| Three.js, PeerJS | MIT |
| Schriften Bagel Fat One, Figtree | SIL Open Font License |
| Haut, Augen, Haare, Kleidung, Geräusche, Musik | eigener Code, keine fremden Aufnahmen |

Alle Patienten sind erfundene Figuren. Echte Pickel bitte in Ruhe lassen.

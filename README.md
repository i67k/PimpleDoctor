# PimpleDoctor

Ein 3D-Spiel für den Browser: Mitesser und Pickel ausdrücken, allein oder zusammen. Läuft auf Handy und Computer, ohne Installation und ohne Konto.

**Spielen:** https://i67k.github.io/PimpleDoctor/

## Die Werkzeuge

| Taste | Werkzeug | Wofür |
|---|---|---|
| 1 | Finger | schnell und einfach: Mitesser, weiße Pickel und dicke Pfropfen drücken und halten |
| 2 | Dampfgerät | aufs Gesicht halten, öffnet die Poren: alles geht leichter und tut weniger weh |
| 3 | Nadel | weiße Pickel und Zysten anstechen, Grießkörner entfernen |
| 4 | Schlinge | auf Mitesser und geöffnete Pickel drücken und halten, loslassen, wenn der Ring grün ist |
| 5 | Pinzette | eingewachsene Haare und dicke Pfropfen packen und **langsam** wegziehen |
| 6 | Nasenstreifen | aufkleben, trocknen lassen, langsam zur Seite abziehen |
| 7 | Sauger | über Mitesser fahren oder angestochene Zysten leeren, nicht stehen lassen |
| 8 | Tuch | behandelte Stellen abwischen |
| 9 | Creme | abgewischte Stellen beruhigen |

- Nadel und Schlinge bringen mehr Punkte als die Finger. Eine Zyste braucht drei Schritte: anstechen, leer drücken, den Sack mit der Pinzette herausziehen.
- Auf dem Handy zeigt eine Lupe über dem Finger, wo du drückst.
- Falsches Werkzeug, zu langes Drücken und hastiges Ziehen machen den Patienten wütend. Ist die **Wut-Leiste** voll, ist er K.O.: Er heult Rotz und Wasser, und die Runde ist ohne Sterne vorbei (mit Mitspielern geht es nach dem Heulen weiter).
- Neben dem Gesicht ziehen (oder rechte Maustaste, oder zwei Finger) dreht den Kopf, Mausrad oder zwei Finger zoomen, Taste 0 setzt zurück.
- Wer nicht selbst wählen will: Einstellungen, „Werkzeug automatisch wählen“.
- Eine lange Kombo bringt dich in den Modus „Locked in“.

| Modus | |
|---|---|
| Praxis | 12 Patienten, je 90 Sekunden, bis zu 3 Sterne |
| Zusammen spielen | Duell oder Team, bis zu 6 Leute, per Link, Code oder offenem Raum, mit Bots |
| Patient des Tages | für alle dasselbe Gesicht |
| Ohne Timer | jeder Patient frei wählbar, Schluss nur bei K.O. oder über Pause, Fertig |

## Auf GitHub Pages stellen

Ist eingerichtet. Für eine Kopie:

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
- `js/tools.js`, `js/strip.js` die Instrumente, `js/blemish.js` Mitesser, Pickel und Zysten, `js/fx.js` alles, was herauskommt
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

# Kemmler Weihnachtsquiz – Live für bis zu 300 Handys

Jeder spielt auf dem eigenen Handy: QR-Code scannen, Namen eingeben, mitspielen.

- **Beamer / Spielleitung:** `host.html`
- **Mitspieler (Handy):** `index.html` (öffnet sich über den QR-Code)
- **Unverändertes Original-Quiz:** `original/index.html` (außerdem als Branch und Tag `original` gesichert)

## So läuft ein Spiel

1. Die Spielleitung öffnet `host.html` am Laptop, der am Beamer hängt, und klickt „Spiel anlegen“.
2. Auf dem Beamer erscheint ein **QR-Code**. Alle scannen ihn, geben ihren **Namen** ein und tippen „Mitspielen“.
3. Sobald **300 Personen** (einstellbar) angemeldet sind, startet das Quiz automatisch.
   Sind es weniger, startet die Spielleitung mit **„Jetzt starten“**.
4. Jede Frage erscheint auf allen Handys. Die Auflösung kommt, sobald **alle geantwortet haben oder 30 Sekunden um sind**.
5. Nach jeder Frage gibt es zuerst die **Auflösung** (richtige Antwort, wie viele richtig lagen, wer am schnellsten richtig war)
   und dann die **Top 10** (links Name, rechts Punkte). Die Top 10 sieht man auf dem Beamer und auf jedem Handy, und jeder sieht dort auch seinen eigenen Platz.
6. Zum Schluss werden Platz 3, 2 und 1 auf dem Podest aufgedeckt. Die gesamte Rangliste lässt sich als Excel-Liste (CSV) speichern.

**Punkte:** Jede richtige Antwort gibt 1 Punkt, wie im Original. Bei Gleichstand liegt vorne, wer insgesamt schneller richtig geantwortet hat.

**Automatisch weiter:** Ist der Schalter an (Standard), läuft das Quiz von selbst weiter: Auflösung 8 Sekunden, Top 10 8 Sekunden, dann die nächste Frage.
Oben rechts lässt er sich jederzeit aus- und wieder einschalten. Ist er aus, geht es per Klick oder mit Enter weiter.

## Einmalige Einrichtung (ca. 15 Minuten)

Damit 300 Handys gleichzeitig mitspielen können, braucht das Quiz eine kleine Online-Datenbank. Dafür nutzen wir **Google Firebase**.
Für ein Spiel mit 300 Personen reicht der kostenlose Tarif.

### 1. Firebase-Projekt anlegen
1. <https://console.firebase.google.com> öffnen, mit einem Google-Konto anmelden und auf **„Projekt erstellen“** klicken, z. B. mit dem Namen `kemmler-weihnachtsquiz`. Google Analytics wird nicht gebraucht.
2. **Build → Authentication → Jetzt starten → Anmeldemethode → „Anonym“ aktivieren.**
3. **Build → Firestore Database → Datenbank erstellen**, Standort `europe-west3 (Frankfurt)`, im **Produktionsmodus** starten.
4. In Firestore den Reiter **„Regeln“** öffnen, den Inhalt von [`firestore.rules`](firestore.rules) einfügen und auf **„Veröffentlichen“** klicken.
5. **Projekteinstellungen (Zahnrad) → Allgemein → „Meine Apps“ → Web-Symbol `</>`**: App registrieren (Hosting nicht nötig).
   Den angezeigten `firebaseConfig`-Block kopieren und in [`js/config.js`](js/config.js) statt `null` eintragen.
   Diese Werte sind nicht geheim, sie stehen in jeder Firebase-Webseite. Die Sicherheit kommt aus den Regeln in Schritt 4.

### 2. Seite online stellen (GitHub Pages)
1. Im GitHub-Repository: **Settings → Pages → Build and deployment → Source: „Deploy from a branch“, Branch `main`, Ordner `/ (root)` → Save.**
2. Nach 1–2 Minuten ist das Quiz erreichbar unter
   `https://abeleluzian-creator.github.io/Weihnachtsquiz-Kemmler/host.html`.
   Der QR-Code auf dem Beamer zeigt automatisch auf die richtige Mitspieler-Seite.

### 3. Vorher ausprobieren
- **Ohne Firebase (Demo-Modus):** Solange `js/config.js` leer ist, läuft alles nur in einem Browser.
  Öffne `host.html` und die Mitspieler-Seite in weiteren Tabs desselben Browsers.
- **Mit Firebase:** Spiel anlegen, mit 2–3 Handys beitreten und mit „Jetzt starten“ beginnen. Danach mit „Neues Spiel“ ein frisches Spiel für die Feier anlegen.

## Gut zu wissen
- Der **Laptop der Spielleitung** steuert das Spiel. Diesen Tab während des Spiels offen lassen.
  Nach einem Neuladen geht es an derselben Stelle weiter, solange es derselbe Browser ist.
- **Handys** dürfen neu laden: Name und Punkte bleiben erhalten. Wer später dazukommt, kann noch einsteigen (Knopf „QR-Code“ oben rechts).
- **Kosten:** Ein Spiel mit 300 Personen braucht etwa 40.000 Lesezugriffe. Kostenlos sind 50.000 pro Tag.
  Wer am selben Tag noch eine große Probe machen will, stellt das Projekt auf den Tarif „Blaze“ (Abrechnung nach Verbrauch). Ein Spiel kostet dort nur wenige Cent.
- **Öffentliches Repository:** Die Fragen samt Lösungen stehen in `js/questions.js` und sind damit für jeden sichtbar, der das Repository findet.
  Die Handy-Seite selbst lädt die Lösungen nicht, sie bekommt jede Lösung erst bei der Auflösung.

## Dateien
| Datei | Inhalt |
|---|---|
| `host.html`, `js/host.js` | Beamer-Ansicht und Spielsteuerung |
| `index.html`, `js/play.js` | Handy-Ansicht |
| `js/questions.js` | die 20 Fragen (aus dem Original übernommen) |
| `js/backend.js` | Verbindung zu Firebase und Demo-Modus |
| `js/config.js` | Firebase-Zugangsdaten (einmalig eintragen) |
| `firestore.rules` | Sicherheitsregeln: eine Antwort pro Person und Frage, nur solange die Frage offen ist |
| `js/vendor/` | Firebase-SDK und QR-Code-Bibliothek (MIT- bzw. Apache-Lizenz), lokal mitgeliefert |
| `original/index.html` | das unveränderte Original-Quiz |

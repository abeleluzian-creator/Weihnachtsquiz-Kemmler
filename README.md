# Kemmler Weihnachtsquiz – Live für bis zu 300 Handys

Jeder spielt auf dem eigenen Handy: QR-Code scannen, Namen eingeben, mitspielen.

- **Beamer / Spielleitung:** `host.html`
- **Mitspieler (Handy):** `index.html` (öffnet sich über den QR-Code)
- **Unverändertes Original-Quiz:** `original/index.html` (außerdem im Branch `original` gesichert)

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

## Online stellen auf Render (empfohlen, ca. 5 Minuten)

Render startet den mitgelieferten kleinen Server (`server.js`). Er liefert die Webseiten aus und führt das Live-Spiel für alle Handys.
Eine zusätzliche Datenbank ist **nicht** nötig.

1. Auf <https://render.com> mit dem GitHub-Konto anmelden (**„Sign in with GitHub“**).
2. **New → Blueprint** wählen, das Repository **Weihnachtsquiz-Kemmler** auswählen und auf **„Apply“** klicken.
   Render liest die Einstellungen aus [`render.yaml`](render.yaml): Node, Region Frankfurt, kostenloser Tarif.
   *Alternativ:* **New → Web Service** → Repository wählen → Runtime **Node**, Build Command `npm install`, Start Command `npm start`, Instance Type **Free**.
3. Nach 2–3 Minuten steht oben die Adresse, z. B. `https://kemmler-weihnachtsquiz.onrender.com`.
   - **Beamer / Spielleitung:** `https://…onrender.com/host.html` (kurz: `/beamer`)
   - **Mitspieler:** kommen über den QR-Code auf dem Beamer automatisch auf die richtige Seite.

### Wichtig für den Abend
- **Kostenloser Tarif schläft ein:** Nach 15 Minuten ohne Besucher legt Render den Server schlafen, und der erste Aufruf dauert dann etwa eine Minute.
  Öffne die Beamer-Seite deshalb **10 Minuten vor Beginn**. Während des Spiels bleibt der Server wach.
  Wer ganz sichergehen will, stellt für den Abend auf den Tarif **„Starter“** (ca. 7 $ pro Monat, jederzeit kündbar).
- **Während der Feier nichts ins Repository hochladen.** Jede Änderung startet den Server neu, und das laufende Spiel ginge verloren (`autoDeploy` in `render.yaml`).
- Der Spielstand liegt nur im Arbeitsspeicher des Servers. Nach einem Neustart legt man mit „Neues Spiel“ einfach ein frisches Spiel an.

### Vorher ausprobieren
Beamer-Seite öffnen, Spiel anlegen, mit 2–3 Handys über den QR-Code beitreten und mit „Jetzt starten“ beginnen.
Danach mit „Neues Spiel“ ein frisches Spiel für die Feier anlegen.

<details>
<summary>Alternative ohne Render: GitHub Pages + Google Firebase</summary>

Die Seiten laufen auch als reine Webseite (z. B. GitHub Pages). Dann braucht es für das Live-Spiel **Google Firebase**:
1. Auf <https://console.firebase.google.com> ein Projekt erstellen.
2. **Authentication → Anmeldemethode → „Anonym“** aktivieren.
3. **Firestore Database** erstellen (Standort `europe-west3`, Produktionsmodus). Unter **„Regeln“** den Inhalt von [`firestore.rules`](firestore.rules) einfügen und veröffentlichen.
4. **Projekteinstellungen → Meine Apps → Web-App** registrieren. Den `firebaseConfig`-Block in [`js/config.js`](js/config.js) eintragen.
5. **GitHub → Settings → Pages** → Branch `main`, Ordner `/ (root)`.

Ohne Firebase und ohne Server läuft die Seite im **Demo-Modus**: nur in einem Browser, mehrere Tabs.
</details>

## Gut zu wissen
- Der **Laptop der Spielleitung** steuert das Spiel. Diesen Tab während des Spiels offen lassen.
  Nach einem Neuladen geht es an derselben Stelle weiter, solange es derselbe Browser ist.
- **Handys** dürfen neu laden: Name und Punkte bleiben erhalten. Wer später dazukommt, kann noch einsteigen (Knopf „QR-Code“ oben rechts).
- **Öffentliches Repository:** Die Fragen samt Lösungen stehen in `js/questions.js` und sind damit für jeden sichtbar, der das Repository findet.
  Die Handy-Seite selbst lädt die Lösungen nicht, sie bekommt jede Lösung erst bei der Auflösung.

## Dateien
| Datei | Inhalt |
|---|---|
| `host.html`, `js/host.js` | Beamer-Ansicht und Spielsteuerung |
| `index.html`, `js/play.js` | Handy-Ansicht |
| `js/questions.js` | die 20 Fragen (aus dem Original übernommen) |
| `server.js`, `package.json`, `render.yaml` | Live-Server für Render (Webseiten + Spiel per WebSocket) |
| `js/backend.js` | Verbindung zum Server, zu Firebase oder Demo-Modus |
| `js/config.js` | nur für die Firebase-Variante |
| `firestore.rules` | Sicherheitsregeln für die Firebase-Variante (der Server prüft dieselben Regeln) |
| `js/vendor/` | Firebase-SDK und QR-Code-Bibliothek (MIT- bzw. Apache-Lizenz), lokal mitgeliefert |
| `original/index.html` | das unveränderte Original-Quiz |

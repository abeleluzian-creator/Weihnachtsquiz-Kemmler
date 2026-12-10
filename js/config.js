// Firebase-Zugangsdaten für das Live-Quiz.
// So bekommst du sie: Firebase-Konsole → Projekteinstellungen → „Meine Apps“ → Web-App → „Konfiguration“.
// Diese Werte sind nicht geheim: Sie stehen in jeder Firebase-Webseite. Geschützt wird über firestore.rules.
// Solange hier null steht, läuft das Quiz im Demo-Modus (nur in einem Browser, zum Ausprobieren).
export const firebaseConfig = null;
/* Beispiel:
export const firebaseConfig = {
  apiKey: "AIza...",
  authDomain: "dein-projekt.firebaseapp.com",
  projectId: "dein-projekt",
  storageBucket: "dein-projekt.appspot.com",
  messagingSenderId: "123456789",
  appId: "1:123456789:web:abc123"
};
*/

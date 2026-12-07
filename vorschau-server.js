// Lokaler Vorschau-Server ohne Zusatzpakete: node vorschau-server.js → http://127.0.0.1:8100
"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");

const WURZEL = __dirname;
const PORT = 8100;
const TYPEN = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon"
};

http.createServer((anfrage, antwort) => {
  let pfad = decodeURIComponent(new URL(anfrage.url, "http://127.0.0.1").pathname);
  if (pfad.endsWith("/")) pfad += "index.html";
  const datei = path.join(WURZEL, pfad);

  // Nur Dateien innerhalb des Projektordners ausliefern, keine Steuerdateien
  if (!datei.startsWith(WURZEL + path.sep) || /[\\/]\./.test(pfad) || !TYPEN[path.extname(datei)]) {
    antwort.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return antwort.end("Nicht gefunden");
  }

  fs.readFile(datei, (fehler, inhalt) => {
    if (fehler) {
      antwort.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return antwort.end("Nicht gefunden");
    }
    antwort.writeHead(200, { "Content-Type": TYPEN[path.extname(datei)], "Cache-Control": "no-cache" });
    antwort.end(inhalt);
  });
}).listen(PORT, "127.0.0.1", () => {
  console.log("Vorschau: http://127.0.0.1:" + PORT);
});

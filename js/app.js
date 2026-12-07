/* Wetter-App – Ortssuche über die Open-Meteo-Geocoding-API */
"use strict";

(function () {
  var GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search";
  var CACHE_DAUER_MS = 15 * 60 * 1000; // 15 Minuten
  var CACHE_PRAEFIX = "wetter-cache:";
  var ZEITLIMIT_MS = 8000;

  /* ---------- 1. Abfrage mit Zwischenspeicher ---------- */

  // Liest einen gespeicherten Eintrag; abgelaufene oder kaputte Einträge zählen nicht.
  function ausCacheLesen(url) {
    try {
      var roh = localStorage.getItem(CACHE_PRAEFIX + url);
      if (!roh) return null;
      var eintrag = JSON.parse(roh);
      if (Date.now() - eintrag.zeit > CACHE_DAUER_MS) {
        localStorage.removeItem(CACHE_PRAEFIX + url);
        return null;
      }
      return eintrag.daten;
    } catch (e) {
      return null; // gesperrter oder kaputter Speicher: einfach neu abfragen
    }
  }

  function inCacheSchreiben(url, daten) {
    try {
      localStorage.setItem(CACHE_PRAEFIX + url, JSON.stringify({ zeit: Date.now(), daten: daten }));
    } catch (e) {
      /* Speicher voll oder gesperrt: ohne Zwischenspeicher weiterarbeiten */
    }
  }

  // Fehlerarten: "netz" (keine Verbindung, Zeitlimit) und "api" (Antwort mit Fehlercode).
  function AbrufFehler(art) {
    this.art = art;
  }

  function holeJson(url) {
    var gespeichert = ausCacheLesen(url);
    if (gespeichert) return Promise.resolve(gespeichert);

    var steuerung = new AbortController();
    var timer = setTimeout(function () { steuerung.abort(); }, ZEITLIMIT_MS);

    return fetch(url, { signal: steuerung.signal })
      .catch(function () { throw new AbrufFehler("netz"); })
      .then(function (antwort) {
        if (!antwort.ok) throw new AbrufFehler("api");
        return antwort.json().catch(function () { throw new AbrufFehler("api"); });
      })
      .then(function (daten) {
        inCacheSchreiben(url, daten);
        return daten;
      })
      .finally(function () { clearTimeout(timer); });
  }

  function fehlertext(fehler) {
    if (fehler && fehler.art === "netz") {
      return "Keine Verbindung zu Open-Meteo. Bitte prüfen Sie Ihre Internetverbindung und versuchen Sie es erneut.";
    }
    return "Der Wetterdienst hat einen Fehler gemeldet. Bitte versuchen Sie es später erneut.";
  }

  /* ---------- 2. Wettercodes (WMO) auf Deutsch ---------- */

  // Codetabelle laut Open-Meteo-Doku (https://open-meteo.com/en/docs, „WMO Weather interpretation codes“)
  var WMO_TEXTE = {
    0: "Klarer Himmel",
    1: "Überwiegend klar",
    2: "Teilweise bewölkt",
    3: "Bedeckt",
    45: "Nebel",
    48: "Nebel mit Raureif",
    51: "Leichter Nieselregen",
    53: "Mäßiger Nieselregen",
    55: "Starker Nieselregen",
    56: "Leichter gefrierender Nieselregen",
    57: "Starker gefrierender Nieselregen",
    61: "Leichter Regen",
    63: "Mäßiger Regen",
    65: "Starker Regen",
    66: "Leichter gefrierender Regen",
    67: "Starker gefrierender Regen",
    71: "Leichter Schneefall",
    73: "Mäßiger Schneefall",
    75: "Starker Schneefall",
    77: "Schneegriesel",
    80: "Leichte Regenschauer",
    81: "Mäßige Regenschauer",
    82: "Heftige Regenschauer",
    85: "Leichte Schneeschauer",
    86: "Starke Schneeschauer",
    95: "Gewitter",
    96: "Gewitter mit leichtem Hagel",
    99: "Gewitter mit starkem Hagel"
  };

  function wetterText(code, istTag) {
    if (code === 0) return istTag ? "Sonnig" : "Klarer Himmel";
    return WMO_TEXTE[code] || "Unbekannte Wetterlage";
  }

  // WMO-Code → eigenes Symbol in images/ (nachts Mond statt Sonne)
  function symbolDatei(code, istTag) {
    var name;
    if (code === 0) name = istTag ? "sonne" : "mond";
    else if (code === 1 || code === 2) name = istTag ? "sonne-wolke" : "mond-wolke";
    else if (code === 3) name = "wolke";
    else if (code === 45 || code === 48) name = "nebel";
    else if (code >= 51 && code <= 55) name = "niesel";
    else if (code === 56 || code === 57 || code === 66 || code === 67) name = "gefrierender-regen";
    else if (code >= 61 && code <= 65) name = "regen";
    else if ((code >= 71 && code <= 77) || code === 85 || code === 86) name = "schnee";
    else if (code >= 80 && code <= 82) name = istTag ? "schauer" : "regen";
    else if (code >= 95) name = "gewitter";
    else name = "wolke";
    return "images/" + name + ".svg";
  }

  /* ---------- 3. Zahlen und Zeiten ---------- */

  // Gerundet, deutsches Format, ohne „-0“
  function zahl(wert) {
    var gerundet = Math.round(wert) + 0;
    return gerundet.toLocaleString("de-DE");
  }

  // Open-Meteo liefert mit timezone=auto Ortszeit als "2026-12-07T11:45"
  function uhrzeit(isoZeit) {
    return isoZeit.slice(11, 16) + " Uhr";
  }

  // Eine Nachkommastelle, z. B. "9,1"
  function zahl1(wert) {
    return (Math.round(wert * 10) / 10 + 0).toLocaleString("de-DE", { maximumFractionDigits: 1 });
  }

  var WOCHENTAGE = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

  // "2026-12-09" → "Heute", "Morgen" oder "Mi, 9.12."
  function tagesname(isoDatum, index) {
    if (index === 0) return "Heute";
    if (index === 1) return "Morgen";
    var teile = isoDatum.split("-").map(Number);
    var wochentag = new Date(Date.UTC(teile[0], teile[1] - 1, teile[2])).getUTCDay();
    return WOCHENTAGE[wochentag] + ", " + teile[2] + "." + teile[1] + ".";
  }

  // Einstufung des UV-Index nach WHO
  function uvStufe(wert) {
    var n = Math.round(wert);
    if (n <= 2) return n + " (niedrig)";
    if (n <= 5) return n + " (mäßig)";
    if (n <= 7) return n + " (hoch)";
    if (n <= 10) return n + " (sehr hoch)";
    return n + " (extrem)";
  }

  /* ---------- 4. Wetter: aktuell, 24 Stunden, 7 Tage ---------- */

  var FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
  var CURRENT_FELDER = "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day";
  var HOURLY_FELDER = "temperature_2m,precipitation_probability,weather_code,is_day";
  var DAILY_FELDER = "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,sunrise,sunset,uv_index_max";
  var abfrageNummer = 0; // verhindert, dass eine ältere, langsamere Antwort eine neuere überschreibt

  function setzeText(id, text) {
    document.getElementById(id).textContent = text;
  }

  // Wetterlage für den Farbverlauf der Hauptkarte (Klassen lage-… in css/app.css)
  function wetterlage(code, istTag) {
    if (code >= 95) return "gewitter";
    if (!istTag) return "nacht";
    if (code <= 2) return "sonnig";
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "schnee";
    if (code >= 51) return "regen";
    return "bewoelkt";
  }

  // Temperatur → Farbe von Blau (kalt) über Grün nach Orange und Rot (heiß); nur schmückend
  var TEMP_FARBEN = [[-10, [37, 99, 196]], [0, [43, 140, 210]], [10, [38, 150, 120]], [20, [232, 137, 28]], [30, [214, 69, 40]]];
  function tempFarbe(t) {
    var stufen = TEMP_FARBEN;
    if (t <= stufen[0][0]) return farbeText(stufen[0][1]);
    for (var i = 1; i < stufen.length; i++) {
      if (t <= stufen[i][0]) {
        var a = stufen[i - 1], b = stufen[i];
        var anteil = (t - a[0]) / (b[0] - a[0]);
        return farbeText(a[1].map(function (wert, k) { return wert + (b[1][k] - wert) * anteil; }));
      }
    }
    return farbeText(stufen[stufen.length - 1][1]);
  }

  function farbeText(rgb) {
    return "rgb(" + rgb.map(Math.round).join(",") + ")";
  }

  function zeigeAktuell(daten) {
    var c = daten.current;
    var e = daten.current_units || {};
    document.querySelector(".aktuell-karte").className = "karte aktuell-karte lage-" + wetterlage(c.weather_code, c.is_day === 1);
    setzeText("aktuell-zustand", wetterText(c.weather_code, c.is_day === 1));
    document.getElementById("aktuell-symbol").src = symbolDatei(c.weather_code, c.is_day === 1);
    setzeText("aktuell-temperatur", zahl(c.temperature_2m) + " " + (e.temperature_2m || "°C"));
    setzeText("aktuell-gefuehlt", zahl(c.apparent_temperature) + " " + (e.apparent_temperature || "°C"));
    setzeText("aktuell-feuchte", zahl(c.relative_humidity_2m) + " %");
    setzeText("aktuell-wind", zahl(c.wind_speed_10m) + " " + (e.wind_speed_10m || "km/h"));
    setzeText("aktuell-stand", "Stand: " + uhrzeit(c.time) + " Ortszeit");
    document.getElementById("aktuell").hidden = false;
  }

  function element(art, klasse, text) {
    var el = document.createElement(art);
    if (klasse) el.className = klasse;
    if (text != null) el.textContent = text;
    return el;
  }

  function bild(klasse, datei, alt, groesse) {
    var img = element("img", klasse);
    img.src = datei;
    img.alt = alt;
    img.width = groesse;
    img.height = groesse;
    return img;
  }

  // Waagrechter Balken als SVG (ohne style-Attribute, passend zur Content-Security-Policy).
  // anfang und breite in Prozent (0–100); rein schmückend, die Zahl steht daneben.
  var SVG_NS = "http://www.w3.org/2000/svg";
  // farben (optional): [Farbe links, Farbe rechts] als Verlauf über den gefüllten Teil
  var verlaufNummer = 0;
  function balken(klasse, fuellKlasse, anfang, breite, farben) {
    var svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", klasse);
    svg.setAttribute("viewBox", "0 0 100 6");
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    var fuellung = null;
    if (farben) {
      var id = "verlauf-" + (++verlaufNummer);
      var verlauf = svgElement("linearGradient", { id: id, gradientUnits: "userSpaceOnUse", x1: anfang, y1: 0, x2: anfang + breite, y2: 0 });
      verlauf.appendChild(svgElement("stop", { offset: 0, "stop-color": farben[0] }));
      verlauf.appendChild(svgElement("stop", { offset: 1, "stop-color": farben[1] }));
      var defs = svgElement("defs", {});
      defs.appendChild(verlauf);
      svg.appendChild(defs);
      fuellung = "url(#" + id + ")";
    }
    [["balken-grund", 0, 100], [fuellKlasse, anfang, breite]].forEach(function (teil, i) {
      var rechteck = document.createElementNS(SVG_NS, "rect");
      rechteck.setAttribute("class", teil[0]);
      rechteck.setAttribute("x", teil[1]);
      rechteck.setAttribute("y", 0);
      rechteck.setAttribute("width", teil[2]);
      rechteck.setAttribute("height", 6);
      rechteck.setAttribute("rx", 3);
      if (i === 1 && fuellung) rechteck.setAttribute("fill", fuellung);
      svg.appendChild(rechteck);
    });
    return svg;
  }

  function unsichtbar(text) {
    return element("span", "unsichtbar", text);
  }

  // Temperaturkurve über dem Stundenband. Spaltenmaße wie in css/app.css (.stunde 64 px, Abstand 4 px).
  // Rein schmückend (aria-hidden): dieselben Werte stehen als Zahlen in den Spalten.
  var SPALTE = 64, ABSTAND = 4, KURVE_HOEHE = 64, KURVE_RAND = 10;

  function svgElement(art, attribute) {
    var el = document.createElementNS(SVG_NS, art);
    Object.keys(attribute).forEach(function (name) { el.setAttribute(name, attribute[name]); });
    return el;
  }

  function zeichneKurve(temperaturen) {
    var band = document.querySelector(".stundenband");
    var alt = band.querySelector(".kurve");
    if (alt) alt.remove();
    if (temperaturen.length < 2) return;

    // Gerundete Werte, damit Kurve und Zahlen übereinstimmen
    var werte = temperaturen.map(function (t) { return Math.round(t); });
    var tief = Math.min.apply(null, werte);
    var hoch = Math.max.apply(null, werte);
    if (hoch - tief < 4) { // mindestens 4 °C Spanne, sonst wirken kleine Schwankungen übertrieben
      var mitte = (hoch + tief) / 2;
      tief = mitte - 2;
      hoch = mitte + 2;
    }
    var breite = werte.length * SPALTE + (werte.length - 1) * ABSTAND;
    function x(i) { return i * (SPALTE + ABSTAND) + SPALTE / 2; }
    function y(t) { return KURVE_RAND + (hoch - t) / (hoch - tief) * (KURVE_HOEHE - 2 * KURVE_RAND); }

    var svg = svgElement("svg", {
      "class": "kurve",
      width: breite,
      height: KURVE_HOEHE,
      viewBox: "0 0 " + breite + " " + KURVE_HOEHE,
      "aria-hidden": "true",
      focusable: "false"
    });

    // Senkrechter Farbverlauf: oben die Farbe der höchsten, unten die der tiefsten Temperatur
    var defs = svgElement("defs", {});
    [["kurve-farbe", 1], ["kurve-farbe-hell", 0.18]].forEach(function (teil) {
      var verlauf = svgElement("linearGradient", { id: teil[0], gradientUnits: "userSpaceOnUse", x1: 0, y1: y(hoch), x2: 0, y2: y(tief) });
      verlauf.appendChild(svgElement("stop", { offset: 0, "stop-color": tempFarbe(hoch), "stop-opacity": teil[1] }));
      verlauf.appendChild(svgElement("stop", { offset: 1, "stop-color": tempFarbe(tief), "stop-opacity": teil[1] }));
      defs.appendChild(verlauf);
    });
    svg.appendChild(defs);

    var punkte = werte.map(function (t, i) { return x(i) + "," + y(t).toFixed(1); });
    svg.appendChild(svgElement("polygon", {
      "class": "kurve-flaeche",
      fill: "url(#kurve-farbe-hell)",
      points: x(0) + "," + KURVE_HOEHE + " " + punkte.join(" ") + " " + x(werte.length - 1) + "," + KURVE_HOEHE
    }));

    // Frostgrenze, wenn 0 °C im Bereich liegt
    if (tief <= 0 && hoch >= 0) {
      var null_y = y(0).toFixed(1);
      svg.appendChild(svgElement("line", { "class": "kurve-null", x1: 0, y1: null_y, x2: breite, y2: null_y }));
      var beschriftung = svgElement("text", { "class": "kurve-text", x: 2, y: Math.max(Number(null_y) - 3, 12) });
      beschriftung.textContent = "0°";
      svg.appendChild(beschriftung);
    }

    svg.appendChild(svgElement("polyline", { "class": "kurve-linie", stroke: "url(#kurve-farbe)", points: punkte.join(" ") }));
    werte.forEach(function (t, i) {
      svg.appendChild(svgElement("circle", { "class": "kurve-punkt", fill: tempFarbe(t), cx: x(i), cy: y(t).toFixed(1), r: 3 }));
    });

    band.insertBefore(svg, band.firstChild);
  }

  // Index der aktuellen vollen Stunde in daten.hourly
  function stundenStart(daten) {
    var jetzt = daten.current.time.slice(0, 13) + ":00";
    var start = daten.hourly.time.findIndex(function (t) { return t >= jetzt; });
    return start < 0 ? 0 : start;
  }

  /* ---------- Was anziehen? (feste Regeln) ---------- */

  // Grundkleidung nach gefühlter Temperatur (gerundet, in °C): erste Zeile, deren „bis“ passt
  var KLEIDUNG_NACH_TEMPERATUR = [
    { bis: 0, text: "Winterjacke, Mütze und Handschuhe" },
    { bis: 9, text: "Warme Jacke und Schal" },
    { bis: 15, text: "Leichte Jacke oder Pullover" },
    { bis: 21, text: "Langarmshirt, eventuell eine dünne Jacke" },
    { bis: 27, text: "T-Shirt und leichte Hose" },
    { bis: Infinity, text: "Luftige Kleidung, viel trinken" }
  ];

  var KLEIDUNG_GRENZEN = {
    regenrisiko: 50,   // % in den nächsten Stunden
    vorschauStunden: 6,
    wind: 30,          // km/h
    uvCreme: 3,
    uvVoll: 6
  };

  var CODES_REGEN = [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99];
  var CODES_SCHNEE = [71, 73, 75, 77, 85, 86];
  var CODES_GLAETTE = [56, 57, 66, 67];

  function kleidungsTipps(daten) {
    var c = daten.current;
    var h = daten.hourly;
    var g = KLEIDUNG_GRENZEN;
    var start = stundenStart(daten);
    var codes = [c.weather_code].concat(h.weather_code.slice(start, start + g.vorschauStunden));
    var risiko = Math.max.apply(null, h.precipitation_probability.slice(start, start + g.vorschauStunden)
      .filter(function (p) { return p != null; }).concat([0]));
    var regnetJetzt = CODES_REGEN.indexOf(c.weather_code) >= 0;
    var wind = Math.round(c.wind_speed_10m);
    var tipps = [];

    var gefuehlt = Math.round(c.apparent_temperature);
    var grund = KLEIDUNG_NACH_TEMPERATUR.find(function (z) { return gefuehlt <= z.bis; });
    tipps.push({ text: grund.text, warum: "gefühlt " + zahl(gefuehlt) + " °C" });

    var regen = regnetJetzt || risiko >= g.regenrisiko;
    if (regen) {
      var regenGrund = regnetJetzt ? "es regnet gerade" : "Regenrisiko bis " + zahl(risiko) + " % in den nächsten " + g.vorschauStunden + " Stunden";
      if (wind >= g.wind) {
        tipps.push({ text: "Regenjacke statt Schirm", warum: regenGrund + ", Wind " + wind + " km/h" });
      } else {
        tipps.push({ text: "Regenschirm mitnehmen", warum: regenGrund });
      }
    } else if (wind >= g.wind) {
      tipps.push({ text: "Winddichte Jacke", warum: "Wind " + wind + " km/h" });
    }

    if (codes.some(function (k) { return CODES_SCHNEE.indexOf(k) >= 0; })) {
      tipps.push({ text: "Wasserfeste Schuhe mit gutem Profil", warum: "Schnee jetzt oder in den nächsten " + g.vorschauStunden + " Stunden" });
    }
    if (codes.some(function (k) { return CODES_GLAETTE.indexOf(k) >= 0; })) {
      tipps.push({ text: "Vorsicht Glätte: rutschfeste Schuhe", warum: "gefrierender Regen jetzt oder in den nächsten " + g.vorschauStunden + " Stunden" });
    }

    var uv = Math.round(daten.daily.uv_index_max[0]);
    if (c.is_day === 1 && uv >= g.uvVoll) {
      tipps.push({ text: "Sonnencreme, Sonnenbrille und Kopfbedeckung", warum: "UV-Index heute " + uv });
    } else if (c.is_day === 1 && uv >= g.uvCreme) {
      tipps.push({ text: "Sonnencreme", warum: "UV-Index heute " + uv });
    }

    return tipps;
  }

  function zeigeKleidung(daten) {
    var liste = document.getElementById("kleidung-liste");
    liste.textContent = "";
    kleidungsTipps(daten).forEach(function (tipp) {
      var eintrag = element("li", "kleidungstipp", tipp.text);
      eintrag.appendChild(element("span", "leise", " – " + tipp.warum));
      liste.appendChild(eintrag);
    });
    document.getElementById("kleidung").hidden = false;
  }

  // 24 Einträge ab der aktuellen vollen Stunde, als waagrechtes Band
  function zeigeStunden(daten) {
    var h = daten.hourly;
    var start = stundenStart(daten);

    var liste = document.getElementById("stunden-liste");
    liste.textContent = "";
    h.time.slice(start, start + 24).forEach(function (zeit, i) {
      var k = start + i;
      var regen = h.precipitation_probability[k];
      var eintrag = element("li", "stunde");
      eintrag.appendChild(element("span", "stunde-zeit", i === 0 ? "Jetzt" : zeit.slice(11, 13) + " Uhr"));
      // Hier steht kein Wettertext daneben, deshalb trägt das Symbol ihn als Alternativtext
      var tag = h.is_day[k] === 1;
      eintrag.appendChild(bild("stunde-symbol", symbolDatei(h.weather_code[k], tag), wetterText(h.weather_code[k], tag), 32));
      eintrag.appendChild(element("span", "stunde-temp", zahl(h.temperature_2m[k]) + " °C"));
      if (regen != null) eintrag.appendChild(balken("regenbalken", "balken-regen", 0, regen));
      var regenText = element("span", "stunde-regen");
      regenText.appendChild(unsichtbar("Regenrisiko "));
      regenText.appendChild(document.createTextNode(regen == null ? "–" : zahl(regen) + " %"));
      eintrag.appendChild(regenText);
      liste.appendChild(eintrag);
    });
    zeichneKurve(h.temperature_2m.slice(start, start + 24));
    document.getElementById("stunden").hidden = false;
  }

  function zeigeTage(daten) {
    var d = daten.daily;
    var liste = document.getElementById("tage-liste");
    liste.textContent = "";

    // Spanne der Woche für die Temperaturbalken
    var wocheTief = Math.min.apply(null, d.temperature_2m_min);
    var wocheHoch = Math.max.apply(null, d.temperature_2m_max);
    var bereich = Math.max(wocheHoch - wocheTief, 1);

    d.time.forEach(function (datum, i) {
      var tief = d.temperature_2m_min[i];
      var hoch = d.temperature_2m_max[i];
      var eintrag = element("li", "tag");

      eintrag.appendChild(element("h4", "tag-name", tagesname(datum, i)));
      eintrag.appendChild(bild("tag-symbol", symbolDatei(d.weather_code[i], true), "", 40));
      eintrag.appendChild(element("span", "tag-text", wetterText(d.weather_code[i], true)));

      var temp = element("span", "tag-temp");
      var tiefText = element("span", "tag-tief");
      tiefText.appendChild(unsichtbar("Tiefst "));
      tiefText.appendChild(document.createTextNode(zahl(tief) + "°"));
      var hochText = element("span", "tag-hoch");
      hochText.appendChild(unsichtbar("Höchst "));
      hochText.appendChild(document.createTextNode(zahl(hoch) + "°"));
      var anfang = (tief - wocheTief) / bereich * 100;
      var breite = Math.max((hoch - tief) / bereich * 100, 3);
      temp.appendChild(tiefText);
      temp.appendChild(balken("spanne", "balken-spanne", Math.min(anfang, 97), breite, [tempFarbe(tief), tempFarbe(hoch)]));
      temp.appendChild(hochText);
      eintrag.appendChild(temp);

      var regen = element("span", "tag-regen");
      regen.appendChild(unsichtbar("Niederschlag "));
      regen.appendChild(document.createTextNode(zahl1(d.precipitation_sum[i]) + " mm"));
      eintrag.appendChild(regen);

      eintrag.appendChild(element("p", "tag-details leise",
        "Sonne " + d.sunrise[i].slice(11, 16) + "–" + uhrzeit(d.sunset[i]) +
        " · UV-Index " + uvStufe(d.uv_index_max[i])));

      liste.appendChild(eintrag);
    });
    document.getElementById("tage").hidden = false;
  }

  /* ---------- Luft und Pollen (eigene Abfrage, Fehler betreffen nur diese Karte) ---------- */

  var AIR_URL = "https://air-quality-api.open-meteo.com/v1/air-quality";
  var POLLEN = [
    ["alder_pollen", "Erle"],
    ["birch_pollen", "Birke"],
    ["grass_pollen", "Gräser"],
    ["mugwort_pollen", "Beifuß"],
    ["olive_pollen", "Olive"],
    ["ragweed_pollen", "Ambrosia"]
  ];
  var LUFT_FELDER = "european_aqi,pm2_5,pm10,nitrogen_dioxide,ozone," +
    POLLEN.map(function (p) { return p[0]; }).join(",");

  // Stufen des Europäischen Luftqualitätsindex (EEA, Stand 2024); Farben nur für die schmückende Skala
  var EAQI_STUFEN = [
    { bis: 20, text: "Gut", farbe: "#50F0E6" },
    { bis: 40, text: "Ausreichend", farbe: "#50CCAA" },
    { bis: 60, text: "Mäßig", farbe: "#F0E641" },
    { bis: 80, text: "Schlecht", farbe: "#FF5050" },
    { bis: 100, text: "Sehr schlecht", farbe: "#960032" },
    { bis: Infinity, text: "Extrem schlecht", farbe: "#7D2181" }
  ];

  // Faustregel für alle Pollenarten (Körner pro m³)
  function pollenStufe(wert) {
    if (wert <= 10) return "gering";
    if (wert <= 50) return "mittel";
    return "stark";
  }

  function zeichneSkala(index) {
    var ziel = document.getElementById("luft-skala");
    ziel.textContent = "";
    var svg = svgElement("svg", {
      "class": "skala", viewBox: "0 0 120 14", preserveAspectRatio: "none", "aria-hidden": "true", focusable: "false"
    });
    EAQI_STUFEN.forEach(function (stufe, i) {
      svg.appendChild(svgElement("rect", { x: i * 20, y: 3, width: 20, height: 8, fill: stufe.farbe }));
    });
    var x = Math.min(Math.max(index, 0), 119);
    // Weißer Rand, damit die Markierung auch auf dunklen Feldern sichtbar bleibt
    svg.appendChild(svgElement("rect", { "class": "skala-rand", x: x - 1.75, y: 0, width: 3.5, height: 14 }));
    svg.appendChild(svgElement("rect", { "class": "skala-marke", x: x - 0.75, y: 0, width: 1.5, height: 14 }));
    ziel.appendChild(svg);
  }

  function mikrogramm(wert) {
    return wert == null ? "–" : zahl(wert) + " µg/m³";
  }

  function zeigeLuft(daten) {
    var c = daten.current;
    var index = Math.round(c.european_aqi);
    var stufe = EAQI_STUFEN.find(function (s) { return index <= s.bis; });
    setzeText("luft-index", String(index));
    setzeText("luft-stufe", stufe.text);
    zeichneSkala(index);
    setzeText("luft-pm25", mikrogramm(c.pm2_5));
    setzeText("luft-pm10", mikrogramm(c.pm10));
    setzeText("luft-no2", mikrogramm(c.nitrogen_dioxide));
    setzeText("luft-o3", mikrogramm(c.ozone));

    var liste = document.getElementById("pollen-liste");
    var hinweis = document.getElementById("pollen-hinweis");
    liste.textContent = "";
    var vorhanden = POLLEN.filter(function (p) { return c[p[0]] != null; });
    var fliegen = vorhanden.filter(function (p) { return Math.round(c[p[0]]) > 0; });
    fliegen.forEach(function (p) {
      var wert = Math.round(c[p[0]]);
      liste.appendChild(element("li", null, p[1] + ": " + zahl(wert) + " Körner/m³ (" + pollenStufe(wert) + ")"));
    });
    liste.hidden = fliegen.length === 0;
    if (vorhanden.length === 0) hinweis.textContent = "Pollendaten gibt es nur für Europa.";
    else if (fliegen.length === 0) hinweis.textContent = "Derzeit kein Pollenflug.";
    else hinweis.textContent = "";
    hinweis.hidden = hinweis.textContent === "";

    document.getElementById("luft-inhalt").hidden = false;
  }

  function ladeLuft(ort, nummer) {
    var karte = document.getElementById("luft");
    var status = document.getElementById("luftstatus");
    document.getElementById("luft-inhalt").hidden = true;
    status.textContent = "Luftqualität wird geladen …";
    karte.hidden = false;

    var url = AIR_URL +
      "?latitude=" + ort.latitude.toFixed(2) +
      "&longitude=" + ort.longitude.toFixed(2) +
      "&current=" + LUFT_FELDER +
      "&timezone=auto";

    holeJson(url)
      .then(function (daten) {
        if (nummer !== abfrageNummer) return;
        if (!daten || !daten.current) throw new AbrufFehler("api");
        if (daten.current.european_aqi == null) {
          status.textContent = "Für diesen Ort gibt es keine Luftqualitätsdaten.";
          return;
        }
        status.textContent = "";
        zeigeLuft(daten);
      })
      .catch(function (fehler) {
        if (nummer !== abfrageNummer) return;
        status.textContent = fehlertext(fehler);
      });
  }

  function ladeWetter(ort) {
    var nummer = ++abfrageNummer;
    ladeLuft(ort, nummer);
    var wetterstatus = document.getElementById("wetterstatus");

    ["aktuell", "kleidung", "stunden", "tage"].forEach(function (id) {
      document.getElementById(id).hidden = true;
    });
    wetterstatus.textContent = "Wetter wird geladen …";

    // Koordinaten auf 2 Nachkommastellen (ca. 1 km) runden: genügt fürs Wetter und nutzt den Zwischenspeicher besser
    var url = FORECAST_URL +
      "?latitude=" + ort.latitude.toFixed(2) +
      "&longitude=" + ort.longitude.toFixed(2) +
      "&current=" + CURRENT_FELDER +
      "&hourly=" + HOURLY_FELDER +
      "&daily=" + DAILY_FELDER +
      "&timezone=auto&forecast_days=7";

    holeJson(url)
      .then(function (daten) {
        if (nummer !== abfrageNummer) return;
        if (!daten || !daten.current || !daten.hourly || !daten.daily) throw new AbrufFehler("api");
        wetterstatus.textContent = "";
        zeigeAktuell(daten);
        zeigeKleidung(daten);
        zeigeStunden(daten);
        zeigeTage(daten);
      })
      .catch(function (fehler) {
        if (nummer !== abfrageNummer) return;
        wetterstatus.textContent = fehlertext(fehler);
      });
  }

  /* ---------- 5. Ortssuche ---------- */

  var formular = document.getElementById("suchformular");
  if (!formular) return;

  var suchfeld = document.getElementById("suchfeld");
  var status = document.getElementById("suchstatus");
  var liste = document.getElementById("trefferliste");
  var ortsbereich = document.getElementById("ortsbereich");
  var ortTitel = document.getElementById("ort-titel");
  var starthinweis = document.getElementById("starthinweis");

  function zeigeStatus(text) {
    status.textContent = text;
  }

  function ortBeschriftung(ort) {
    var teile = [ort.name];
    if (ort.admin1 && ort.admin1 !== ort.name) teile.push(ort.admin1);
    if (ort.country) teile.push(ort.country);
    return teile.join(", ");
  }

  function leereListe() {
    liste.textContent = "";
    liste.hidden = true;
  }

  function zeigeTreffer(orte) {
    leereListe();
    orte.forEach(function (ort) {
      var eintrag = document.createElement("li");
      var knopf = document.createElement("button");
      knopf.type = "button";
      knopf.className = "treffer";
      knopf.textContent = ortBeschriftung(ort);
      knopf.addEventListener("click", function () { ortWaehlen(ort); });
      eintrag.appendChild(knopf);
      liste.appendChild(eintrag);
    });
    liste.hidden = false;
  }

  var aktuellerOrt = null;

  function ortWaehlen(ort) {
    leereListe();
    zeigeStatus("");
    starthinweis.hidden = true;
    standortHinweisZuruecksetzen();
    aktuellerOrt = ort;
    ortTitel.textContent = ortBeschriftung(ort);
    var koordinaten = document.getElementById("ort-koordinaten");
    koordinaten.textContent = ort.nurKoordinaten ? "ca. " + koordinatenText(ort.latitude, ort.longitude) : "";
    koordinaten.hidden = !ort.nurKoordinaten;
    merkstatus.textContent = "";
    aktualisiereMerken();
    ortsbereich.hidden = false;
    ortTitel.focus();
    ladeWetter(ort);
  }

  /* ---------- 6. Favoriten („Ihre Orte“) ---------- */

  var FAVORITEN_SCHLUESSEL = "wetter-favoriten";
  var FAVORITEN_MAX = 8;
  var merkKnopf = document.getElementById("merken");
  var merkstatus = document.getElementById("merkstatus");
  var favoritenBereich = document.getElementById("favoriten");
  var favoritenListe = document.getElementById("favoritenliste");

  function gleicherOrt(a, b) {
    return a.name === b.name &&
      a.latitude.toFixed(2) === b.latitude.toFixed(2) &&
      a.longitude.toFixed(2) === b.longitude.toFixed(2);
  }

  // Gesperrter oder kaputter Speicher: leere Liste, keine Fehlermeldung
  function leseFavoriten() {
    try {
      var liste = JSON.parse(localStorage.getItem(FAVORITEN_SCHLUESSEL) || "[]");
      if (!Array.isArray(liste)) return [];
      return liste.filter(function (o) {
        return o && typeof o.name === "string" && isFinite(o.latitude) && isFinite(o.longitude);
      }).slice(0, FAVORITEN_MAX);
    } catch (e) {
      return [];
    }
  }

  function schreibeFavoriten(liste) {
    try {
      localStorage.setItem(FAVORITEN_SCHLUESSEL, JSON.stringify(liste));
      return true;
    } catch (e) {
      return false;
    }
  }

  // Nur das Nötigste speichern
  function kurzform(ort) {
    return {
      name: ort.name,
      admin1: ort.admin1 || "",
      country: ort.country || "",
      latitude: Number(ort.latitude),
      longitude: Number(ort.longitude)
    };
  }

  function istFavorit(ort) {
    return leseFavoriten().some(function (f) { return gleicherOrt(f, ort); });
  }

  function aktualisiereMerken() {
    if (!aktuellerOrt) return;
    // „Ihr Standort“ lässt sich nicht merken
    merkKnopf.hidden = !!aktuellerOrt.nurKoordinaten;
    var gemerkt = istFavorit(aktuellerOrt);
    merkKnopf.setAttribute("aria-pressed", gemerkt ? "true" : "false");
    merkKnopf.textContent = gemerkt ? "★ Gemerkt" : "☆ Merken";
  }

  function zeigeFavoriten() {
    var liste = leseFavoriten();
    favoritenListe.textContent = "";
    liste.forEach(function (ort, i) {
      var eintrag = element("li", "favorit");
      // Kurz halten: Ort und Land genügen meist zur Unterscheidung
      var name = ort.country ? ort.name + ", " + ort.country : ort.name;

      var waehlen = element("button", "knopf-rahmen favorit-waehlen", name);
      waehlen.type = "button";
      waehlen.addEventListener("click", function () { ortWaehlen(ort); });

      var entfernen = element("button", "knopf-rahmen favorit-entfernen", "×");
      entfernen.type = "button";
      entfernen.setAttribute("aria-label", ort.name + " entfernen");
      entfernen.addEventListener("click", function () {
        schreibeFavoriten(leseFavoriten().filter(function (f) { return !gleicherOrt(f, ort); }));
        zeigeFavoriten();
        aktualisiereMerken();
        // Fokus nicht verlieren: zum nächsten Eintrag oder ins Suchfeld
        var knoepfe = favoritenListe.querySelectorAll(".favorit-waehlen");
        (knoepfe[Math.min(i, knoepfe.length - 1)] || suchfeld).focus();
      });

      eintrag.appendChild(waehlen);
      eintrag.appendChild(entfernen);
      favoritenListe.appendChild(eintrag);
    });
    favoritenBereich.hidden = liste.length === 0;
  }

  merkKnopf.addEventListener("click", function () {
    if (!aktuellerOrt) return;
    var liste = leseFavoriten();
    if (istFavorit(aktuellerOrt)) {
      liste = liste.filter(function (f) { return !gleicherOrt(f, aktuellerOrt); });
      merkstatus.textContent = "";
    } else {
      if (liste.length >= FAVORITEN_MAX) {
        merkstatus.textContent = "Sie können höchstens " + FAVORITEN_MAX + " Orte merken. Bitte entfernen Sie zuerst einen Ort.";
        return;
      }
      liste.push(kurzform(aktuellerOrt));
      merkstatus.textContent = "";
    }
    if (!schreibeFavoriten(liste)) {
      merkstatus.textContent = "Ihr Browser erlaubt das Speichern gerade nicht.";
    }
    zeigeFavoriten();
    aktualisiereMerken();
  });

  zeigeFavoriten();

  /* ---------- 7. Standort per Klick ---------- */

  var standortKnopf = document.getElementById("standort-knopf");
  var standortStatus = document.getElementById("standortstatus");
  var standortErneut = document.getElementById("standort-erneut");

  // "ca. 47,99° N, 7,85° O"
  function koordinatenText(lat, lon) {
    function grad(wert) {
      return Math.abs(wert).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + "°";
    }
    return grad(lat) + (lat >= 0 ? " N, " : " S, ") + grad(lon) + (lon >= 0 ? " O" : " W");
  }

  function standortHinweisZuruecksetzen() {
    standortStatus.textContent = "";
    standortErneut.hidden = true;
  }

  function standortFehler(fehler) {
    if (fehler && fehler.code === 1) {
      standortStatus.textContent =
        "Sie haben den Zugriff auf Ihren Standort nicht erlaubt. So ändern Sie das: Klicken Sie links neben der Adresse " +
        "auf das Symbol (Schloss oder Regler), erlauben Sie dort „Standort“ und klicken Sie dann auf „Erneut versuchen“. " +
        "Oder wählen Sie den Ort über die Suche.";
    } else {
      standortStatus.textContent =
        "Ihr Standort konnte nicht ermittelt werden. Prüfen Sie, ob die Ortungsdienste Ihres Geräts eingeschaltet sind " +
        "(Windows: Einstellungen › Datenschutz und Sicherheit › Standort; Smartphone: Standort in den Schnelleinstellungen), " +
        "und klicken Sie dann auf „Erneut versuchen“. Oder wählen Sie den Ort über die Suche.";
    }
    standortErneut.hidden = false;
  }

  function standortAbfragen() {
    leereListe();
    zeigeStatus("");
    standortErneut.hidden = true;
    standortStatus.textContent = "Standort wird ermittelt …";
    navigator.geolocation.getCurrentPosition(
      function (position) {
        // Sofort auf 2 Nachkommastellen (ca. 1 km) runden; genauer wird nichts verwendet
        var lat = Math.round(position.coords.latitude * 100) / 100;
        var lon = Math.round(position.coords.longitude * 100) / 100;
        ortWaehlen({ name: "Ihr Standort", latitude: lat, longitude: lon, nurKoordinaten: true });
      },
      standortFehler,
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 10 * 60 * 1000 }
    );
  }

  // Ohne Standortfunktion im Browser bleibt der Knopf ausgeblendet
  if (navigator.geolocation) {
    standortKnopf.hidden = false;
    standortKnopf.addEventListener("click", standortAbfragen);
    standortErneut.addEventListener("click", standortAbfragen);
  }

  /* ---------- 8. Weltkarte (Klick oder Pfeiltasten) ---------- */

  var weltkarte = document.getElementById("weltkarte");
  if (weltkarte) {
    var karteSvg = weltkarte.querySelector("svg");
    var marke = document.getElementById("karte-marke");
    var karteKoordinaten = document.getElementById("karte-koordinaten");
    var kartenrahmen = document.getElementById("kartenrahmen");
    // Ganze Welt laut viewBox: 90° N bis 90° S
    var KARTE_NORD = 90, KARTE_SUED = -90;
    var markeLat = 50, markeLon = 10;

    function setzeMarke(lat, lon) {
      markeLat = Math.min(Math.max(lat, KARTE_SUED), KARTE_NORD);
      markeLon = ((lon + 540) % 360) - 180; // über den Kartenrand hinaus: auf der anderen Seite weiter
      if (markeLon === -180 && lon > 0) markeLon = 180;
      marke.setAttribute("cx", markeLon);
      marke.setAttribute("cy", -markeLat);
      karteKoordinaten.textContent = "Markierung: " + koordinatenText(markeLat, markeLon);
    }

    // Auf schmalen Bildschirmen die Karte so scrollen, dass die Markierung sichtbar bleibt
    function markeZeigen() {
      var breite = karteSvg.getBoundingClientRect().width;
      var x = (markeLon + 180) / 360 * breite;
      var sicht = kartenrahmen.clientWidth;
      if (x < kartenrahmen.scrollLeft + 40 || x > kartenrahmen.scrollLeft + sicht - 40) {
        kartenrahmen.scrollLeft = x - sicht / 2;
      }
    }

    function punktWaehlen() {
      ortWaehlen({
        name: "Gewählter Punkt",
        latitude: Math.round(markeLat * 100) / 100,
        longitude: Math.round(markeLon * 100) / 100,
        nurKoordinaten: true
      });
    }

    karteSvg.addEventListener("click", function (ereignis) {
      var rahmen = karteSvg.getBoundingClientRect();
      var lon = -180 + (ereignis.clientX - rahmen.left) / rahmen.width * 360;
      var lat = KARTE_NORD - (ereignis.clientY - rahmen.top) / rahmen.height * (KARTE_NORD - KARTE_SUED);
      setzeMarke(lat, lon);
      punktWaehlen();
    });

    var PFEILE = { ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    weltkarte.addEventListener("keydown", function (ereignis) {
      var richtung = PFEILE[ereignis.key];
      if (richtung) {
        ereignis.preventDefault(); // Seite nicht scrollen
        var schritt = ereignis.shiftKey ? 1 : 5;
        setzeMarke(markeLat + richtung[0] * schritt, markeLon + richtung[1] * schritt);
        markeZeigen();
      } else if (ereignis.key === "Enter") {
        ereignis.preventDefault();
        punktWaehlen();
      }
    });

    setzeMarke(markeLat, markeLon);
    markeZeigen();
  }

  /* ---------- 9. Wetter weltweit: Städte auf der Karte ---------- */

  // [Name, Land, Breite, Länge]. Auswahl so, dass sich die Etiketten nicht überlappen;
  // die Ländernamen in images/weltkarte.svg sind darauf abgestimmt.
  var STAEDTE = [
    ["Anchorage", "Vereinigte Staaten", 61.22, -149.9],
    ["Honolulu", "Vereinigte Staaten", 21.31, -157.86],
    ["Los Angeles", "Vereinigte Staaten", 34.05, -118.24],
    ["Mexiko-Stadt", "Mexiko", 19.43, -99.13],
    ["New York", "Vereinigte Staaten", 40.71, -74.01],
    ["Bogotá", "Kolumbien", 4.71, -74.07],
    ["Lima", "Peru", -12.05, -77.04],
    ["São Paulo", "Brasilien", -23.55, -46.63],
    ["Buenos Aires", "Argentinien", -34.6, -58.38],
    ["Reykjavík", "Island", 64.15, -21.94],
    ["London", "Vereinigtes Königreich", 51.51, -0.13],
    ["Moskau", "Russland", 55.76, 37.62],
    ["Madrid", "Spanien", 40.42, -3.7],
    ["Kairo", "Ägypten", 30.04, 31.24],
    ["Lagos", "Nigeria", 6.52, 3.38],
    ["Nairobi", "Kenia", -1.29, 36.82],
    ["Kapstadt", "Südafrika", -33.92, 18.42],
    ["Delhi", "Indien", 28.61, 77.21],
    ["Peking", "China", 39.9, 116.4],
    ["Tokio", "Japan", 35.68, 139.69],
    ["Bangkok", "Thailand", 13.76, 100.5],
    ["Singapur", "Singapur", 1.35, 103.82],
    ["Perth", "Australien", -31.95, 115.86],
    ["Sydney", "Australien", -33.87, 151.21]
  ];

  // Farbe des Etiketts nach Temperatur (dunkle Schrift, Kontrast mindestens 4,5 : 1)
  function temperaturKlasse(t) {
    if (t <= 5) return "temp-kalt";
    if (t <= 17) return "temp-mild";
    if (t <= 27) return "temp-warm";
    return "temp-heiss";
  }

  function stadtWaehlen(stadt) {
    ortWaehlen({ name: stadt[0], country: stadt[1], latitude: stadt[2], longitude: stadt[3] });
  }

  // Kompaktes Etikett „Symbol 12°“ mittig auf dem Ort; der Stadtname steht im Tooltip und in der Liste
  function zeichneStadt(gruppe, stadt, c) {
    var lat = stadt[2], lon = stadt[3];
    var tag = c.is_day === 1;
    var temp = Math.round(c.temperature_2m);
    var g = svgElement("g", { "class": "stadt " + temperaturKlasse(temp) });

    var tooltip = svgElement("title", {});
    tooltip.textContent = stadt[0] + ": " + zahl(temp) + " °C, " + wetterText(c.weather_code, tag);
    var etikett = svgElement("rect", { "class": "stadt-etikett", y: -lat - 5, height: 10, rx: 2 });
    var symbol = svgElement("image", { href: symbolDatei(c.weather_code, tag), y: -lat - 4, width: 8, height: 8 });
    var text = svgElement("text", { "class": "stadt-text", y: -lat + 2.3 });
    text.textContent = zahl(temp) + "°";
    g.appendChild(tooltip);
    g.appendChild(etikett);
    g.appendChild(symbol);
    g.appendChild(text);
    gruppe.appendChild(g);

    // Breite erst nach dem Einfügen messbar
    var breite = 1.5 + 8 + 1 + text.getComputedTextLength() + 2;
    var x0 = lon - breite / 2;
    etikett.setAttribute("x", x0);
    etikett.setAttribute("width", breite);
    symbol.setAttribute("x", x0 + 1.5);
    text.setAttribute("x", x0 + 1.5 + 8 + 1);

    g.addEventListener("click", function (ereignis) {
      ereignis.stopPropagation(); // nicht zusätzlich die Markierung setzen
      stadtWaehlen(stadt);
    });
  }

  function zeigeStaedte(antworten) {
    var gruppe = document.getElementById("staedte-karte");
    var liste = document.getElementById("staedteliste");
    gruppe.textContent = "";
    liste.textContent = "";
    STAEDTE.forEach(function (stadt, i) {
      var c = antworten[i] && antworten[i].current;
      if (!c) return;
      zeichneStadt(gruppe, stadt, c);
      var knopf = element("button", "knopf-rahmen stadt-knopf",
        stadt[0] + ": " + zahl(c.temperature_2m) + " °C, " + wetterText(c.weather_code, c.is_day === 1));
      knopf.type = "button";
      knopf.addEventListener("click", function () { stadtWaehlen(stadt); });
      var eintrag = element("li");
      eintrag.appendChild(knopf);
      liste.appendChild(eintrag);
    });
    document.getElementById("staedte-bereich").hidden = false;
  }

  function ladeStaedte() {
    var status = document.getElementById("staedtestatus");
    status.textContent = "Wetter der Städte wird geladen …";
    // Eine Abfrage für alle Städte (Open-Meteo zählt sie als mehrere Abruf-Einheiten)
    var url = FORECAST_URL +
      "?latitude=" + STAEDTE.map(function (s) { return s[2]; }).join(",") +
      "&longitude=" + STAEDTE.map(function (s) { return s[3]; }).join(",") +
      "&current=temperature_2m,weather_code,is_day&timezone=auto";
    holeJson(url)
      .then(function (daten) {
        if (!Array.isArray(daten) || daten.length !== STAEDTE.length) throw new AbrufFehler("api");
        status.textContent = "";
        zeigeStaedte(daten);
      })
      .catch(function (fehler) {
        status.textContent = "Städtewetter: " + fehlertext(fehler);
      });
  }

  if (weltkarte) ladeStaedte();

  formular.addEventListener("submit", function (ereignis) {
    ereignis.preventDefault();
    var name = suchfeld.value.trim();
    leereListe();
    standortHinweisZuruecksetzen();

    if (name.length < 2) {
      zeigeStatus("Bitte geben Sie mindestens 2 Zeichen ein.");
      suchfeld.focus();
      return;
    }

    var url = GEOCODING_URL + "?name=" + encodeURIComponent(name) + "&count=5&language=de&format=json";
    zeigeStatus("Suche läuft …");

    holeJson(url)
      .then(function (daten) {
        var orte = (daten && daten.results) || [];
        if (orte.length === 0) {
          zeigeStatus("Kein Ort mit dem Namen „" + name + "“ gefunden. Bitte prüfen Sie die Schreibweise.");
          return;
        }
        zeigeStatus(orte.length === 1 ? "1 Ort gefunden. Bitte auswählen." : orte.length + " Orte gefunden. Bitte auswählen.");
        starthinweis.hidden = true;
        zeigeTreffer(orte);
      })
      .catch(function (fehler) {
        zeigeStatus(fehlertext(fehler));
      });
  });
})();

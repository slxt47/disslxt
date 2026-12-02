// Live-Demo: Platzhalter-Bilder als SVG (data:-Adressen) – im Browser erzeugt, keine Fotos, nichts von außen.

const svg = (inhalt: string, w: number, h: number): string =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${inhalt}</svg>`,
  )}`;

/** Berghütte mit Ausblick (für #urlaub-2027). */
export function huette(): string {
  return svg(
    `<defs>
      <linearGradient id="h" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fb6ff"/><stop offset=".55" stop-color="#c8b8ff"/><stop offset="1" stop-color="#ffd7b0"/></linearGradient>
      <linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a46c9"/><stop offset="1" stop-color="#2e2a7a"/></linearGradient>
    </defs>
    <rect width="960" height="600" fill="url(#h)"/>
    <circle cx="730" cy="150" r="58" fill="#fff3c4"/>
    <path d="M0 400 L180 210 L300 330 L450 160 L620 360 L760 250 L960 420 V600 H0Z" fill="#8c7fe0" opacity=".75"/>
    <path d="M450 160 L500 215 L470 210 L440 235 L410 205Z M180 210 L220 252 L195 248 L170 262 L150 242Z" fill="#fff" opacity=".85"/>
    <path d="M0 470 Q240 380 480 450 T960 430 V600 H0Z" fill="url(#b)"/>
    <g transform="translate(560 400)">
      <rect x="0" y="40" width="150" height="90" fill="#6b3f2a"/>
      <path d="M-18 46 L75 -20 L168 46Z" fill="#3d2418"/>
      <rect x="22" y="70" width="34" height="30" fill="#ffd77a"/><rect x="94" y="70" width="34" height="30" fill="#ffd77a"/>
      <rect x="112" y="-6" width="16" height="34" fill="#3d2418"/>
    </g>
    <g fill="#1f1a52"><path d="M80 600 l30-110 30 110z"/><path d="M130 600 l24-90 24 90z"/><path d="M860 600 l28-120 28 120z"/></g>`,
    960,
    600,
  );
}

/** „Montag.“ – Tasse mit Dampf (für #memes). */
export function montag(): string {
  return svg(
    `<rect width="800" height="600" fill="#2b2363"/>
    <circle cx="640" cy="120" r="70" fill="#a993ff" opacity=".35"/>
    <g fill="none" stroke="#e9e4ff" stroke-width="10" stroke-linecap="round" opacity=".8">
      <path d="M330 170 q-30 -40 0 -80 q30 -40 0 -80"/><path d="M400 170 q-30 -40 0 -80 q30 -40 0 -80"/><path d="M470 170 q-30 -40 0 -80 q30 -40 0 -80"/>
    </g>
    <rect x="270" y="200" width="260" height="250" rx="34" fill="#ffffff"/>
    <path d="M530 260 h40 a50 50 0 0 1 0 100 h-40" fill="none" stroke="#ffffff" stroke-width="26"/>
    <circle cx="350" cy="320" r="10" fill="#2b2363"/><circle cx="450" cy="320" r="10" fill="#2b2363"/>
    <path d="M360 380 q40 -24 80 0" fill="none" stroke="#2b2363" stroke-width="10" stroke-linecap="round"/>
    <text x="400" y="545" text-anchor="middle" font-family="system-ui, sans-serif" font-size="64" font-weight="700" fill="#ffffff">Montag.</text>`,
    800,
    600,
  );
}

/** Laufstrecke auf einer gezeichneten Karte (für die Laufgruppe). */
export function strecke(): string {
  return svg(
    `<rect width="900" height="600" fill="#e7f2e4"/>
    <path d="M0 380 C200 330 330 470 520 420 S800 300 900 340 V600 H0Z" fill="#b9dcf2"/>
    <g fill="#cfe8c4"><circle cx="160" cy="140" r="90"/><circle cx="700" cy="160" r="110"/><circle cx="420" cy="230" r="70"/></g>
    <g stroke="#ffffff" stroke-width="14" fill="none"><path d="M0 250 H900"/><path d="M300 0 V600"/><path d="M620 0 L560 600"/></g>
    <path d="M140 300 C220 180 360 150 450 210 S650 330 720 250 S760 120 640 110 S380 90 300 160 S120 360 140 300Z" fill="none" stroke="#6d4aff" stroke-width="10" stroke-linejoin="round" stroke-dasharray="1 0"/>
    <circle cx="140" cy="300" r="16" fill="#0e8a7a" stroke="#fff" stroke-width="5"/>
    <g font-family="system-ui, sans-serif" font-weight="700"><rect x="600" y="470" width="250" height="80" rx="16" fill="#ffffff"/><text x="725" y="522" text-anchor="middle" font-size="36" fill="#2b2363">8,2 km</text></g>`,
    900,
    600,
  );
}

/** Schüssel Nudelsalat (Bild der Link-Vorschau). */
export function nudelsalat(): string {
  return svg(
    `<rect width="600" height="400" fill="#fff4e3"/>
    <ellipse cx="300" cy="230" rx="210" ry="120" fill="#ffffff" stroke="#e9d5b5" stroke-width="6"/>
    <g fill="#f4c25b"><circle cx="230" cy="210" r="22"/><circle cx="280" cy="190" r="20"/><circle cx="340" cy="205" r="22"/><circle cx="380" cy="235" r="18"/><circle cx="250" cy="250" r="19"/><circle cx="310" cy="245" r="21"/></g>
    <g fill="#e2513b"><circle cx="300" cy="215" r="11"/><circle cx="360" cy="250" r="10"/><circle cx="220" cy="240" r="9"/></g>
    <g fill="#3f9b4a"><ellipse cx="265" cy="225" rx="16" ry="8"/><ellipse cx="335" cy="230" rx="14" ry="7"/><ellipse cx="300" cy="190" rx="12" ry="6"/></g>`,
    600,
    400,
  );
}

/** Server-Bild: Verlauf mit Emoji. */
export function serverBild(emoji: string, von: string, bis: string): string {
  return svg(
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${von}"/><stop offset="1" stop-color="${bis}"/></linearGradient></defs>
    <rect width="128" height="128" fill="url(#g)"/>
    <text x="64" y="84" text-anchor="middle" font-size="60">${emoji}</text>`,
    128,
    128,
  );
}

/** Textdatei als data:-Adresse (Download in der Demo). */
export function textDatei(text: string): string {
  return `data:text/plain;charset=utf-8,${encodeURIComponent(text)}`;
}

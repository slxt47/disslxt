// Live-Demo: das Band oben („Demo – erfundene Daten“) und kurze Hinweise unten, wenn etwas in der Demo nur
// so tut. Nur DOM-Elemente mit Klassen aus demo.css – keine Inline-Stile (CSP style-src 'self').

export function bandEinfuegen(): void {
  if (document.getElementById('demo-band')) return;
  document.body.classList.add('demo');
  const band = document.createElement('div');
  band.id = 'demo-band';
  band.className = 'demo-band';
  band.setAttribute('role', 'region');
  band.setAttribute('aria-label', 'Hinweis zur Demo');
  const marke = document.createElement('strong');
  marke.className = 'demo-band-marke';
  marke.textContent = 'Demo';
  const text = document.createElement('span');
  text.className = 'demo-band-text';
  const lang = document.createElement('span');
  lang.className = 'demo-band-lang';
  lang.textContent =
    'Erfundene Daten – nichts verlässt deinen Browser, Neuladen setzt alles zurück.';
  const kurz = document.createElement('span');
  kurz.className = 'demo-band-kurz';
  kurz.textContent = 'Erfundene Daten';
  text.append(lang, kurz);
  const link = document.createElement('a');
  link.className = 'demo-band-link';
  link.href = '/';
  link.textContent = 'Zur Produktseite';
  band.append(marke, text, link);
  document.body.prepend(band);
}

let timer: ReturnType<typeof setTimeout> | null = null;

/** Kurzer Hinweis unten (role=status, wird vorgelesen). */
export function hinweis(text: string): void {
  let el = document.getElementById('demo-hinweis');
  if (!el) {
    el = document.createElement('div');
    el.id = 'demo-hinweis';
    el.className = 'demo-hinweis';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.append(el);
  }
  el.textContent = text;
  el.classList.add('sichtbar');
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => el?.classList.remove('sichtbar'), 5000);
}

/** Links auf /api/… (z. B. „Daten herunterladen“) gibt es in der Demo nicht. */
export function apiLinksAbfangen(): void {
  document.addEventListener(
    'click',
    (ev) => {
      const a = (ev.target as Element | null)?.closest?.('a[href]');
      if (!a) return;
      const href = a.getAttribute('href') ?? '';
      if (href.startsWith('/api/')) {
        ev.preventDefault();
        hinweis('Demo: Hier gibt es keine echten Daten zum Herunterladen.');
      }
    },
    true,
  );
}

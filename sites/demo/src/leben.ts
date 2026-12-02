// Live-Demo: ein bisschen Leben – erfundene Leute antworten auf deine Nachrichten („schreibt gerade…“),
// reagieren mit Emoji und schreiben ab und zu in andere Kanäle (dann steigen die Ungelesen-Zähler).
// Alles aus festen Textbausteinen, nichts wird irgendwohin geschickt.
import type { Nachricht } from './daten';
import { K, P } from './daten';
import type { DemoServer } from './server';

const zufall = <T>(liste: readonly T[]): T => liste[Math.floor(Math.random() * liste.length)]!;

const ANTWORTEN = {
  frage: [
    'Gute Frage 🤔 Ich schau nach.',
    'Ich glaub schon!',
    'Klar, warum nicht?',
    'Frag mal Mia, die weiß das sicher.',
    'Hmm, eher nicht – aber lass uns das am Samstag klären.',
  ],
  gruss: ['Hey Alex! 👋', 'Servus! 😊', 'Hallo hallo 🙌'],
  danke: ['Gerne! 💜', 'Immer doch 😊', 'Kein Ding!'],
  umfrage: ['Hab abgestimmt ✅', 'Schwierige Wahl 😅', 'Gute Idee mit der Umfrage!'],
  termin: ['Bin dabei! 📅', 'Ich versuch’s, sag aber noch Bescheid.', 'Eingetragen 👍'],
  sonst: [
    'Klingt gut 👍',
    'Haha, genau so 😂',
    'Bin dabei!',
    'Notiert ✍️',
    'Sehr gut, danke dir!',
    '😍',
    'Machen wir so.',
    'Ich bring was mit 🍰',
    'Stark! 💪',
  ],
} as const;

const REAKTIONEN = ['👍', '❤️', '😂', '🙌', '🔥'] as const;

/** Nebenbei-Nachrichten in anderen Kanälen (für Ungelesen-Zähler), höchstens einmal je Eintrag. */
const NEBENBEI: { kanal: string; von: string; text: string }[] = [
  { kanal: K.memes, von: P.kai, text: 'Okay, das letzte für heute 😂' },
  {
    kanal: K.online,
    von: P.luca,
    text: 'Wer ist heute Abend online? Ich mach um 21 Uhr eine Runde auf 🎮',
  },
  { kanal: K.training, von: P.zoe, text: 'Donnerstag klappt bei mir, ich bring Wasser mit 💧' },
  { kanal: K.urlaub, von: P.lena, text: '@alex nimmst du deine Gitarre mit? 🎸' },
  { kanal: K.gruppe, von: P.mia, text: 'Ich hab die Einkaufsliste angefangen 📝' },
];

export function lebenStarten(server: DemoServer): void {
  const z = () => server.z;
  const zuletzt = new Map<string, number>();
  let nebenbei = 0;

  /** Wer in diesem Kanal antwortet (nicht ich, möglichst jemand, der online ist). */
  function antwortende(channelId: string): string | null {
    const k = z().kanaele.find((x) => x.id === channelId);
    if (!k) return null;
    let leute: string[];
    if (k.dmMembers) leute = k.dmMembers;
    else leute = z().server.find((s) => s.id === k.guildId)?.members ?? [];
    leute = leute.filter((u) => u !== z().ich);
    const online = leute.filter((u) => z().personen.get(u)?.presence !== 'offline');
    const letzte = z()
      .nachrichten.filter(
        (m) => m.channelId === channelId && m.authorId !== z().ich && online.includes(m.authorId),
      )
      .at(-1);
    return (
      letzte?.authorId ?? (online.length ? zufall(online) : leute.length ? zufall(leute) : null)
    );
  }

  function textFuer(m: Nachricht): string {
    const t = m.content.toLowerCase();
    if (m.kind === 'poll') return zufall(ANTWORTEN.umfrage);
    if (m.kind === 'event') return zufall(ANTWORTEN.termin);
    if (/\b(danke|merci|thx)\b/.test(t)) return zufall(ANTWORTEN.danke);
    if (/^(hallo|hi|hey|servus|moin|grüß|guten (morgen|abend|tag))\b/.test(t))
      return zufall(ANTWORTEN.gruss);
    if (t.includes('?')) return zufall(ANTWORTEN.frage);
    return zufall(ANTWORTEN.sonst);
  }

  function tippen(channelId: string, userId: string): void {
    const p = z().personen.get(userId);
    if (!p) return;
    server.senden(
      { kanal: channelId },
      { type: 'typing', data: { channelId, userId, name: p.displayName ?? p.username } },
    );
  }

  server.nachEigenerNachricht = (m) => {
    const kanal = m.threadRootId ?? m.channelId;
    const t = Date.now();
    if (t - (zuletzt.get(kanal) ?? 0) < 6000) return; // nicht auf jede Nachricht sofort
    zuletzt.set(kanal, t);
    const wer = antwortende(m.channelId);
    if (!wer) return;
    // Manchmal erst eine Reaktion …
    if (m.kind === 'text' && Math.random() < 0.55) {
      setTimeout(
        () => {
          if (z().nachrichten.includes(m)) server.reagieren(m, wer, zufall(REAKTIONEN));
        },
        900 + Math.random() * 900,
      );
    }
    // … dann „schreibt gerade…“ und eine Antwort
    setTimeout(() => tippen(m.channelId, wer), 1300);
    setTimeout(() => tippen(m.channelId, wer), 1300 + 2600);
    setTimeout(
      () => {
        if (!z().angemeldet || !z().kanaele.some((k) => k.id === m.channelId)) return;
        const antwort = server.neueNachricht(m.channelId, wer, textFuer(m), {
          threadRootId: m.threadRootId,
        });
        server.veroeffentlichen(antwort);
      },
      1300 + 2600 + 1200 + Math.random() * 800,
    );
  };

  // Ab und zu schreibt jemand woanders (nur bei sichtbarem Tab, höchstens fünfmal)
  const naechstesMal = () => 50_000 + Math.random() * 40_000;
  const nebenbeiSchreiben = () => {
    if (nebenbei < NEBENBEI.length && document.visibilityState === 'visible' && z().angemeldet) {
      const n = NEBENBEI[nebenbei++]!;
      if (z().kanaele.some((k) => k.id === n.kanal))
        server.veroeffentlichen(server.neueNachricht(n.kanal, n.von, n.text));
    }
    if (nebenbei < NEBENBEI.length) setTimeout(nebenbeiSchreiben, naechstesMal());
  };
  setTimeout(nebenbeiSchreiben, 35_000);

  // Sam kommt nach einer Weile online, Noah geht offline
  const praesenz = (userId: string, status: 'online' | 'offline') => {
    const p = z().personen.get(userId);
    if (!p) return;
    p.presence = status;
    for (const s of z().server.filter(
      (x) => x.members.includes(userId) && x.members.includes(z().ich),
    )) {
      server.senden(
        { alle: true },
        { type: 'presence.update', data: { guildId: s.id, userId, status } },
      );
    }
    if (z().freunde.some((f) => f.userId === userId)) {
      server.senden(
        { alle: true },
        {
          type: 'friend.presence',
          data: { userId, online: status !== 'offline', presence: status },
        },
      );
    }
  };
  setTimeout(() => praesenz(P.sam, 'online'), 45_000);
  setTimeout(() => praesenz(P.noah, 'offline'), 120_000);
}

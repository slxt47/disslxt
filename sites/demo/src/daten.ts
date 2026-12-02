// Live-Demo: erfundene Personen, Server, Kanäle und Nachrichten. Alles ausgedacht – E-Mail-Adressen nur
// @example.org, Links nur auf example.org, Bilder sind gezeichnete SVGs (bilder.ts).
import type {
  CategoryDto,
  ChannelDto,
  EventDto,
  FileAttachmentDto,
  GuildDto,
  LinkPreviewDto,
  MessageKind,
  PollDto,
  PresenceStatus,
  ReactionDto,
  RoleDto,
  ScheduledDto,
  UserRole,
  UserStatusDto,
  UserTagDto,
  WebhookDto,
} from '@disslxt/shared';
import { huette, montag, nudelsalat, serverBild, strecke, textDatei } from './bilder';

export interface Person {
  id: string;
  username: string;
  displayName: string | null;
  email: string;
  avatarUrl: string | null;
  role: UserRole;
  badges: string[];
  tag: UserTagDto | null;
  status: UserStatusDto | null;
  presence: PresenceStatus;
  createdAt: string;
}

export interface Nachricht {
  id: string;
  channelId: string;
  authorId: string;
  kind: MessageKind;
  content: string;
  file: FileAttachmentDto | null;
  reactions: ReactionDto[];
  replyToId: string | null;
  pinnedAt: string | null;
  linkPreview: LinkPreviewDto | null;
  poll: PollDto | null;
  event: EventDto | null;
  botName: string | null;
  threadRootId: string | null;
  createdAt: string;
  editedAt: string | null;
}

export interface Server extends GuildDto {
  members: string[];
  /** Rollen-Ids je Mitglied. */
  memberRoles: Record<string, string[]>;
  roles: RoleDto[];
  categories: CategoryDto[];
  bans: { userId: string; createdAt: string }[];
  muted: boolean;
}

export interface Kanal extends ChannelDto {
  /** Private Chats und Gruppen: alle Mitglieder (auch ich). */
  dmMembers?: string[];
  ownerId?: string | null;
  /** Rollen, die einen geschützten Kanal sehen. */
  roleIds?: string[];
}

export interface Freundschaft {
  userId: string;
  status: 'friend' | 'incoming' | 'outgoing';
  since: string;
}

export interface Zustand {
  angemeldet: boolean;
  ich: string;
  personen: Map<string, Person>;
  server: Server[];
  kanaele: Kanal[];
  nachrichten: Nachricht[];
  freunde: Freundschaft[];
  /** Bis zu welcher Nachricht ich je Kanal gelesen habe. */
  gelesen: Record<string, string>;
  /** Wer gerade in welchem Sprachkanal ist (Kanal-Id → Personen-Ids). */
  sprache: Record<string, string[]>;
  geplant: ScheduledDto[];
  webhooks: WebhookDto[];
  zweiFaktor: boolean;
  passkeys: { id: string; name: string; createdAt: string; lastUsedAt: string | null }[];
  sitzungen: {
    id: string;
    device: string | null;
    createdAt: string;
    lastSeenAt: string | null;
    current: boolean;
  }[];
  naechsteId: number;
  naechsteGuid: number;
}

// ------------------------------------------------------------------------------------ Kennungen, Zeit
/** GUIDs wie in der App (z.guid()): Typ-Ziffer vorne, laufende Nummer hinten. */
export const guid = (typ: string, n: number): string =>
  `${typ}0000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;

const MIN = 60_000;
const STD = 60 * MIN;
const TAG = 24 * STD;
const iso = (ms: number): string => new Date(ms).toISOString();
/** Vor `min` Minuten. */
const vor = (min: number): string => iso(Date.now() - min * MIN);
/** Nächster Wochentag (0 = So … 6 = Sa) um hh:mm Ortszeit, mindestens morgen. */
function naechster(tag: number, std: number, min = 0): string {
  const d = new Date();
  let n = (tag - d.getDay() + 7) % 7;
  if (n === 0) n = 7;
  d.setDate(d.getDate() + n);
  d.setHours(std, min, 0, 0);
  return d.toISOString();
}

// ------------------------------------------------------------------------------------ Personen
export const P = {
  alex: guid('a', 1),
  mia: guid('a', 2),
  jonas: guid('a', 3),
  lena: guid('a', 4),
  sam: guid('a', 5),
  kai: guid('a', 6),
  emma: guid('a', 7),
  noah: guid('a', 8),
  luca: guid('a', 9),
  zoe: guid('a', 10),
};

export const G = { freunde: guid('b', 1), spiele: guid('b', 2), laufen: guid('b', 3) };

export const K = {
  allgemein: guid('c', 1),
  urlaub: guid('c', 2),
  memes: guid('c', 3),
  orga: guid('c', 4),
  abhaengen: guid('c', 5),
  zocken: guid('c', 6),
  ankuendigungen: guid('c', 11),
  brettspiele: guid('c', 12),
  online: guid('c', 13),
  spielrunde: guid('c', 14),
  training: guid('c', 21),
  strecken: guid('c', 22),
  treffpunkt: guid('c', 23),
  dmMia: guid('c', 31),
  dmJonas: guid('c', 32),
  gruppe: guid('c', 33),
};

const TAG_FR: UserTagDto = { guildId: G.freunde, text: 'FR', emoji: '🏖️' };
const TAG_GAME: UserTagDto = { guildId: G.spiele, text: 'GAME', emoji: '🎲' };
const TAG_RUN: UserTagDto = { guildId: G.laufen, text: 'RUN', emoji: '🏃' };

function personen(): Map<string, Person> {
  const liste: Person[] = [
    {
      id: P.alex,
      username: 'alex',
      displayName: 'Alex',
      email: 'alex@example.org',
      avatarUrl: null,
      // Normales Konto (nicht Betreiber): sonst zeigt die App überall die Admin-Liste. Inhaber von „Freundeskreis“.
      role: 'user',
      badges: ['early-adopter', 'member'],
      tag: TAG_FR,
      status: { emoji: '☕', text: 'Erst mal Kaffee' },
      presence: 'online',
      createdAt: vor(420 * 24 * 60),
    },
    p('mia', 'Mia', 'online', ['early-adopter'], TAG_FR, { emoji: '🎧', text: 'hört Musik' }, 400),
    p('jonas', 'Jonas', 'call', ['member'], null, null, 380),
    p('lena', 'Lena', 'online', ['member'], TAG_GAME, { emoji: '📚', text: 'Lernphase' }, 300),
    p('sam', 'Sam', 'offline', [], null, null, 200),
    {
      ...p('kai', 'Kai', 'online', ['admin'], TAG_RUN, { emoji: '🏃', text: null }, 390),
      role: 'admin',
    },
    p('emma', 'Emma', 'offline', [], null, null, 90),
    p('noah', 'Noah', 'online', ['member'], null, { emoji: null, text: 'neu hier 👋' }, 12),
    p('luca', 'Luca', 'online', ['supporter'], TAG_GAME, null, 250),
    p('zoe', 'Zoë', 'offline', [], TAG_RUN, null, 150),
  ];
  return new Map(liste.map((x) => [x.id, x]));

  function p(
    name: keyof typeof P,
    anzeige: string,
    presence: PresenceStatus,
    badges: string[],
    tag: UserTagDto | null,
    status: UserStatusDto | null,
    tage: number,
  ): Person {
    return {
      id: P[name],
      username: name,
      displayName: anzeige,
      email: `${name}@example.org`,
      avatarUrl: null,
      role: 'user',
      badges,
      tag,
      status,
      presence,
      createdAt: vor(tage * 24 * 60),
    };
  }
}

// ------------------------------------------------------------------------------------ Aufbau
export function startZustand(): Zustand {
  const z: Zustand = {
    angemeldet: true,
    ich: P.alex,
    personen: personen(),
    server: [],
    kanaele: [],
    nachrichten: [],
    freunde: [],
    gelesen: {},
    sprache: {},
    geplant: [],
    webhooks: [],
    zweiFaktor: false,
    passkeys: [
      { id: guid('9', 1), name: 'MacBook', createdAt: vor(40 * 24 * 60), lastUsedAt: vor(26 * 60) },
    ],
    sitzungen: [
      {
        id: guid('9', 11),
        device: 'Dieser Browser',
        createdAt: vor(3),
        lastSeenAt: vor(0),
        current: true,
      },
      {
        id: guid('9', 12),
        device: 'Safari auf iOS',
        createdAt: vor(9 * 24 * 60),
        lastSeenAt: vor(95),
        current: false,
      },
      {
        id: guid('9', 13),
        device: 'disslxt-App auf Windows',
        createdAt: vor(30 * 24 * 60),
        lastSeenAt: vor(2 * 24 * 60),
        current: false,
      },
    ],
    naechsteId: 100001,
    naechsteGuid: 1000,
  };

  // ---- Server
  const rolle = (
    n: number,
    name: string,
    color: string | null,
    permissions: RoleDto['permissions'],
    position: number,
  ): RoleDto => ({
    id: guid('e', n),
    name,
    color,
    permissions,
    position,
  });
  const orga = rolle(
    1,
    'Orga',
    '#e67e22',
    ['manage_channels', 'manage_messages', 'manage_invites'],
    0,
  );
  const stamm = rolle(2, 'Stammgast', '#3498db', [], 1);
  const spielleitung = rolle(3, 'Spielleitung', '#9b59b6', ['manage_messages'], 0);
  const trainer = rolle(4, 'Trainer', '#27ae60', ['manage_channels'], 0);

  const server = (
    id: string,
    name: string,
    ownerId: string,
    tag: string,
    tagEmoji: string,
    icon: string | null,
    members: string[],
    roles: RoleDto[],
    memberRoles: Record<string, string[]>,
    categories: CategoryDto[],
    tage: number,
  ): Server => ({
    id,
    name,
    ownerId,
    inviteCode:
      name
        .toLowerCase()
        .replace(/[^a-z]/g, '')
        .slice(0, 6) + '7d',
    iconUrl: icon,
    tag,
    tagEmoji,
    inviteExpiresAt: null,
    inviteMaxUses: null,
    inviteUses: 4,
    createdAt: vor(tage * 24 * 60),
    members,
    memberRoles,
    roles,
    categories,
    bans: [],
    muted: false,
  });
  z.server = [
    server(
      G.freunde,
      'Freundeskreis',
      P.alex,
      'FR',
      '🏖️',
      serverBild('🏖️', '#ffa27f', '#ff8ab2'),
      [P.alex, P.mia, P.jonas, P.lena, P.sam, P.kai],
      [orga, stamm],
      {
        [P.mia]: [orga.id],
        [P.kai]: [orga.id, stamm.id],
        [P.jonas]: [stamm.id],
        [P.lena]: [stamm.id],
      },
      [
        { id: guid('d', 1), name: 'Textkanäle', position: 0 },
        { id: guid('d', 2), name: 'Sprachkanäle', position: 1 },
      ],
      380,
    ),
    server(
      G.spiele,
      'Spieleabend',
      P.lena,
      'GAME',
      '🎲',
      serverBild('🎲', '#6fdcac', '#7ab6ff'),
      [P.lena, P.alex, P.luca, P.kai, P.mia, P.noah],
      [spielleitung],
      { [P.lena]: [spielleitung.id], [P.luca]: [spielleitung.id] },
      [
        { id: guid('d', 11), name: 'Info', position: 0 },
        { id: guid('d', 12), name: 'Spielen', position: 1 },
      ],
      250,
    ),
    server(
      G.laufen,
      'Laufgruppe',
      P.kai,
      'RUN',
      '🏃',
      serverBild('🏃', '#ffd37a', '#ffa67a'),
      [P.kai, P.alex, P.zoe, P.sam],
      [trainer],
      { [P.kai]: [trainer.id] },
      [],
      150,
    ),
  ];

  // ---- Kanäle
  let pos = 0;
  const kanal = (
    id: string,
    guildId: string | null,
    name: string,
    kind: ChannelDto['kind'],
    categoryId: string | null,
    description: string | null = null,
    extra: Partial<Kanal> = {},
  ): Kanal => ({
    id,
    guildId,
    name,
    kind,
    restricted: false,
    description,
    categoryId,
    position: pos++,
    createdAt: vor(300 * 24 * 60),
    ...extra,
  });
  const c1 = guid('d', 1);
  const c2 = guid('d', 2);
  const c11 = guid('d', 11);
  const c12 = guid('d', 12);
  z.kanaele = [
    kanal(K.allgemein, G.freunde, 'allgemein', 'text', c1, 'Alles, was sonst nirgends hinpasst'),
    kanal(K.urlaub, G.freunde, 'urlaub-2027', 'text', c1, 'Hütte, Anreise, Packliste 🏔️'),
    kanal(K.memes, G.freunde, 'memes', 'text', c1, null),
    kanal(K.orga, G.freunde, 'orga', 'text', c1, 'Nur für die Orga', {
      restricted: true,
      roleIds: [orga.id],
    }),
    kanal(K.abhaengen, G.freunde, 'abhaengen', 'voice', c2),
    kanal(K.zocken, G.freunde, 'zocken', 'voice', c2),
    kanal(K.ankuendigungen, G.spiele, 'ankuendigungen', 'text', c11, 'Termine und Neuigkeiten'),
    kanal(K.brettspiele, G.spiele, 'brettspiele', 'text', c12, null),
    kanal(K.online, G.spiele, 'online-zocken', 'text', c12, null),
    kanal(K.spielrunde, G.spiele, 'spielrunde', 'voice', c12),
    kanal(K.training, G.laufen, 'training', 'text', null, 'Termine und Pläne'),
    kanal(K.strecken, G.laufen, 'strecken', 'text', null, null),
    kanal(K.treffpunkt, G.laufen, 'treffpunkt', 'voice', null),
    kanal(K.dmMia, null, '', 'dm', null, null, { dmMembers: [P.alex, P.mia], ownerId: null }),
    kanal(K.dmJonas, null, '', 'dm', null, null, { dmMembers: [P.alex, P.jonas], ownerId: null }),
    kanal(K.gruppe, null, 'Hütten-Orga', 'group', null, null, {
      dmMembers: [P.alex, P.mia, P.jonas, P.lena],
      ownerId: P.alex,
    }),
  ];

  z.sprache = { [K.abhaengen]: [P.mia, P.jonas], [K.spielrunde]: [P.luca] };

  // ---- Nachrichten
  const neu = (
    channelId: string,
    authorId: string,
    minVor: number,
    content: string,
    extra: Partial<Nachricht> = {},
  ): Nachricht => {
    const m: Nachricht = {
      id: String(z.naechsteId++),
      channelId,
      authorId,
      kind: 'text',
      content,
      file: null,
      reactions: [],
      replyToId: null,
      pinnedAt: null,
      linkPreview: null,
      poll: null,
      event: null,
      botName: null,
      threadRootId: null,
      createdAt: vor(minVor),
      editedAt: null,
      ...extra,
    };
    z.nachrichten.push(m);
    return m;
  };
  const r = (emoji: string, ...userIds: string[]): ReactionDto => ({
    emoji,
    count: userIds.length,
    userIds,
  });
  const bild = (url: string, name: string, size: number): FileAttachmentDto => ({
    url,
    name,
    size,
    isImage: true,
  });

  // #allgemein
  neu(K.allgemein, P.kai, 3 * 24 * 60 + 30, '', { kind: 'join' });
  neu(K.allgemein, P.mia, 26 * 60, 'Guten Morgen zusammen ☀️', {
    reactions: [r('👋', P.lena, P.kai)],
  });
  const grillen = neu(K.allgemein, P.jonas, 25 * 60, 'Wer ist am Samstag beim Grillen dabei? 🔥');
  neu(K.allgemein, P.lena, 24 * 60 + 50, 'Ich bring Nudelsalat mit 🥗', { replyToId: grillen.id });
  neu(K.allgemein, P.jonas, 24 * 60 + 45, 'Grillen bei Jonas', {
    kind: 'event',
    event: { startsAt: naechster(6, 17), yes: [P.mia, P.lena, P.kai], maybe: [P.sam], no: [] },
  });
  const tische = neu(K.allgemein, P.kai, 24 * 60 + 30, 'Wer kann Tische und Bänke mitbringen?');
  neu(K.allgemein, P.jonas, 24 * 60 + 20, 'Ich hab zwei Biertische 🍻', {
    threadRootId: tische.id,
  });
  neu(K.allgemein, P.mia, 24 * 60 + 10, 'Ich frag meine Eltern wegen der Bänke', {
    threadRootId: tische.id,
  });
  neu(K.allgemein, P.kai, 24 * 60, 'Super, danke euch! 🙌', { threadRootId: tische.id });
  neu(K.allgemein, P.mia, 23 * 60, 'Was grillen wir?', {
    kind: 'poll',
    poll: {
      multiple: true,
      options: [
        { text: 'Würstel', userIds: [P.jonas, P.kai] },
        { text: 'Gemüsespieße', userIds: [P.lena, P.mia] },
        { text: 'Halloumi', userIds: [P.lena] },
        { text: 'Einfach alles 😋', userIds: [P.sam] },
      ],
    },
  });
  neu(K.allgemein, P.alex, 22 * 60, 'Ich kümmere mich um die Getränke 🍹', {
    reactions: [r('👍', P.mia, P.jonas), r('🙌', P.lena)],
  });
  neu(
    K.allgemein,
    P.lena,
    20 * 60,
    'Das Rezept für den Nudelsalat: https://rezepte.example.org/nudelsalat',
    {
      linkPreview: {
        url: 'https://rezepte.example.org/nudelsalat',
        title: 'Nudelsalat für den Sommer',
        description: 'Mit Pesto, Rucola und getrockneten Tomaten – in 20 Minuten fertig.',
        siteName: 'Rezepte (Beispiel)',
        imageUrl: nudelsalat(),
      },
    },
  );
  neu(
    K.allgemein,
    P.mia,
    6 * 60,
    'Kurze Erinnerung: Wer noch nicht abgestimmt hat, bitte bis **Freitag** 🙏',
    { pinnedAt: vor(6 * 60 - 1) },
  );
  neu(K.allgemein, P.alex, 3 * 60, '**Samstag:** sonnig, 24 °C ☀️ – perfektes Grillwetter.', {
    kind: 'bot',
    botName: 'Wetterbot',
  });
  neu(K.allgemein, P.jonas, 2 * 60 + 50, 'Perfekt 😎', { reactions: [r('☀️', P.mia)] });
  neu(K.allgemein, P.sam, 95, 'Sorry, ich kann erst ab 19 Uhr 🙈 Hebt mir was auf!');
  neu(K.allgemein, P.kai, 80, '@sam klar, wir lassen dir einen Halloumi übrig 😄', {
    reactions: [r('😂', P.sam, P.mia)],
  });

  // #urlaub-2027
  const gebucht = neu(
    K.urlaub,
    P.mia,
    2 * 24 * 60,
    'Die Hütte ist gebucht! 🏔️ Schaut euch mal den Ausblick an 😍',
    {
      reactions: [r('😍', P.alex, P.lena, P.jonas), r('🎉', P.kai)],
    },
  );
  neu(K.urlaub, P.mia, 2 * 24 * 60 - 1, '', {
    kind: 'file',
    file: bild(huette(), 'ausblick-huette.svg', 6_400),
  });
  neu(K.urlaub, P.jonas, 2 * 24 * 60 - 20, 'Wahnsinn. Wie viele Betten hat sie?', {
    replyToId: gebucht.id,
  });
  neu(K.urlaub, P.mia, 2 * 24 * 60 - 25, 'Acht Betten, Sauna und ein Kachelofen 🔥');
  neu(K.urlaub, P.lena, 2 * 24 * 60 - 30, 'Ich bin so dabei 🙌', { reactions: [r('❤️', P.mia)] });
  const packliste = neu(K.urlaub, P.kai, 30 * 60, 'Packliste kommt in den Thread 👇');
  neu(K.urlaub, P.kai, 30 * 60 - 2, 'Wanderschuhe 🥾 und Regenjacke', {
    threadRootId: packliste.id,
  });
  neu(K.urlaub, P.lena, 30 * 60 - 5, 'Spiele für den Abend 🎲', { threadRootId: packliste.id });
  neu(K.urlaub, P.mia, 30 * 60 - 9, 'Hüttenschlafsack nicht vergessen!', {
    threadRootId: packliste.id,
  });
  neu(K.urlaub, P.alex, 28 * 60, '', {
    kind: 'file',
    file: {
      url: textDatei(
        'Packliste Hütte (Demo)\n\n- Wanderschuhe\n- Regenjacke\n- Hüttenschlafsack\n- Stirnlampe\n- Spiele\n- Gute Laune\n',
      ),
      name: 'packliste.txt',
      size: 96,
      isImage: false,
    },
  });
  neu(K.urlaub, P.jonas, 4 * 60, 'Wer fährt mit dem Auto? Ich hab noch zwei Plätze frei 🚗');

  // #memes (die letzten drei ungelesen, eine erwähnt mich)
  neu(K.memes, P.kai, 3 * 24 * 60, 'Montagmorgen in einem Bild:');
  neu(K.memes, P.kai, 3 * 24 * 60 - 1, '', {
    kind: 'file',
    file: bild(montag(), 'montag.svg', 4_100),
  });
  const memesGelesen = neu(K.memes, P.lena, 3 * 24 * 60 - 10, '😂😂😂 so wahr', {
    reactions: [r('💯', P.mia, P.alex)],
  });
  neu(K.memes, P.sam, 55, 'Wer hat den Kühlschrank-Witz von gestern schon gesehen?');
  neu(K.memes, P.mia, 40, 'Ich kann nicht mehr 😂');
  neu(K.memes, P.jonas, 12, '@alex das musst du sehen 😂');

  // #orga (geschützt)
  neu(K.orga, P.mia, 5 * 24 * 60, 'Budget für die Hütte: 45 € pro Person und Nacht.');
  neu(K.orga, P.kai, 5 * 24 * 60 - 30, 'Passt. Ich sammle die Anzahlungen ein 💶', {
    pinnedAt: vor(5 * 24 * 60 - 31),
  });

  // Spieleabend
  neu(
    K.ankuendigungen,
    P.lena,
    4 * 24 * 60,
    '**Nächster Spieleabend:** Freitag, 19 Uhr bei mir. Bringt Snacks mit! 🍿',
    {
      pinnedAt: vor(4 * 24 * 60 - 1),
    },
  );
  neu(K.ankuendigungen, P.lena, 4 * 24 * 60 - 2, 'Spieleabend bei Lena', {
    kind: 'event',
    event: { startsAt: naechster(5, 19), yes: [P.alex, P.luca, P.kai], maybe: [P.mia], no: [] },
  });
  neu(K.brettspiele, P.noah, 2 * 24 * 60, '', { kind: 'join' });
  neu(K.brettspiele, P.luca, 2 * 24 * 60 - 30, 'Hat jemand Lust auf Flügelschlag? 🐦');
  const bsGelesen = neu(K.brettspiele, P.lena, 2 * 24 * 60 - 35, 'Immer!', {
    reactions: [r('🐦', P.luca)],
  });
  neu(K.brettspiele, P.luca, 70, '@alex bringst du am Freitag Azul mit?');
  neu(K.brettspiele, P.kai, 25, 'Ich hab die Erweiterung gekauft 🎉');
  neu(K.online, P.kai, 6 * 60, 'Heute Abend jemand online? 🎮');
  neu(K.online, P.luca, 5 * 60, 'Ab 21 Uhr bin ich da');

  // Laufgruppe
  neu(K.training, P.kai, 2 * 24 * 60, 'Donnerstag 18 Uhr Intervalltraining am Fluss – wer kommt?');
  neu(K.training, P.kai, 2 * 24 * 60 - 1, 'Welches Tempo passt euch?', {
    kind: 'poll',
    poll: {
      multiple: false,
      options: [
        { text: 'Locker (6:30 min/km)', userIds: [P.zoe, P.sam] },
        { text: 'Mittel (5:30 min/km)', userIds: [P.kai] },
        { text: 'Schnell (4:45 min/km)', userIds: [] },
      ],
    },
  });
  neu(K.training, P.zoe, 2 * 24 * 60 - 40, 'Bin dabei 🏃‍♀️');
  neu(K.strecken, P.kai, 5 * 24 * 60, 'Neue 8-km-Runde, fast ohne Ampeln 🗺️');
  neu(K.strecken, P.kai, 5 * 24 * 60 - 1, '', {
    kind: 'file',
    file: bild(strecke(), 'runde-am-fluss.svg', 5_200),
  });

  // Private Chats und Gruppe
  neu(K.dmMia, P.mia, 2 * 24 * 60, 'Danke nochmal fürs Helfen beim Umzug! 💜');
  neu(K.dmMia, P.alex, 2 * 24 * 60 - 5, 'Gerne! Sag Bescheid, wenn du wieder was brauchst.');
  neu(K.dmMia, P.mia, 2 * 24 * 60 - 7, 'Mach ich 😊', { reactions: [r('❤️', P.alex)] });
  const jonasGelesen = neu(K.dmJonas, P.alex, 3 * 24 * 60, 'Danke für die Fotos vom Wochenende!');
  neu(K.dmJonas, P.jonas, 35, 'Hast du heute Abend kurz Zeit? Wegen der Fahrt zur Hütte 🚗');
  neu(K.gruppe, P.lena, 26 * 60, 'Ich hab die Anzahlung überwiesen ✅');
  neu(K.gruppe, P.jonas, 25 * 60, 'Top!');
  neu(K.gruppe, P.alex, 24 * 60, 'Dann fehlt nur noch die Einkaufsliste 🛒');

  // ---- Gelesen: alles bis auf #memes, #brettspiele und Jonas
  for (const k of z.kanaele) {
    const letzte = z.nachrichten.filter((m) => m.channelId === k.id).at(-1);
    if (letzte) z.gelesen[k.id] = letzte.id;
  }
  z.gelesen[K.memes] = memesGelesen.id;
  z.gelesen[K.brettspiele] = bsGelesen.id;
  z.gelesen[K.dmJonas] = jonasGelesen.id;

  // ---- Freunde
  z.freunde = [
    { userId: P.mia, status: 'friend', since: vor(300 * 24 * 60) },
    { userId: P.jonas, status: 'friend', since: vor(280 * 24 * 60) },
    { userId: P.lena, status: 'friend', since: vor(200 * 24 * 60) },
    { userId: P.kai, status: 'friend', since: vor(150 * 24 * 60) },
    { userId: P.noah, status: 'incoming', since: vor(90) },
    { userId: P.emma, status: 'outgoing', since: vor(2 * 24 * 60) },
  ];

  // ---- Sonstiges
  z.geplant = [
    {
      id: guid('9', 21),
      channelId: K.urlaub,
      kind: 'remind',
      content: 'Anzahlung für die Hütte prüfen',
      sendAt: iso(Date.now() + 2 * TAG),
    },
  ];
  z.webhooks = [
    { id: guid('f', 1), channelId: K.allgemein, name: 'Wetterbot', createdAt: vor(60 * 24 * 60) },
  ];
  return z;
}

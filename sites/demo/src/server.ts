// Live-Demo: der „Server“ im Browser. Beantwortet jede Anfrage an /api/… aus dem Speicher dieses Tabs
// (daten.ts) und verschickt Ereignisse wie der echte Server über den WebSocket (netz.ts). Nichts davon
// verlässt den Browser; beim Neuladen beginnt die Demo von vorn.
import {
  BADGES_SHOWN_MAX,
  FILE_MAX_BYTES,
  GUILDS_PER_USER_MAX,
  GUILD_PERMISSIONS,
  SEARCH_PAGE_SIZE,
  createChannelSchema,
  createEventSchema,
  createGuildSchema,
  createPollSchema,
  messageContentSchema,
  scheduleSchema,
  updateProfileSchema,
  type AdminUserDto,
  type BadgeDto,
  type ChannelDto,
  type DmChannelDto,
  type FriendDto,
  type GuildDto,
  type GuildPermission,
  type MemberDto,
  type MessageDto,
  type MessageRefDto,
  type ProfileDto,
  type PublicUserDto,
  type ReactionDto,
  type RoleDto,
  type SearchResultDto,
  type UnreadDto,
  type UserDto,
  type VoicePeerDto,
  type WsServerMessage,
} from '@disslxt/shared';
import {
  guid,
  startZustand,
  type Kanal,
  type Nachricht,
  type Person,
  type Server,
  type Zustand,
} from './daten';

export type Ziel = { kanal: string } | { alle: true };
export interface Antwort {
  status: number;
  body?: unknown;
}

/** Wird zur Fehler-Antwort { error: { code, message } } wie beim echten Server. */
export class Fehler extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const NUR_ECHT = 'In der Demo nicht möglich – in der echten App klappt das.';
const demoFehler = (text = NUR_ECHT) => new Fehler(403, 'DEMO', text);
const nichtGefunden = (was = 'Nicht gefunden') => new Fehler(404, 'NOT_FOUND', was);
const verboten = (was = 'Dafür fehlen dir die Rechte') => new Fehler(403, 'FORBIDDEN', was);

const BADGES: BadgeDto[] = [
  {
    id: 'owner',
    label: 'Owner',
    emoji: '👑',
    description: 'Betreiber von disslxt',
    requirement: 'owner',
  },
  {
    id: 'admin',
    label: 'Admin',
    emoji: '🛡️',
    description: 'Moderiert disslxt',
    requirement: 'admin',
  },
  {
    id: 'member',
    label: 'Mitglied',
    emoji: '👋',
    description: 'Dabei seit dem Start – für alle',
    requirement: 'all',
  },
  {
    id: 'early-adopter',
    label: 'Early Adopter',
    emoji: '🌱',
    description: 'Gehörte zu den Ersten auf disslxt',
    requirement: 'manual',
  },
  {
    id: 'supporter',
    label: 'Unterstützer',
    emoji: '💚',
    description: 'Hat disslxt unterstützt',
    requirement: 'manual',
  },
];

/** Platzhalter aus den Routen (:id, :rid …). */
type Params = Record<'id' | 'rid' | 'uid' | 'cid' | 'wid' | 'code', string>;
type Handler = (p: Params, body: unknown, q: URLSearchParams) => unknown;

function pruefen<T>(
  schema: {
    safeParse: (
      x: unknown,
    ) => { success: true; data: T } | { success: false; error: { issues: { message: string }[] } };
  },
  x: unknown,
): T {
  const r = schema.safeParse(x);
  if (!r.success)
    throw new Fehler(400, 'VALIDATION_ERROR', r.error.issues[0]?.message ?? 'Ungültige Eingabe');
  return r.data;
}

/** Vergleicht Nachrichten-Ids (Dezimalzahlen ohne führende Nullen) wie die App. */
export function compareIds(a: string, b: string): number {
  if (a.length !== b.length) return a.length - b.length;
  return a < b ? -1 : a > b ? 1 : 0;
}

const obj = (x: unknown): Record<string, unknown> =>
  x && typeof x === 'object' ? (x as Record<string, unknown>) : {};
const jetzt = () => new Date().toISOString();

export class DemoServer {
  z: Zustand = startZustand();
  private hoerer = new Set<(ziel: Ziel, msg: WsServerMessage) => void>();
  private routen: {
    methode: string;
    muster: RegExp;
    namen: string[];
    h: Handler;
    offen: boolean;
  }[] = [];
  /** Wird nach jeder eigenen Nachricht aufgerufen (leben.ts lässt dann jemand antworten). */
  nachEigenerNachricht: ((m: Nachricht) => void) | null = null;
  /** Hinweis-Zeile für Dinge, die in der Demo nur so tun (band.ts). */
  hinweis: (text: string) => void = () => undefined;

  constructor() {
    this.routenAnlegen();
  }

  // -------------------------------------------------------------------------------- Ereignisse
  aufEreignis(fn: (ziel: Ziel, msg: WsServerMessage) => void): () => void {
    this.hoerer.add(fn);
    return () => this.hoerer.delete(fn);
  }
  senden(ziel: Ziel, msg: WsServerMessage): void {
    for (const fn of this.hoerer) fn(ziel, msg);
  }

  // -------------------------------------------------------------------------------- Anfragen
  anfrage(methode: string, pfad: string, body: unknown): Antwort {
    const url = new URL(pfad, 'http://demo.invalid');
    const weg = url.pathname.replace(/^\/api/, '');
    for (const r of this.routen) {
      if (r.methode !== methode) continue;
      const m = r.muster.exec(weg);
      if (!m) continue;
      const p = {} as Params;
      r.namen.forEach(
        (n, i) => ((p as Record<string, string>)[n] = decodeURIComponent(m[i + 1] ?? '')),
      );
      try {
        if (!this.z.angemeldet && !r.offen) {
          throw new Fehler(401, 'UNAUTHORIZED', 'Nicht angemeldet');
        }
        const aus = r.h(p, body, url.searchParams);
        return aus === undefined ? { status: 204 } : { status: 200, body: aus };
      } catch (e) {
        if (e instanceof Fehler)
          return { status: e.status, body: { error: { code: e.code, message: e.message } } };
        // eslint-disable-next-line no-console
        console.error('Demo-Server:', e);
        return {
          status: 500,
          body: { error: { code: 'INTERNAL', message: 'Demo: unerwarteter Fehler' } },
        };
      }
    }
    return {
      status: methode === 'GET' ? 404 : 403,
      body: {
        error: {
          code: methode === 'GET' ? 'NOT_FOUND' : 'DEMO',
          message: methode === 'GET' ? 'Nicht gefunden' : NUR_ECHT,
        },
      },
    };
  }

  /** `offen`: geht auch abgemeldet (Anmelden, Registrieren …) wie beim echten Server. */
  private route(methode: string, muster: string, h: Handler, offen = false): void {
    const namen: string[] = [];
    const re = muster.replace(/:(\w+)/g, (_m, n: string) => {
      namen.push(n);
      return '([^/]+)';
    });
    this.routen.push({ methode, muster: new RegExp(`^${re}$`), namen, h, offen });
  }

  // -------------------------------------------------------------------------------- Hilfen
  get ich(): Person {
    return this.person(this.z.ich);
  }
  person(id: string): Person {
    const p = this.z.personen.get(id);
    if (!p) throw nichtGefunden('Niemand gefunden');
    return p;
  }
  oeffentlich(p: Person): PublicUserDto {
    return {
      id: p.id,
      username: p.username,
      displayName: p.displayName,
      avatarUrl: p.avatarUrl,
      role: p.role,
      badges: p.badges,
      tag: p.tag,
      status: p.status,
    };
  }
  userDto(): UserDto {
    return { ...this.oeffentlich(this.ich), email: this.ich.email };
  }
  server(id: string): Server {
    const s = this.z.server.find((x) => x.id === id && x.members.includes(this.z.ich));
    if (!s) throw nichtGefunden('Server nicht gefunden');
    return s;
  }
  guildDto(s: Server): GuildDto {
    const {
      members: _m,
      memberRoles: _r,
      roles: _ro,
      categories: _c,
      bans: _b,
      muted: _mu,
      ...dto
    } = s;
    return dto;
  }
  rechte(s: Server): GuildPermission[] {
    if (s.ownerId === this.z.ich) return [...GUILD_PERMISSIONS];
    const ids = s.memberRoles[this.z.ich] ?? [];
    return [...new Set(s.roles.filter((r) => ids.includes(r.id)).flatMap((r) => r.permissions))];
  }
  darf(s: Server, recht: GuildPermission): void {
    if (!this.rechte(s).includes(recht)) throw verboten();
  }
  sichtbar(k: Kanal): boolean {
    if (k.kind === 'dm' || k.kind === 'group') return !!k.dmMembers?.includes(this.z.ich);
    const s = this.z.server.find((x) => x.id === k.guildId);
    if (!s || !s.members.includes(this.z.ich)) return false;
    if (!k.restricted || s.ownerId === this.z.ich) return true;
    const meine = s.memberRoles[this.z.ich] ?? [];
    return (k.roleIds ?? []).some((r) => meine.includes(r));
  }
  kanal(id: string): Kanal {
    const k = this.z.kanaele.find((x) => x.id === id);
    if (!k || !this.sichtbar(k)) throw nichtGefunden('Kanal nicht gefunden');
    return k;
  }
  channelDto(k: Kanal): ChannelDto {
    const { dmMembers: _d, ownerId: _o, roleIds: _r, ...dto } = k;
    return dto;
  }
  nachricht(id: string): Nachricht {
    const m = this.z.nachrichten.find((x) => x.id === id);
    if (!m) throw nichtGefunden('Nachricht nicht gefunden');
    this.kanal(m.channelId);
    return m;
  }
  msgDto(m: Nachricht): MessageDto {
    const autor = this.person(m.authorId);
    let replyTo: MessageRefDto | null = null;
    if (m.replyToId) {
      const r = this.z.nachrichten.find((x) => x.id === m.replyToId);
      if (r) {
        const a = this.person(r.authorId);
        replyTo = {
          id: r.id,
          author: { id: a.id, username: a.username, displayName: a.displayName },
          kind: r.kind,
          excerpt: [...r.content].slice(0, 100).join(''),
        };
      }
    }
    return {
      id: m.id,
      channelId: m.channelId,
      author: this.oeffentlich(autor),
      kind: m.kind,
      content: m.content,
      audio: null,
      file: m.file,
      gif: null,
      reactions: m.reactions,
      replyTo,
      pinnedAt: m.pinnedAt,
      linkPreview: m.linkPreview,
      poll: m.poll,
      event: m.event,
      botName: m.botName,
      threadRootId: m.threadRootId,
      threadCount: this.z.nachrichten.filter((x) => x.threadRootId === m.id).length,
      createdAt: m.createdAt,
      editedAt: m.editedAt,
    };
  }
  memberDto(s: Server, p: Person): MemberDto {
    return {
      userId: p.id,
      username: p.username,
      displayName: p.displayName,
      avatarUrl: p.avatarUrl,
      online: p.presence !== 'offline',
      presence: p.presence,
      role: p.role,
      badges: p.badges,
      tag: p.tag,
      status: p.status,
      roleIds: s.memberRoles[p.id] ?? [],
    };
  }
  dmDto(k: Kanal): DmChannelDto {
    const andere = (k.dmMembers ?? [])
      .filter((id) => id !== this.z.ich)
      .map((id) => this.person(id));
    const peer = andere[0] ?? this.ich;
    const letzte = this.z.nachrichten.filter((m) => m.channelId === k.id).at(-1);
    return {
      channel: this.channelDto(k),
      peer: this.oeffentlich(peer),
      members: andere.map((p) => this.oeffentlich(p)),
      ownerId: k.kind === 'group' ? (k.ownerId ?? null) : null,
      online: andere.some((p) => p.presence !== 'offline'),
      presence: k.kind === 'dm' ? peer.presence : undefined,
      lastMessageAt: letzte?.createdAt ?? null,
    };
  }
  freundDto(f: Zustand['freunde'][number]): FriendDto {
    const p = this.person(f.userId);
    return {
      user: this.oeffentlich(p),
      status: f.status,
      online: p.presence !== 'offline',
      presence: p.presence,
      since: f.since,
    };
  }
  peerDto(userId: string): VoicePeerDto {
    const p = this.person(userId);
    return {
      peerId: `demo${userId.slice(-8)}`,
      userId,
      username: p.username,
      displayName: p.displayName,
      avatarUrl: p.avatarUrl,
      muted: p.username === 'jonas',
      video: false,
    };
  }
  neueGuid(typ = '9'): string {
    return guid(typ, this.z.naechsteGuid++);
  }

  /** Neue Nachricht anlegen und wie der echte Server verteilen. */
  veroeffentlichen(m: Nachricht): MessageDto {
    this.z.nachrichten.push(m);
    const k = this.z.kanaele.find((x) => x.id === m.channelId);
    const dto = this.msgDto(m);
    if (k?.kind === 'dm' || k?.kind === 'group') {
      // Private Chats gehen an alle Mitglieder, auch ohne geöffneten Kanal.
      this.senden({ alle: true }, { type: 'message.created', data: { message: dto } });
    } else this.senden({ kanal: m.channelId }, { type: 'message.created', data: { message: dto } });
    if (k?.guildId && !m.threadRootId) {
      const erwaehnt = [
        ...m.content.matchAll(/(?:^|[^A-Za-z0-9_@])@([A-Za-z0-9_]{3,32})(?![A-Za-z0-9_])/g),
      ].map((x) => (x[1] ?? '').toLowerCase());
      if (dto.replyTo) erwaehnt.push(dto.replyTo.author.username.toLowerCase());
      this.senden(
        { alle: true },
        {
          type: 'channel.activity',
          data: {
            channelId: k.id,
            guildId: k.guildId,
            messageId: m.id,
            authorId: m.authorId,
            mentions: erwaehnt,
          },
        },
      );
    }
    if (m.threadRootId) {
      const root = this.z.nachrichten.find((x) => x.id === m.threadRootId);
      if (root)
        this.senden(
          { kanal: root.channelId },
          { type: 'message.updated', data: { message: this.msgDto(root) } },
        );
    }
    return dto;
  }

  neueNachricht(
    channelId: string,
    authorId: string,
    content: string,
    extra: Partial<Nachricht> = {},
  ): Nachricht {
    return {
      id: String(this.z.naechsteId++),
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
      createdAt: jetzt(),
      editedAt: null,
      ...extra,
    };
  }

  aktualisiert(m: Nachricht): MessageDto {
    const dto = this.msgDto(m);
    this.senden({ kanal: m.channelId }, { type: 'message.updated', data: { message: dto } });
    return dto;
  }

  reagieren(m: Nachricht, userId: string, emoji: string): ReactionDto[] {
    const r = m.reactions.find((x) => x.emoji === emoji);
    if (r?.userIds.includes(userId)) {
      r.userIds = r.userIds.filter((u) => u !== userId);
      r.count = r.userIds.length;
      if (r.count === 0) m.reactions = m.reactions.filter((x) => x !== r);
    } else if (r) {
      r.userIds = [...r.userIds, userId];
      r.count = r.userIds.length;
    } else {
      if (m.reactions.length >= 20)
        throw new Fehler(400, 'BAD_REQUEST', 'Zu viele verschiedene Reaktionen');
      m.reactions = [...m.reactions, { emoji, count: 1, userIds: [userId] }];
    }
    m.reactions = m.reactions.map((x) => ({ ...x }));
    this.senden(
      { kanal: m.channelId },
      {
        type: 'message.reactions',
        data: { id: m.id, channelId: m.channelId, reactions: m.reactions },
      },
    );
    return m.reactions;
  }

  ungelesen(): UnreadDto[] {
    const aus: UnreadDto[] = [];
    const name = this.ich.username.toLowerCase();
    for (const k of this.z.kanaele) {
      if (k.kind === 'voice' || !this.sichtbar(k)) continue;
      const bis = this.z.gelesen[k.id] ?? '0';
      const neu = this.z.nachrichten.filter(
        (m) =>
          m.channelId === k.id &&
          !m.threadRootId &&
          m.authorId !== this.z.ich &&
          compareIds(m.id, bis) > 0,
      );
      if (neu.length === 0) continue;
      const erw = neu.filter((m) => m.content.toLowerCase().includes(`@${name}`)).length;
      aus.push({
        channelId: k.id,
        guildId: k.guildId,
        count: neu.length,
        mentions: erw,
        lastReadId: bis,
      });
    }
    return aus;
  }

  sprachStatus(guildId: string | null, kanalId: string): void {
    this.senden(
      { alle: true },
      {
        type: 'voice.state',
        data: {
          guildId,
          channelId: kanalId,
          peers: (this.z.sprache[kanalId] ?? []).map((u) => this.peerDto(u)),
        },
      },
    );
  }

  // -------------------------------------------------------------------------------- Routen
  private routenAnlegen(): void {
    const r = this.route.bind(this);
    const z = () => this.z;

    // ---- Anmeldung (die Demo meldet dich als „Alex“ an – egal mit welchen Angaben)
    r(
      'GET',
      '/auth/me',
      () => {
        if (!z().angemeldet) throw new Fehler(401, 'UNAUTHORIZED', 'Nicht angemeldet');
        return { user: this.userDto() };
      },
      true,
    );
    r(
      'POST',
      '/auth/login',
      (_p, b) => {
        const { email, password } = obj(b);
        if (!email || !password)
          throw new Fehler(
            400,
            'VALIDATION_ERROR',
            'E-Mail und Passwort eingeben (in der Demo geht jedes).',
          );
        z().angemeldet = true;
        return { user: this.userDto() };
      },
      true,
    );
    r('POST', '/auth/logout', () => {
      z().angemeldet = false;
      this.hinweis(
        'Demo: Abgemeldet. Mit beliebiger E-Mail und beliebigem Passwort kommst du wieder rein.',
      );
    });
    r(
      'POST',
      '/auth/register',
      () => {
        this.hinweis(
          'Demo: Es wird keine E-Mail verschickt. Melde dich einfach mit beliebigen Angaben an.',
        );
        return { status: 'verification_sent' };
      },
      true,
    );
    r('POST', '/auth/resend-verification', () => ({ status: 'verification_sent' }), true);
    r(
      'POST',
      '/auth/verify-email',
      () => {
        throw demoFehler('Bestätigungslinks gibt es in der Demo nicht – melde dich einfach an.');
      },
      true,
    );
    r(
      'POST',
      '/auth/forgot-password',
      () => {
        this.hinweis('Demo: Es wird keine E-Mail verschickt.');
        return { status: 'reset_sent' };
      },
      true,
    );
    r(
      'POST',
      '/auth/reset-password',
      () => {
        throw demoFehler();
      },
      true,
    );
    r(
      'POST',
      '/auth/login/two-factor',
      () => {
        z().angemeldet = true;
        return { user: this.userDto() };
      },
      true,
    );
    r(
      'POST',
      '/auth/passkey/options',
      () => {
        throw demoFehler(
          'Passkeys gehen in der Demo nicht – melde dich mit beliebiger E-Mail und beliebigem Passwort an.',
        );
      },
      true,
    );

    // ---- Konto und Sicherheit
    r('GET', '/account/passkeys', () => ({ passkeys: z().passkeys }));
    r('POST', '/account/passkeys/options', () => {
      throw demoFehler('Passkeys lassen sich in der Demo nicht anlegen.');
    });
    r('DELETE', '/account/passkeys/:id', (p) => {
      z().passkeys = z().passkeys.filter((x) => x.id !== p.id);
    });
    r('GET', '/account/two-factor', () => ({
      enabled: z().zweiFaktor,
      recoveryCodesLeft: z().zweiFaktor ? 10 : 0,
      available: true,
    }));
    r('POST', '/account/two-factor/setup', () => ({
      secret: 'DEMODEMODEMODEMO',
      uri: 'otpauth://totp/disslxt%20Demo:alex?secret=DEMODEMODEMODEMO&issuer=disslxt%20Demo',
    }));
    const codes = () =>
      Array.from({ length: 10 }, (_x, i) => `demo-${String(1000 + i * 137).slice(-4)}-code`);
    r('POST', '/account/two-factor/enable', () => {
      z().zweiFaktor = true;
      this.hinweis(
        'Demo: Zwei-Faktor ist nur zum Schein eingeschaltet – jeder Code wird angenommen.',
      );
      return { recoveryCodes: codes() };
    });
    r('POST', '/account/two-factor/disable', () => {
      z().zweiFaktor = false;
    });
    r('POST', '/account/two-factor/recovery-codes', () => ({ recoveryCodes: codes() }));
    r('GET', '/account/sessions', () => ({ sessions: z().sitzungen }));
    r('DELETE', '/account/sessions/:id', (p) => {
      z().sitzungen = z().sitzungen.filter((s) => s.id !== p.id || s.current);
    });
    r('POST', '/account/sessions/end-others', () => {
      const vorher = z().sitzungen.length;
      z().sitzungen = z().sitzungen.filter((s) => s.current);
      return { ended: vorher - z().sitzungen.length };
    });
    r('DELETE', '/users/me', () => {
      throw demoFehler(
        'Das Demo-Konto lässt sich nicht löschen – in der echten App geht das unter Einstellungen › Konto.',
      );
    });

    // ---- Profil und Abzeichen
    r('PATCH', '/users/me', (_p, b) => {
      const x = pruefen(updateProfileSchema, b);
      const ich = this.ich;
      if (x.displayName !== undefined) ich.displayName = x.displayName;
      if (x.statusEmoji !== undefined || x.statusText !== undefined) {
        const emoji = x.statusEmoji !== undefined ? x.statusEmoji : (ich.status?.emoji ?? null);
        const text = x.statusText !== undefined ? x.statusText : (ich.status?.text ?? null);
        ich.status = emoji || text ? { emoji, text } : null;
      }
      if (x.tagGuildId !== undefined) {
        if (x.tagGuildId === null) ich.tag = null;
        else {
          const s = this.server(x.tagGuildId);
          if (!s.tag) throw new Fehler(400, 'BAD_REQUEST', 'Dieser Server hat keinen Tag');
          ich.tag = { guildId: s.id, text: s.tag, emoji: s.tagEmoji };
        }
      }
      this.senden({ alle: true }, { type: 'user.updated', data: { user: this.oeffentlich(ich) } });
      return { user: this.userDto() };
    });
    r('PUT', '/users/me/avatar', (_p, b) => {
      if (!(b instanceof Blob)) throw new Fehler(400, 'BAD_REQUEST', 'Kein Bild');
      this.ich.avatarUrl = URL.createObjectURL(b);
      this.senden(
        { alle: true },
        { type: 'user.updated', data: { user: this.oeffentlich(this.ich) } },
      );
      return { user: this.userDto() };
    });
    r('DELETE', '/users/me/avatar', () => {
      this.ich.avatarUrl = null;
      this.senden(
        { alle: true },
        { type: 'user.updated', data: { user: this.oeffentlich(this.ich) } },
      );
      return { user: this.userDto() };
    });
    r('GET', '/users/:id/profile', (p) => {
      const x = this.person(p.id);
      const profil: ProfileDto = {
        ...this.oeffentlich(x),
        role: x.role,
        badges: x.badges,
        createdAt: x.createdAt,
      };
      return { profile: profil };
    });
    r('GET', '/badges', () => ({ badges: BADGES }));
    const verfuegbar = () =>
      BADGES.filter(
        (b) =>
          b.requirement === 'all' ||
          (b.requirement === 'owner' && this.ich.role === 'owner') ||
          (b.requirement === 'admin' && this.ich.role !== 'user') ||
          (b.requirement === 'manual' && b.id === 'early-adopter'),
      );
    r('GET', '/users/me/badges', () => ({ available: verfuegbar(), shown: this.ich.badges }));
    r('PUT', '/users/me/badges', (_p, b) => {
      const ids = (obj(b).badgeIds as string[]) ?? [];
      if (ids.length > BADGES_SHOWN_MAX)
        throw new Fehler(400, 'BAD_REQUEST', `Höchstens ${BADGES_SHOWN_MAX} Abzeichen anzeigen`);
      this.ich.badges = ids.filter((id) => verfuegbar().some((x) => x.id === id));
      this.senden(
        { alle: true },
        { type: 'user.updated', data: { user: this.oeffentlich(this.ich) } },
      );
      return { user: this.userDto() };
    });

    // ---- Admin-Bereich (in der Demo ist Alex kein Betreiber – die Antworten gibt es trotzdem)
    r('GET', '/admin/users', () => ({
      users: [...z().personen.values()].map((p): AdminUserDto => ({
        id: p.id,
        username: p.username,
        displayName: p.displayName,
        avatarUrl: p.avatarUrl,
        role: p.role,
        online: p.presence !== 'offline',
        createdAt: p.createdAt,
      })),
    }));
    r('POST', '/admin/users/:id/kick', () => {
      throw demoFehler('In der Demo wird niemand abgemeldet.');
    });
    r('PUT', '/admin/users/:id/role', (p, b) => {
      const x = this.person(p.id);
      if (x.role === 'owner')
        throw new Fehler(403, 'OWNER_PROTECTED', 'Der Betreiber bleibt Betreiber');
      const role = obj(b).role;
      if (role !== 'admin' && role !== 'user')
        throw new Fehler(400, 'BAD_REQUEST', 'Unbekannte Rolle');
      x.role = role;
    });
    r('GET', '/admin/storage', () => ({ usedBytes: 3.4e9, limitBytes: 40e9 }));
    r('GET', '/admin/status', () => ({
      entries: [
        { name: 'Datenbank', up: true, ms: 3 },
        { name: 'Mailversand', up: true, ms: 118 },
        { name: 'Push-Dienst', up: true, ms: 46 },
        { name: 'Sprachabschrift', up: true, ms: 21 },
        { name: 'Backup (letzte Nacht)', up: true, ms: null },
      ],
    }));
    r('GET', '/voice/turn-usage', () => ({
      month: new Date().toISOString().slice(0, 7),
      usedBytes: 12.6e9,
      limitBytes: 900e9,
      exhausted: false,
      configured: true,
    }));
    r('POST', '/voice/turn-usage', () => undefined);
    r('GET', '/voice/ice-servers', () => ({ iceServers: [] }));

    // ---- Server
    r('GET', '/guilds', () => ({
      guilds: z()
        .server.filter((s) => s.members.includes(z().ich))
        .map((s) => this.guildDto(s)),
    }));
    r('POST', '/guilds', (_p, b) => {
      const { name } = pruefen(createGuildSchema, b);
      if (z().server.filter((s) => s.ownerId === z().ich).length >= GUILDS_PER_USER_MAX) {
        throw new Fehler(403, 'GUILD_LIMIT', `Du hast schon ${GUILDS_PER_USER_MAX} eigene Server`);
      }
      const s: Server = {
        id: this.neueGuid('b'),
        name,
        ownerId: z().ich,
        inviteCode: `demo${z().naechsteGuid}`,
        iconUrl: null,
        tag: null,
        tagEmoji: null,
        inviteExpiresAt: null,
        inviteMaxUses: null,
        inviteUses: 0,
        createdAt: jetzt(),
        members: [z().ich],
        memberRoles: {},
        roles: [],
        categories: [],
        bans: [],
        muted: false,
      };
      z().server.push(s);
      const k: Kanal = {
        id: this.neueGuid('c'),
        guildId: s.id,
        name: 'general',
        kind: 'text',
        restricted: false,
        description: null,
        categoryId: null,
        position: 0,
        createdAt: jetzt(),
      };
      z().kanaele.push(k);
      this.hinweis('Demo: Der neue Server existiert nur in diesem Tab.');
      return { guild: this.guildDto(s), channels: [this.channelDto(k)] };
    });
    r('GET', '/guilds/:id', (p) => ({ guild: this.guildDto(this.server(p.id)) }));
    r('PATCH', '/guilds/:id', (p, b) => {
      const s = this.server(p.id);
      if (s.ownerId !== z().ich) throw verboten();
      const x = obj(b);
      if (typeof x.name === 'string' && x.name.trim()) s.name = x.name.trim();
      if (typeof x.tag === 'string') s.tag = x.tag.trim().toUpperCase() || null;
      if (x.tagEmoji !== undefined) s.tagEmoji = (x.tagEmoji as string | null) ?? null;
      this.senden({ alle: true }, { type: 'guild.updated', data: { guild: this.guildDto(s) } });
      return { guild: this.guildDto(s) };
    });
    r('PUT', '/guilds/:id/icon', (p, b) => {
      const s = this.server(p.id);
      if (!(b instanceof Blob)) throw new Fehler(400, 'BAD_REQUEST', 'Kein Bild');
      s.iconUrl = URL.createObjectURL(b);
      this.senden({ alle: true }, { type: 'guild.updated', data: { guild: this.guildDto(s) } });
      return { guild: this.guildDto(s) };
    });
    r('DELETE', '/guilds/:id/icon', (p) => {
      const s = this.server(p.id);
      s.iconUrl = null;
      this.senden({ alle: true }, { type: 'guild.updated', data: { guild: this.guildDto(s) } });
      return { guild: this.guildDto(s) };
    });
    r('POST', '/guilds/:id/leave', (p) => {
      const s = this.server(p.id);
      if (s.ownerId === z().ich)
        throw new Fehler(400, 'OWNER_CANNOT_LEAVE', 'Als Inhaber kannst du den Server nur löschen');
      s.members = s.members.filter((u) => u !== z().ich);
    });
    r('DELETE', '/guilds/:id', (p, b) => {
      const s = this.server(p.id);
      if (s.ownerId !== z().ich) throw verboten();
      if (obj(b).name !== s.name) throw new Fehler(400, 'BAD_REQUEST', 'Der Name stimmt nicht');
      z().server = z().server.filter((x) => x !== s);
      this.senden({ alle: true }, { type: 'guild.deleted', data: { guildId: s.id } });
    });
    r('GET', '/guilds/:id/members', (p) => {
      const s = this.server(p.id);
      return { members: s.members.map((u) => this.memberDto(s, this.person(u))) };
    });
    r('PUT', '/guilds/:id/notifications', (p, b) => {
      const s = this.server(p.id);
      s.muted = !!obj(b).muted;
      return { muted: s.muted };
    });
    r('POST', '/guilds/:id/invite', (p, b) => {
      const s = this.server(p.id);
      this.darf(s, 'manage_invites');
      const x = obj(b);
      s.inviteMaxUses = (x.maxUses as number | null) ?? null;
      s.inviteExpiresAt = x.expiresInHours
        ? new Date(Date.now() + Number(x.expiresInHours) * 3_600_000).toISOString()
        : null;
      if (x.regenerate) s.inviteCode = `neu${z().naechsteGuid++}`;
      s.inviteUses = 0;
      return { guild: this.guildDto(s) };
    });
    r('GET', '/invites/:code', (p) => {
      const s = z().server.find((x) => x.inviteCode === p.code);
      if (!s) throw new Fehler(404, 'INVITE_NOT_FOUND', 'Diese Einladung gibt es nicht (mehr)');
      return {
        guild: { id: s.id, name: s.name, memberCount: s.members.length },
        alreadyMember: s.members.includes(z().ich),
      };
    });
    r('POST', '/invites/:code/join', (p) => {
      const s = z().server.find((x) => x.inviteCode === p.code);
      if (!s) throw new Fehler(404, 'INVITE_NOT_FOUND', 'Diese Einladung gibt es nicht (mehr)');
      if (!s.members.includes(z().ich)) s.members.push(z().ich);
      return { guild: this.guildDto(s) };
    });

    // ---- Rollen, Moderation
    r('GET', '/guilds/:id/roles', (p) => {
      const s = this.server(p.id);
      return {
        roles: [...s.roles].sort((a, b) => a.position - b.position),
        myPermissions: this.rechte(s),
      };
    });
    r('POST', '/guilds/:id/roles', (p, b) => {
      const s = this.server(p.id);
      if (s.ownerId !== z().ich) throw verboten('Rollen verwaltet nur der Inhaber');
      const x = obj(b);
      const rolle: RoleDto = {
        id: this.neueGuid('e'),
        name: String(x.name ?? 'Neue Rolle').trim() || 'Neue Rolle',
        color: (x.color as string | null) ?? null,
        permissions: ((x.permissions as GuildPermission[]) ?? []).filter((q) =>
          GUILD_PERMISSIONS.includes(q),
        ),
        position: s.roles.length,
      };
      s.roles.push(rolle);
      this.senden({ alle: true }, { type: 'guild.roles-changed', data: { guildId: s.id } });
      return { role: rolle };
    });
    r('PATCH', '/guilds/:id/roles/:rid', (p, b) => {
      const s = this.server(p.id);
      if (s.ownerId !== z().ich) throw verboten('Rollen verwaltet nur der Inhaber');
      const rolle = s.roles.find((x) => x.id === p.rid);
      if (!rolle) throw nichtGefunden();
      const x = obj(b);
      if (typeof x.name === 'string') rolle.name = x.name.trim() || rolle.name;
      if (x.color !== undefined) rolle.color = (x.color as string | null) ?? null;
      if (Array.isArray(x.permissions))
        rolle.permissions = (x.permissions as GuildPermission[]).filter((q) =>
          GUILD_PERMISSIONS.includes(q),
        );
      this.senden({ alle: true }, { type: 'guild.roles-changed', data: { guildId: s.id } });
      return { role: rolle };
    });
    r('DELETE', '/guilds/:id/roles/:rid', (p) => {
      const s = this.server(p.id);
      if (s.ownerId !== z().ich) throw verboten('Rollen verwaltet nur der Inhaber');
      s.roles = s.roles.filter((x) => x.id !== p.rid);
      for (const u of Object.keys(s.memberRoles))
        s.memberRoles[u] = (s.memberRoles[u] ?? []).filter((x) => x !== p.rid);
      this.senden({ alle: true }, { type: 'guild.roles-changed', data: { guildId: s.id } });
    });
    r('PUT', '/guilds/:id/roles/order', (p, b) => {
      const s = this.server(p.id);
      const ids = (obj(b).roleIds as string[]) ?? [];
      s.roles.forEach((x) => (x.position = Math.max(0, ids.indexOf(x.id))));
      this.senden({ alle: true }, { type: 'guild.roles-changed', data: { guildId: s.id } });
    });
    r('PUT', '/guilds/:id/members/:uid/roles', (p, b) => {
      const s = this.server(p.id);
      if (s.ownerId !== z().ich) throw verboten('Rollen vergibt nur der Inhaber');
      s.memberRoles[p.uid] = ((obj(b).roleIds as string[]) ?? []).filter((id) =>
        s.roles.some((x) => x.id === id),
      );
      this.senden({ alle: true }, { type: 'guild.roles-changed', data: { guildId: s.id } });
    });
    const entfernen = (s: Server, uid: string, grund: 'kicked' | 'banned') => {
      if (uid === s.ownerId)
        throw new Fehler(403, 'OWNER_PROTECTED', 'Den Inhaber kann man nicht entfernen');
      s.members = s.members.filter((u) => u !== uid);
      this.senden(
        { alle: true },
        { type: 'member.left', data: { guildId: s.id, userId: uid, reason: grund } },
      );
    };
    r('DELETE', '/guilds/:id/members/:uid', (p) => {
      const s = this.server(p.id);
      this.darf(s, 'kick_members');
      entfernen(s, p.uid, 'kicked');
      this.hinweis('Demo: Entfernt – nur in diesem Tab.');
    });
    r('POST', '/guilds/:id/bans', (p, b) => {
      const s = this.server(p.id);
      this.darf(s, 'ban_members');
      const uid = String(obj(b).userId ?? '');
      this.person(uid);
      entfernen(s, uid, 'banned');
      s.bans.push({ userId: uid, createdAt: jetzt() });
    });
    r('DELETE', '/guilds/:id/bans/:uid', (p) => {
      const s = this.server(p.id);
      this.darf(s, 'ban_members');
      s.bans = s.bans.filter((x) => x.userId !== p.uid);
    });
    r('GET', '/guilds/:id/bans', (p) => {
      const s = this.server(p.id);
      return {
        bans: s.bans.map((x) => ({
          user: this.oeffentlich(this.person(x.userId)),
          createdAt: x.createdAt,
        })),
      };
    });

    // ---- Kanäle und Kategorien
    r('GET', '/guilds/:id/channels', (p) => {
      this.server(p.id);
      return {
        channels: z()
          .kanaele.filter((k) => k.guildId === p.id && this.sichtbar(k))
          .sort((a, b) => a.position - b.position)
          .map((k) => this.channelDto(k)),
      };
    });
    r('POST', '/guilds/:id/channels', (p, b) => {
      const s = this.server(p.id);
      this.darf(s, 'manage_channels');
      const { name, kind } = pruefen(createChannelSchema, b);
      if (z().kanaele.some((k) => k.guildId === s.id && k.name === name))
        throw new Fehler(409, 'CHANNEL_EXISTS', 'Diesen Kanal gibt es schon');
      const k: Kanal = {
        id: this.neueGuid('c'),
        guildId: s.id,
        name,
        kind,
        restricted: false,
        description: null,
        categoryId: null,
        position: Math.max(0, ...z().kanaele.map((x) => x.position)) + 1,
        createdAt: jetzt(),
      };
      z().kanaele.push(k);
      this.senden(
        { alle: true },
        { type: 'channel.created', data: { channel: this.channelDto(k) } },
      );
      return { channel: this.channelDto(k) };
    });
    r('PATCH', '/channels/:id', (p, b) => {
      const k = this.kanal(p.id);
      if (!k.guildId) throw verboten();
      this.darf(this.server(k.guildId), 'manage_channels');
      const x = obj(b);
      if (typeof x.name === 'string') k.name = pruefen(createChannelSchema, { name: x.name }).name;
      if (typeof x.description === 'string') k.description = x.description.trim() || null;
      if (x.categoryId !== undefined) k.categoryId = (x.categoryId as string | null) ?? null;
      this.senden({ alle: true }, { type: 'guild.channels-changed', data: { guildId: k.guildId } });
      return { channel: this.channelDto(k) };
    });
    r('DELETE', '/channels/:id', (p, b) => {
      const k = this.kanal(p.id);
      if (!k.guildId) throw verboten();
      this.darf(this.server(k.guildId), 'manage_channels');
      if (obj(b).name !== k.name) throw new Fehler(400, 'BAD_REQUEST', 'Der Name stimmt nicht');
      z().kanaele = z().kanaele.filter((x) => x !== k);
      this.senden({ alle: true }, { type: 'guild.channels-changed', data: { guildId: k.guildId } });
    });
    r('PUT', '/guilds/:id/channels/order', (p, b) => {
      const s = this.server(p.id);
      this.darf(s, 'manage_channels');
      const liste = (obj(b).channels as { id: string; categoryId: string | null }[]) ?? [];
      liste.forEach((x, i) => {
        const k = z().kanaele.find((y) => y.id === x.id && y.guildId === s.id);
        if (k) {
          k.position = i;
          k.categoryId = x.categoryId;
        }
      });
      this.senden({ alle: true }, { type: 'guild.channels-changed', data: { guildId: s.id } });
    });
    r('GET', '/guilds/:id/categories', (p) => ({
      categories: [...this.server(p.id).categories].sort((a, b) => a.position - b.position),
    }));
    r('POST', '/guilds/:id/categories', (p, b) => {
      const s = this.server(p.id);
      this.darf(s, 'manage_channels');
      const name = String(obj(b).name ?? '').trim();
      if (!name) throw new Fehler(400, 'VALIDATION_ERROR', 'Name fehlt');
      const c = { id: this.neueGuid('d'), name, position: s.categories.length };
      s.categories.push(c);
      this.senden({ alle: true }, { type: 'guild.channels-changed', data: { guildId: s.id } });
      return { category: c };
    });
    r('DELETE', '/guilds/:id/categories/:cid', (p) => {
      const s = this.server(p.id);
      this.darf(s, 'manage_channels');
      s.categories = s.categories.filter((c) => c.id !== p.cid);
      z().kanaele.forEach((k) => {
        if (k.categoryId === p.cid) k.categoryId = null;
      });
      this.senden({ alle: true }, { type: 'guild.channels-changed', data: { guildId: s.id } });
    });
    r('PUT', '/guilds/:id/categories/order', (p, b) => {
      const s = this.server(p.id);
      const ids = (obj(b).categoryIds as string[]) ?? [];
      s.categories.forEach((c) => (c.position = Math.max(0, ids.indexOf(c.id))));
      this.senden({ alle: true }, { type: 'guild.channels-changed', data: { guildId: s.id } });
    });
    r('GET', '/channels/:id/access', (p) => ({ roleIds: this.kanal(p.id).roleIds ?? [] }));
    r('PUT', '/channels/:id/access', (p, b) => {
      const k = this.kanal(p.id);
      if (!k.guildId) throw verboten();
      this.darf(this.server(k.guildId), 'manage_channels');
      const x = obj(b);
      k.restricted = !!x.restricted;
      k.roleIds = (x.roleIds as string[]) ?? [];
      this.senden({ alle: true }, { type: 'guild.roles-changed', data: { guildId: k.guildId } });
    });

    // ---- Sprachkanäle und Anrufe (in der Demo nur zum Ansehen)
    r('GET', '/guilds/:id/voice', (p) => {
      this.server(p.id);
      const channels: Record<string, VoicePeerDto[]> = {};
      for (const k of z().kanaele.filter((x) => x.guildId === p.id && x.kind === 'voice')) {
        channels[k.id] = (z().sprache[k.id] ?? []).map((u) => this.peerDto(u));
      }
      return { channels };
    });
    r('GET', '/dms/:id/call', () => ({ peers: [] }));

    // ---- Nachrichten
    r('GET', '/channels/:id/messages', (p, _b, q) => {
      const k = this.kanal(p.id);
      const limit = Math.min(100, Number(q.get('limit') ?? 50) || 50);
      const before = q.get('before');
      let liste = z().nachrichten.filter((m) => m.channelId === k.id && !m.threadRootId);
      if (before) liste = liste.filter((m) => compareIds(m.id, before) < 0);
      const seite = liste.slice(-limit);
      return { messages: seite.map((m) => this.msgDto(m)), hasMore: liste.length > seite.length };
    });
    r('POST', '/channels/:id/messages', (p, b) => {
      const k = this.kanal(p.id);
      if (k.kind === 'voice')
        throw new Fehler(400, 'BAD_REQUEST', 'In Sprachkanäle kann man nicht schreiben');
      const x = obj(b);
      const content = pruefen(messageContentSchema, x.content);
      const replyToId = typeof x.replyToId === 'string' ? this.nachricht(x.replyToId).id : null;
      const threadRootId =
        typeof x.threadRootId === 'string' ? this.nachricht(x.threadRootId).id : null;
      const m = this.neueNachricht(k.id, z().ich, content, { replyToId, threadRootId });
      const dto = this.veroeffentlichen(m);
      z().gelesen[k.id] = m.id;
      this.nachEigenerNachricht?.(m);
      return { message: dto };
    });
    r('POST', '/channels/:id/files', (p, b, q) => {
      const k = this.kanal(p.id);
      if (!(b instanceof Blob)) throw new Fehler(400, 'BAD_REQUEST', 'Keine Datei');
      if (b.size > FILE_MAX_BYTES)
        throw new Fehler(413, 'PAYLOAD_TOO_LARGE', 'Die Datei ist zu groß (max. 25 MB)');
      const name = q.get('name') || 'datei';
      const isImage =
        /^image\/(png|jpe?g|gif|webp|avif)$/.test(b.type) ||
        /\.(png|jpe?g|gif|webp|avif)$/i.test(name);
      const m = this.neueNachricht(k.id, z().ich, '', {
        kind: 'file',
        file: { url: URL.createObjectURL(b), name, size: b.size, isImage },
      });
      const dto = this.veroeffentlichen(m);
      z().gelesen[k.id] = m.id;
      this.hinweis('Demo: Die Datei bleibt in deinem Browser – hochgeladen wird nichts.');
      return { message: dto };
    });
    r('POST', '/channels/:id/voice-messages', () => {
      throw demoFehler();
    });
    r('GET', '/messages/:id/thread', (p) => {
      const root = this.nachricht(p.id);
      return {
        replies: z()
          .nachrichten.filter((m) => m.threadRootId === root.id)
          .map((m) => this.msgDto(m)),
      };
    });
    r('PATCH', '/messages/:id', (p, b) => {
      const m = this.nachricht(p.id);
      if (m.authorId !== z().ich || m.kind === 'bot')
        throw new Fehler(403, 'NOT_AUTHOR', 'Nur eigene Nachrichten lassen sich bearbeiten');
      m.content = pruefen(messageContentSchema, obj(b).content);
      m.editedAt = jetzt();
      return { message: this.aktualisiert(m) };
    });
    r('DELETE', '/messages/:id', (p) => {
      const m = this.nachricht(p.id);
      const k = this.kanal(m.channelId);
      const s = k.guildId ? this.server(k.guildId) : null;
      if (m.authorId !== z().ich && !(s && this.rechte(s).includes('manage_messages'))) {
        throw new Fehler(403, 'NOT_AUTHOR', 'Das darfst du nicht löschen');
      }
      z().nachrichten = z().nachrichten.filter((x) => x !== m && x.threadRootId !== m.id);
      this.senden(
        { kanal: m.channelId },
        { type: 'message.deleted', data: { id: m.id, channelId: m.channelId } },
      );
    });
    r('POST', '/messages/:id/reactions', (p, b) => {
      const m = this.nachricht(p.id);
      const emoji = String(obj(b).emoji ?? '');
      if (!emoji) throw new Fehler(400, 'VALIDATION_ERROR', 'Emoji fehlt');
      return { reactions: this.reagieren(m, z().ich, emoji) };
    });
    r('POST', '/messages/:id/pin', (p, b) => {
      const m = this.nachricht(p.id);
      const pinned = !!obj(b).pinned;
      if (m.kind === 'join') throw new Fehler(400, 'BAD_REQUEST', 'Das kann man nicht anpinnen');
      m.pinnedAt = pinned ? jetzt() : null;
      return { message: this.aktualisiert(m) };
    });
    r('GET', '/channels/:id/pins', (p) => {
      const k = this.kanal(p.id);
      return {
        messages: z()
          .nachrichten.filter((m) => m.channelId === k.id && m.pinnedAt)
          .sort((a, b) => (b.pinnedAt ?? '').localeCompare(a.pinnedAt ?? ''))
          .map((m) => this.msgDto(m)),
      };
    });
    r('POST', '/messages/:id/hide-preview', (p) => {
      const m = this.nachricht(p.id);
      m.linkPreview = null;
      return { message: this.aktualisiert(m) };
    });
    r('POST', '/channels/:id/polls', (p, b) => {
      const k = this.kanal(p.id);
      const x = pruefen(createPollSchema, b);
      const m = this.neueNachricht(k.id, z().ich, x.question, {
        kind: 'poll',
        poll: { multiple: x.multiple, options: x.options.map((t) => ({ text: t, userIds: [] })) },
      });
      const dto = this.veroeffentlichen(m);
      this.nachEigenerNachricht?.(m);
      return { message: dto };
    });
    r('POST', '/messages/:id/vote', (p, b) => {
      const m = this.nachricht(p.id);
      if (!m.poll) throw new Fehler(400, 'BAD_REQUEST', 'Keine Umfrage');
      const i = Number(obj(b).option);
      const opt = m.poll.options[i];
      if (!opt) throw new Fehler(400, 'BAD_REQUEST', 'Diese Antwort gibt es nicht');
      const hatte = opt.userIds.includes(z().ich);
      m.poll = {
        ...m.poll,
        options: m.poll.options.map((o, j) => {
          const ohne = o.userIds.filter((u) => u !== z().ich);
          if (j === i) return { ...o, userIds: hatte ? ohne : [...ohne, z().ich] };
          return m.poll!.multiple ? o : { ...o, userIds: ohne };
        }),
      };
      this.senden(
        { kanal: m.channelId },
        { type: 'message.poll', data: { id: m.id, channelId: m.channelId, poll: m.poll } },
      );
      return { poll: m.poll };
    });
    r('POST', '/channels/:id/events', (p, b) => {
      const k = this.kanal(p.id);
      const x = pruefen(createEventSchema, b);
      const m = this.neueNachricht(k.id, z().ich, x.title, {
        kind: 'event',
        event: { startsAt: x.startsAt, yes: [z().ich], maybe: [], no: [] },
      });
      const dto = this.veroeffentlichen(m);
      this.nachEigenerNachricht?.(m);
      return { message: dto };
    });
    r('POST', '/messages/:id/rsvp', (p, b) => {
      const m = this.nachricht(p.id);
      if (!m.event) throw new Fehler(400, 'BAD_REQUEST', 'Kein Termin');
      const a = obj(b).answer as 'yes' | 'maybe' | 'no' | null;
      const ohne = (l: string[]) => l.filter((u) => u !== z().ich);
      const e = {
        ...m.event,
        yes: ohne(m.event.yes),
        maybe: ohne(m.event.maybe),
        no: ohne(m.event.no),
      };
      if (a) e[a] = [...e[a], z().ich];
      m.event = e;
      this.senden(
        { kanal: m.channelId },
        { type: 'message.event', data: { id: m.id, channelId: m.channelId, event: e } },
      );
      return { event: e };
    });
    r('GET', '/unread', () => ({ unread: this.ungelesen() }));
    r('POST', '/channels/:id/read', (p, b) => {
      const k = this.kanal(p.id);
      const id = String(obj(b).messageId ?? '0');
      if (compareIds(id, z().gelesen[k.id] ?? '0') > 0) z().gelesen[k.id] = id;
    });
    r('GET', '/search', (_p, _b, q) => {
      const wort = (q.get('q') ?? '').trim().toLowerCase();
      if (!wort) return { results: [] };
      const guildId = q.get('guildId');
      const channelId = q.get('channelId');
      const authorId = q.get('authorId');
      const nurPrivat = q.get('privateOnly') === 'true';
      const after = q.get('after');
      const until = q.get('until');
      const beforeId = q.get('beforeId');
      const treffer: SearchResultDto[] = [];
      const liste = [...z().nachrichten].sort((a, b) => compareIds(b.id, a.id));
      for (const m of liste) {
        if (treffer.length >= SEARCH_PAGE_SIZE) break;
        if (beforeId && compareIds(m.id, beforeId) >= 0) continue;
        if (!m.content.toLowerCase().includes(wort)) continue;
        const k = z().kanaele.find((x) => x.id === m.channelId);
        if (!k || !this.sichtbar(k)) continue;
        if (guildId && k.guildId !== guildId) continue;
        if (channelId && k.id !== channelId) continue;
        if (nurPrivat && k.guildId) continue;
        if (authorId && m.authorId !== authorId) continue;
        if (after && m.createdAt < after) continue;
        if (until && m.createdAt > until) continue;
        const s = k.guildId ? z().server.find((x) => x.id === k.guildId) : null;
        treffer.push({
          message: this.msgDto(m),
          channelName: k.kind === 'dm' ? (this.dmDto(k).peer.displayName ?? '') : k.name,
          channelKind: k.kind,
          guildId: k.guildId,
          guildName: s?.name ?? null,
        });
      }
      return { results: treffer };
    });

    // ---- Planen
    r('POST', '/channels/:id/scheduled', (p, b) => {
      const k = this.kanal(p.id);
      const x = pruefen(scheduleSchema, b);
      const g = {
        id: this.neueGuid('9'),
        channelId: k.id,
        kind: x.kind,
        content: x.content,
        sendAt: x.sendAt,
      };
      z().geplant.push(g);
      const ms = new Date(x.sendAt).getTime() - Date.now();
      if (ms < 3_600_000) {
        // Innerhalb der nächsten Stunde: die Demo führt es wirklich aus (solange der Tab offen ist).
        setTimeout(
          () => {
            if (!z().geplant.some((y) => y.id === g.id)) return;
            z().geplant = z().geplant.filter((y) => y.id !== g.id);
            if (g.kind === 'remind')
              this.senden(
                { alle: true },
                { type: 'reminder', data: { channelId: k.id, text: g.content } },
              );
            else this.veroeffentlichen(this.neueNachricht(k.id, z().ich, g.content));
          },
          Math.max(0, ms),
        );
      }
      return { scheduled: g };
    });
    r('GET', '/scheduled', () => ({
      scheduled: [...z().geplant].sort((a, b) => a.sendAt.localeCompare(b.sendAt)),
    }));
    r('DELETE', '/scheduled/:id', (p) => {
      z().geplant = z().geplant.filter((g) => g.id !== p.id);
    });

    // ---- Webhooks
    r('GET', '/channels/:id/webhooks', (p) => ({
      webhooks: z().webhooks.filter((w) => w.channelId === p.id),
    }));
    r('POST', '/channels/:id/webhooks', (p, b) => {
      const k = this.kanal(p.id);
      const w = {
        id: this.neueGuid('f'),
        channelId: k.id,
        name: String(obj(b).name ?? 'Bot').slice(0, 32),
        createdAt: jetzt(),
      };
      z().webhooks.push(w);
      return { webhook: w, token: 'demo-nur-zum-ansehen' };
    });
    r('DELETE', '/channels/:id/webhooks/:wid', (p) => {
      z().webhooks = z().webhooks.filter((w) => w.id !== p.wid);
    });

    // ---- Freunde, private Chats, Gruppen
    r('GET', '/friends', () => ({ friends: z().freunde.map((f) => this.freundDto(f)) }));
    r('POST', '/friends/requests', (_p, b) => {
      const name = String(obj(b).username ?? '')
        .trim()
        .toLowerCase()
        .replace(/^@/, '');
      const p = [...z().personen.values()].find((x) => x.username === name);
      if (!p || p.id === z().ich)
        throw nichtGefunden(
          `Niemand mit dem Namen „${name}“ – probier z. B. „sam“, „luca“ oder „zoe“.`,
        );
      let f = z().freunde.find((x) => x.userId === p.id);
      if (f?.status === 'incoming') f.status = 'friend';
      else if (!f) {
        f = { userId: p.id, status: 'outgoing', since: jetzt() };
        z().freunde.push(f);
        // In der Demo nehmen alle nach ein paar Sekunden an.
        setTimeout(() => {
          if (f && f.status === 'outgoing' && z().freunde.includes(f)) {
            f.status = 'friend';
            f.since = jetzt();
            this.senden(
              { alle: true },
              { type: 'friend.updated', data: { friend: this.freundDto(f) } },
            );
          }
        }, 4000);
      }
      return { friend: this.freundDto(f) };
    });
    r('POST', '/friends/:id/accept', (p) => {
      const f = z().freunde.find((x) => x.userId === p.id && x.status === 'incoming');
      if (!f) throw nichtGefunden('Keine Anfrage');
      f.status = 'friend';
      f.since = jetzt();
      return { friend: this.freundDto(f) };
    });
    r('DELETE', '/friends/:id', (p) => {
      z().freunde = z().freunde.filter((f) => f.userId !== p.id);
    });
    r('GET', '/dms', () => ({
      dms: z()
        .kanaele.filter((k) => (k.kind === 'dm' || k.kind === 'group') && this.sichtbar(k))
        .map((k) => this.dmDto(k)),
    }));
    r('POST', '/dms', (_p, b) => {
      const uid = String(obj(b).userId ?? '');
      this.person(uid);
      let k = z().kanaele.find(
        (x) => x.kind === 'dm' && x.dmMembers?.includes(uid) && x.dmMembers.includes(z().ich),
      );
      if (!k) {
        if (!z().freunde.some((f) => f.userId === uid && f.status === 'friend')) {
          throw new Fehler(403, 'NOT_FRIENDS', 'Private Chats gehen nur mit Freunden');
        }
        k = {
          id: this.neueGuid('c'),
          guildId: null,
          name: '',
          kind: 'dm',
          restricted: false,
          description: null,
          categoryId: null,
          position: 0,
          createdAt: jetzt(),
          dmMembers: [z().ich, uid],
          ownerId: null,
        };
        z().kanaele.push(k);
      }
      return { dm: this.dmDto(k) };
    });
    r('POST', '/groups', (_p, b) => {
      const x = obj(b);
      const ids = ((x.userIds as string[]) ?? []).filter(
        (u) => z().personen.has(u) && u !== z().ich,
      );
      if (ids.length === 0)
        throw new Fehler(400, 'VALIDATION_ERROR', 'Wähle mindestens eine Person');
      const k: Kanal = {
        id: this.neueGuid('c'),
        guildId: null,
        name: typeof x.name === 'string' ? x.name.trim() : '',
        kind: 'group',
        restricted: false,
        description: null,
        categoryId: null,
        position: 0,
        createdAt: jetzt(),
        dmMembers: [z().ich, ...ids],
        ownerId: z().ich,
      };
      z().kanaele.push(k);
      return { dm: this.dmDto(k) };
    });
    r('PATCH', '/groups/:id', (p, b) => {
      const k = this.kanal(p.id);
      k.name = String(obj(b).name ?? '').trim();
      const dm = this.dmDto(k);
      this.senden({ alle: true }, { type: 'dm.updated', data: { dm } });
      return { dm };
    });
    r('POST', '/groups/:id/members', (p, b) => {
      const k = this.kanal(p.id);
      const uid = String(obj(b).userId ?? '');
      this.person(uid);
      if (!k.dmMembers?.includes(uid)) k.dmMembers = [...(k.dmMembers ?? []), uid];
      const dm = this.dmDto(k);
      this.senden({ alle: true }, { type: 'dm.updated', data: { dm } });
      return { dm };
    });
    r('DELETE', '/groups/:id/members/:uid', (p) => {
      const k = this.kanal(p.id);
      const uid = p.uid === 'me' ? z().ich : p.uid;
      k.dmMembers = (k.dmMembers ?? []).filter((u) => u !== uid);
      if (uid === z().ich)
        this.senden({ alle: true }, { type: 'dm.removed', data: { channelId: k.id } });
      else this.senden({ alle: true }, { type: 'dm.updated', data: { dm: this.dmDto(k) } });
    });

    // ---- GIFs (kommen in der echten App von GIPHY – in der Demo aus) und Mitteilungen
    r('GET', '/gifs/status', () => ({ enabled: false }));
    r('GET', '/gifs/search', () => ({ gifs: [] }));
    r('GET', '/push/config', () => ({
      enabled: false,
      publicKey: null,
      mutedGuildIds: z()
        .server.filter((s) => s.muted)
        .map((s) => s.id),
    }));
    r('POST', '/push/test', () => {
      throw demoFehler();
    });
  }
}

import type { DmChannelDto, GuildDto, MemberDto, WsServerMessage } from '@disslxt/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { desktopNotify, titleFor, unreadTotal, type DesktopBridge } from '../desktop/desktop';
import { useAuthStore } from '../store/auth';
import { useChatStore } from '../store/chat';
import { usePushStore } from '../store/push';
import { CHANNEL, ME, OTHER, msg } from './fixtures';

const GUILD = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const TEXT = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

const activity = (mentions: string[] = []): WsServerMessage =>
  ({
    type: 'channel.activity',
    data: { channelId: TEXT, guildId: GUILD, messageId: 'm1', authorId: OTHER.id, mentions },
  }) as WsServerMessage;
const created = (overrides = {}): WsServerMessage =>
  ({ type: 'message.created', data: { message: msg(1, overrides) } }) as WsServerMessage;

describe('desktop app notifications', () => {
  let shown: Parameters<DesktopBridge['benachrichtigen']>[0][];

  beforeEach(() => {
    shown = [];
    window.disslxtDesktop = {
      desktop: true,
      version: '1.0.0',
      benachrichtigen: (n) => shown.push(n),
      beiOeffnen: () => () => undefined,
    };
    useChatStore.getState().reset();
    usePushStore.setState({
      config: { enabled: false, publicKey: null, mutedGuildIds: [] },
    } as never);
    useAuthStore.setState({ user: { ...ME, email: 'a@example.org' } } as never);
    useChatStore.setState({
      dms: [
        {
          channel: { id: CHANNEL, guildId: null, name: '', kind: 'dm' },
          peer: OTHER,
          members: [OTHER],
        } as unknown as DmChannelDto,
      ],
      guilds: [{ id: GUILD, name: 'Klasse' } as GuildDto],
      channelsByGuild: {
        [GUILD]: [{ id: TEXT, guildId: GUILD, name: 'allgemein', kind: 'text' }] as never,
      },
      membersByGuild: {
        [GUILD]: [{ userId: OTHER.id, username: 'bob', displayName: 'Bob B.' } as MemberDto],
      },
    });
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
  });

  afterEach(() => {
    delete window.disslxtDesktop;
    vi.restoreAllMocks();
  });

  it('a private message from someone else', () => {
    desktopNotify(created(), ME.id, null);
    expect(shown).toEqual([
      { titel: 'bob', text: 'Nachricht 1', pfad: `/me/${CHANNEL}`, kennung: `kanal:${CHANNEL}` },
    ]);
  });

  it('nothing for own messages or the conversation in front of you', () => {
    desktopNotify(created({ author: ME }), ME.id, null);
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    desktopNotify(created(), ME.id, CHANNEL);
    expect(shown).toEqual([]);
  });

  it('server channel, muted server, mention', () => {
    desktopNotify(activity(), ME.id, null);
    expect(shown[0]).toMatchObject({
      titel: '#allgemein · Klasse',
      text: 'Neue Nachricht von Bob B.',
      pfad: `/guilds/${GUILD}/channels/${TEXT}`,
    });
    usePushStore.setState({
      config: { enabled: false, publicKey: null, mutedGuildIds: [GUILD] },
    } as never);
    desktopNotify(activity(), ME.id, null);
    expect(shown).toHaveLength(1);
    desktopNotify(activity(['alice']), ME.id, null);
    expect(shown[1]).toMatchObject({ titel: 'Bob B. hat dich erwähnt', kennung: 'erwaehnung:m1' });
  });

  it('nothing in a browser', () => {
    delete window.disslxtDesktop;
    desktopNotify(created(), ME.id, null);
    expect(shown).toEqual([]);
  });

  it('unread count for the window title', () => {
    const unread = {
      a: { channelId: 'a', guildId: null, count: 2, mentions: 0, lastReadId: '0' },
      b: { channelId: 'b', guildId: GUILD, count: 5, mentions: 1, lastReadId: '0' },
    };
    expect(unreadTotal(unread, [])).toBe(7);
    expect(unreadTotal(unread, [GUILD])).toBe(3);
    expect(titleFor(0)).toBe('disslxt');
    expect(titleFor(3)).toBe('(3) disslxt');
    expect(titleFor(120)).toBe('(99+) disslxt');
  });
});

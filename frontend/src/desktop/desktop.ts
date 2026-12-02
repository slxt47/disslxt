import type { MessageDto, UnreadDto, WsServerMessage } from '@disslxt/shared';
import { useAuthStore } from '../store/auth';
import { useChatStore } from '../store/chat';
import { usePushStore } from '../store/push';

/**
 * Bridge of the disslxt desktop app (Electron, desktop/src/preload.js). Only present there; in a
 * browser every function here does nothing. Electron has no Web Push, so the desktop app shows
 * its own system notifications for what reaches the open WebSocket, with the rules of the push
 * service (backend/src/services/push.service.ts): not for own messages, not for the channel in
 * front of you, muted servers stay silent, @mentions and answers come through anyway.
 */
export interface DesktopBridge {
  desktop: true;
  version: string;
  benachrichtigen(n: { titel: string; text: string; pfad: string; kennung: string }): void;
  /** fn(path) on a click on a notification or a disslxt:// link; returns the unsubscribe. */
  beiOeffnen(fn: (pfad: string) => void): () => void;
}

declare global {
  interface Window {
    disslxtDesktop?: DesktopBridge;
  }
}

export function desktopApp(): DesktopBridge | null {
  if (typeof window === 'undefined') return null;
  const app = window.disslxtDesktop;
  return app && app.desktop === true ? app : null;
}

const TITLE_MAX = 120;
const TEXT_MAX = 500;
const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
const nameOf = (u: { username: string; displayName: string | null }) => u.displayName || u.username;

/** Short text for a message, like the push preview. */
export function messagePreview(message: MessageDto): string {
  if (message.kind === 'voice') return '🎤 Sprachnachricht';
  if (message.kind === 'gif') return '🎞️ GIF';
  if (message.kind === 'poll') return `📊 ${message.content}`;
  if (message.kind === 'event') return `📅 ${message.content}`;
  if (message.kind === 'file') {
    return `${message.file?.isImage ? '🖼️ Bild' : '📎'} ${message.file?.name ?? ''}`.trim();
  }
  return message.content;
}

/** You are reading this channel right now: the window has the focus and shows it. */
function inFront(channelId: string, activeChannelId: string | null): boolean {
  return (
    channelId === activeChannelId && document.visibilityState === 'visible' && document.hasFocus()
  );
}

function send(app: DesktopBridge, titel: string, text: string, pfad: string, kennung: string) {
  app.benachrichtigen({
    titel: cut(titel, TITLE_MAX),
    text: cut(text || ' ', TEXT_MAX),
    pfad,
    kennung,
  });
}

/** Called for every WebSocket event: shows a system notification in the desktop app. */
export function desktopNotify(
  ev: WsServerMessage,
  selfId: string,
  activeChannelId: string | null,
): void {
  const app = desktopApp();
  if (!app) return;
  const chat = useChatStore.getState();
  if (ev.type === 'message.created') {
    // Private conversations: the event reaches every member. Server channels: see channel.activity.
    const { message } = ev.data;
    if (message.author.id === selfId || inFront(message.channelId, activeChannelId)) return;
    const dm = chat.dms.find((d) => d.channel.id === message.channelId);
    if (!dm) return;
    const group = dm.channel.kind === 'group' ? dm.channel.name || 'Gruppe' : null;
    const text = messagePreview(message);
    send(
      app,
      group ?? nameOf(message.author),
      group ? `${nameOf(message.author)}: ${text}` : text,
      `/me/${message.channelId}`,
      `kanal:${message.channelId}`,
    );
  } else if (ev.type === 'channel.activity') {
    const { channelId, guildId, messageId, authorId, mentions } = ev.data;
    if (authorId === selfId || inFront(channelId, activeChannelId)) return;
    const me = useAuthStore.getState().user?.username.toLowerCase() ?? '';
    const mentioned = me !== '' && mentions.includes(me);
    const muted = usePushStore.getState().config?.mutedGuildIds.includes(guildId) ?? false;
    if (muted && !mentioned) return;
    const guild = chat.guilds.find((g) => g.id === guildId)?.name ?? 'Server';
    const channel = chat.channelsByGuild[guildId]?.find((c) => c.id === channelId)?.name;
    const member = chat.membersByGuild[guildId]?.find((m) => m.userId === authorId);
    const author = member ? nameOf(member) : null;
    const where = channel ? `#${channel} · ${guild}` : guild;
    const pfad = `/guilds/${guildId}/channels/${channelId}`;
    if (mentioned) {
      send(app, `${author ?? 'Jemand'} hat dich erwähnt`, where, pfad, `erwaehnung:${messageId}`);
    } else {
      send(
        app,
        where,
        author ? `Neue Nachricht von ${author}` : 'Neue Nachricht',
        pfad,
        `kanal:${channelId}`,
      );
    }
  }
}

/**
 * Number for the window title "(n) disslxt" – the desktop app reads it for the tray, the dock
 * badge and the Windows overlay. Private conversations count fully, servers too unless muted;
 * in a muted server only @mentions count.
 */
export function unreadTotal(unread: Record<string, UnreadDto>, mutedGuildIds: string[]): number {
  let n = 0;
  for (const u of Object.values(unread)) {
    n += u.guildId && mutedGuildIds.includes(u.guildId) ? u.mentions : u.count;
  }
  return n;
}

export const titleFor = (n: number): string =>
  n > 0 ? `(${n > 99 ? '99+' : n}) disslxt` : 'disslxt';

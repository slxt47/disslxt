import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { safePath } from '../navigation';
import { useChatStore } from '../store/chat';
import { usePushStore } from '../store/push';
import { desktopApp, titleFor, unreadTotal } from './desktop';

/**
 * Only in the desktop app: clicks on notifications and disslxt:// links navigate inside the page
 * (no reload), the window title carries the unread count, and the muted servers are loaded so
 * notifications can respect them.
 */
export function DesktopBridge() {
  const navigate = useNavigate();
  const unread = useChatStore((s) => s.unread);
  const muted = usePushStore((s) => s.config?.mutedGuildIds);

  useEffect(() => {
    const app = desktopApp();
    if (!app) return;
    if (!usePushStore.getState().config)
      void usePushStore
        .getState()
        .load()
        .catch(() => undefined);
    return app.beiOeffnen((pfad) => navigate(safePath(pfad)));
  }, [navigate]);

  useEffect(() => {
    if (!desktopApp()) return;
    document.title = titleFor(unreadTotal(unread, muted ?? []));
  }, [unread, muted]);

  useEffect(
    () => () => {
      if (desktopApp()) document.title = 'disslxt';
    },
    [],
  );

  return null;
}

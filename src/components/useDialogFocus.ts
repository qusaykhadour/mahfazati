import React from 'react';
import { BackHandler, Platform } from 'react-native';

/** Focus is scoped to the active dialog; closing returns it to the trigger. */
export function useDialogFocus(active: boolean, onClose: () => void, nativeBack = false, sessionKey: string | number | boolean = active) {
  const [rootNode, setRootNode] = React.useState<unknown>(null);
  const ref = React.useCallback((node: unknown) => setRootNode(node), []);
  const closeRef = React.useRef(onClose);
  React.useLayoutEffect(() => { closeRef.current = onClose; }, [onClose]);
  React.useEffect(() => {
    if (!sessionKey || Platform.OS !== 'web' || typeof document === 'undefined') return;
    const previous = document.activeElement as HTMLElement | null;
    return () => {
      if (previous?.isConnected) previous.focus();
    };
  }, [sessionKey]);
  React.useEffect(() => {
    if (!active) return;
    if (Platform.OS !== 'web') {
      if (!nativeBack) return;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        closeRef.current();
        return true;
      });
      return () => sub.remove();
    }
    if (typeof document === 'undefined') return;
    const root = rootNode as HTMLElement | null;
    if (!root?.querySelectorAll) return;
    const focusable = () => Array.from(root.querySelectorAll<HTMLElement>(
      'button, input, textarea, select, a[href], [tabindex]'
    )).filter((node) => node.tabIndex >= 0 && !node.hasAttribute('disabled') && node.getAttribute('aria-disabled') !== 'true' && node.getClientRects().length > 0);
    focusable()[0]?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        closeRef.current();
      } else if (event.key === 'Tab') {
        const nodes = focusable();
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (!first) { event.preventDefault(); return; }
        if (!root.contains(document.activeElement) || (event.shiftKey && document.activeElement === first) || (!event.shiftKey && document.activeElement === last)) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        }
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
    };
  }, [active, nativeBack, rootNode, sessionKey]);
  return ref;
}

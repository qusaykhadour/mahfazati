import { KeyboardViewport } from './KeyboardViewport';
import React from 'react';
import { AccessibilityInfo, Modal as NativeModal, View } from 'react-native';
import { getTopModalLayer, registerModalLayer, subscribeModalLayers } from '../lib/modal-layers';
import { currentConfirmRequest, resolveConfirmRequest, subscribeConfirmQueue } from '../lib/confirm-queue';
import { ThemedConfirmDialogHost } from './ThemedConfirmDialog';
import { PrivacyOverlay, usePrivacyCoverVisible } from './PrivacyOverlay';
import { useDialogFocus } from './useDialogFocus';
import { ObscuredContent, ProtectedContentContext } from './ProtectedContent';

/** A native window must carry its own curtain: root zIndex cannot cover it. */
type ModalProps = Omit<React.ComponentProps<typeof NativeModal>, 'onRequestClose'> & {
  onRequestClose?: () => void;
};

export function Modal({ children, visible = true, onRequestClose, animationType, ...props }: ModalProps) {
  const id = React.useId();
  const protectedContentHidden = React.useContext(ProtectedContentContext);
  const shown = visible && !protectedContentHidden;
  const top = React.useSyncExternalStore(subscribeModalLayers, getTopModalLayer, getTopModalLayer);
  const confirm = React.useSyncExternalStore(subscribeConfirmQueue, currentConfirmRequest, currentConfirmRequest);
  const covered = usePrivacyCoverVisible();
  const [reduceMotion, setReduceMotion] = React.useState(true);
  React.useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => { if (alive) setReduceMotion(value); }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => { alive = false; subscription.remove(); };
  }, []);
  React.useLayoutEffect(() => shown ? registerModalLayer(id) : undefined, [shown, id]);
  const dismiss = () => {
    if (top !== id || covered) return;
    const request = currentConfirmRequest();
    if (request) {
      if (request.dismissId != null) resolveConfirmRequest(request.dismissId);
      return;
    }
    onRequestClose?.();
  };
  const focusRef = useDialogFocus(shown && top === id && !confirm && !covered, dismiss, false, shown);
  return (
    <NativeModal {...props} visible={shown} animationType={reduceMotion ? 'none' : animationType} onRequestClose={dismiss}>
      <View ref={focusRef} style={{ flex: 1, direction: 'ltr' }}>
        <KeyboardViewport>
          <ObscuredContent covered={covered || !!confirm}>
            {children}
          </ObscuredContent>
          <ThemedConfirmDialogHost layerId={id} />
        </KeyboardViewport>
        <PrivacyOverlay visible={covered} />
      </View>
    </NativeModal>
  );
}

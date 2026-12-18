// Copyright © 2026 Qusay Khadour. All Rights Reserved.
export type UserGateProbe =
  | { status: 'pending' }
  | { status: 'unavailable' }
  | { status: 'resolved'; required: boolean };

/** A pending or failed gate decision must keep the startup cover in place. */
export function shouldKeepUserGateBootCover(probe: UserGateProbe): boolean {
  return probe.status !== 'resolved';
}

/** Time-bounded read that distinguishes an unknown gate state from `false`. */
export function probeUserGate(
  read: () => Promise<boolean>,
  timeoutMs: number
): Promise<UserGateProbe> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: UserGateProbe) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    const timer = setTimeout(() => finish({ status: 'unavailable' }), timeoutMs);
    Promise.resolve()
      .then(read)
      .then((required) => finish({ status: 'resolved', required }))
      .catch(() => finish({ status: 'unavailable' }));
  });
}

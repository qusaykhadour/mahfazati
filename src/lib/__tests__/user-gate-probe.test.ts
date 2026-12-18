// Copyright © 2026 Qusay Khadour. All Rights Reserved.
import { probeUserGate, shouldKeepUserGateBootCover } from '../user-gate-probe';

describe('user gate probe', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('keeps sensitive content covered while the gate decision is pending', () => {
    expect(shouldKeepUserGateBootCover({ status: 'pending' })).toBe(true);
  });

  it('covers content when the gate check fails', async () => {
    const result = await probeUserGate(
      async () => { throw new Error('storage unavailable'); },
      100
    );

    expect(result).toEqual({ status: 'unavailable' });
    expect(shouldKeepUserGateBootCover(result)).toBe(true);
  });

  it('covers content when the gate check times out', async () => {
    jest.useFakeTimers();
    const pending = probeUserGate(() => new Promise<boolean>(() => undefined), 100);
    await jest.advanceTimersByTimeAsync(100);

    const result = await pending;
    expect(result).toEqual({ status: 'unavailable' });
    expect(shouldKeepUserGateBootCover(result)).toBe(true);
  });

  it('uses the resolved decision only after a successful read', async () => {
    const required = await probeUserGate(async () => true, 100);
    const notRequired = await probeUserGate(async () => false, 100);

    expect(required).toEqual({ status: 'resolved', required: true });
    expect(shouldKeepUserGateBootCover(required)).toBe(false);
    expect(notRequired).toEqual({ status: 'resolved', required: false });
    expect(shouldKeepUserGateBootCover(notRequired)).toBe(false);
  });
});

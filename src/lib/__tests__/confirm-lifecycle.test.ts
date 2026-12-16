import {
  __resetConfirmQueueForTests,
  cancelPendingConfirmRequests,
  currentConfirmRequest,
  pendingConfirmCount,
  requestConfirm,
  resolveConfirmRequest,
  subscribeConfirmQueue,
} from '../confirm-queue';

describe('confirmation lifecycle across a lock', () => {
  beforeEach(() => __resetConfirmQueueForTests());
  afterEach(() => __resetConfirmQueueForTests());

  it('cancels every pending decision without removing the host', async () => {
    const listener = jest.fn();
    const unsubscribe = subscribeConfirmQueue(listener);
    const first = requestConfirm({ message: 'first' });
    const second = requestConfirm({ message: 'second' });
    cancelPendingConfirmRequests();
    await expect(first).resolves.toBe(false);
    await expect(second).resolves.toBe(false);
    expect(pendingConfirmCount()).toBe(0);
    expect(currentConfirmRequest()).toBeNull();
    const next = requestConfirm({ message: 'lock screen action' });
    expect(currentConfirmRequest()?.message).toBe('lock screen action');
    resolveConfirmRequest('confirm');
    await expect(next).resolves.toBe(true);
    expect(listener).toHaveBeenCalledTimes(5);
    unsubscribe();
  });

  it('allows repeated cancellation without notifying an empty queue', () => {
    const listener = jest.fn();
    const unsubscribe = subscribeConfirmQueue(listener);
    cancelPendingConfirmRequests();
    cancelPendingConfirmRequests();
    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });
});

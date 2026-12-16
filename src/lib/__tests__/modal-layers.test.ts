import { getTopModalLayer, registerModalLayer, subscribeModalLayers } from '../modal-layers';

describe('modal ownership', () => {
  it('uses the root when no native window is open', () => {
    expect(getTopModalLayer()).toBe('root');
  });

  it('gives only the top window ownership and restores its parent on close', () => {
    const closeForm = registerModalLayer('form');
    const closeCalendar = registerModalLayer('calendar');
    expect(getTopModalLayer()).toBe('calendar');
    closeCalendar();
    expect(getTopModalLayer()).toBe('form');
    closeForm();
    expect(getTopModalLayer()).toBe('root');
  });

  it('handles out-of-order cleanup and repeated cleanup without losing the top window', () => {
    const closeFirst = registerModalLayer('first');
    const closeSecond = registerModalLayer('second');
    closeFirst();
    closeFirst();
    expect(getTopModalLayer()).toBe('second');
    closeSecond();
    expect(getTopModalLayer()).toBe('root');
  });

  it('notifies subscribers on open and close, and supports unsubscribe', () => {
    const notify = jest.fn();
    const unsubscribe = subscribeModalLayers(notify);
    const close = registerModalLayer('proof');
    expect(notify).toHaveBeenCalledTimes(1);
    close();
    expect(notify).toHaveBeenCalledTimes(2);
    unsubscribe();
    const closeNext = registerModalLayer('next');
    closeNext();
    expect(notify).toHaveBeenCalledTimes(2);
  });
});

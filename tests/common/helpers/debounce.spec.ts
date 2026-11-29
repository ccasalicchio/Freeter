/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { debounce, flushPendingDebounced } from '@common/helpers/debounce';

jest.useFakeTimers();

describe('debounce', () => {
  describe('debounced function', () => {
    it('should not call the function after 1 sec, when delay is 2 secs', async () => {
      const fn = jest.fn();
      const debouncedFn = debounce(fn, 2000);

      debouncedFn()
      jest.advanceTimersByTime(1000);

      expect(fn).not.toBeCalled();
    })

    it('should call the function after 2 secs, when delay is 2 secs', () => {
      const fn = jest.fn();
      const debouncedFn = debounce(fn, 2000);

      debouncedFn()
      jest.advanceTimersByTime(2000);

      expect(fn).toBeCalled();
    })

    it('should call the function one time after a series of calls, with args from a last call', () => {
      const fn = jest.fn();
      const args1 = ['a', 1];
      const args2 = ['b', 2];
      const args3 = ['c', 3];
      const debouncedFn = debounce(fn, 2000);

      debouncedFn(...args1)
      jest.advanceTimersByTime(1000);

      expect(fn).not.toBeCalled();

      debouncedFn(...args2)
      jest.advanceTimersByTime(1000);

      expect(fn).not.toBeCalled();

      debouncedFn(...args3)
      jest.advanceTimersByTime(2000);

      expect(fn).toBeCalledTimes(1);
      expect(fn).toBeCalledWith(...args3);
    })
  })

  describe('cancel', () => {
    it('should cancel a call of the debounced function', () => {
      const fn = jest.fn();
      const debouncedFn = debounce(fn, 2000);

      debouncedFn()
      debouncedFn.cancel();
      jest.advanceTimersByTime(2000);

      expect(fn).not.toBeCalled();
    })
  })
})

describe('debounce flush (B: window close)', () => {
  it('flush() should run the pending call at once with the latest args, and only once', async () => {
    const fn = jest.fn();
    const d = debounce(fn, 3000);
    d('a'); d('b');
    await d.flush();
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('b');
    jest.advanceTimersByTime(5000);
    expect(fn).toHaveBeenCalledTimes(1);
  })

  it('flushPendingDebounced() should run and await every pending call', async () => {
    const order: string[] = [];
    const save = debounce(async (k: string) => { await Promise.resolve(); order.push(k); }, 3000);
    const save2 = debounce(async (k: string) => { order.push(k); }, 3000);
    save('note'); save2('todo');
    await flushPendingDebounced();
    expect(order.sort()).toEqual(['note', 'todo']);
  })

  it('should not flush cancelled or already-run calls', async () => {
    const fn = jest.fn();
    const a = debounce(fn, 1000);
    const b = debounce(fn, 1000);
    a('cancelled'); a.cancel();
    b('ran'); jest.advanceTimersByTime(1000);
    expect(fn).toHaveBeenCalledTimes(1);
    await flushPendingDebounced();
    expect(fn).toHaveBeenCalledTimes(1);
  })
})

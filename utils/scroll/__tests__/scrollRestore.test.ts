import {
  captureScrollForReturn,
  consumeScrollForReturn,
  consumeAllPendingScrollEntries,
} from '../scrollRestore';

describe('scrollRestore', () => {
  beforeEach(() => sessionStorage.clear());

  it('round-trips path and y under a key', () => {
    Object.defineProperty(window, 'scrollY', { value: 420, configurable: true });
    // jsdom's `window.location` isn't directly assignable; navigate via history.
    window.history.pushState({}, '', '/x');
    captureScrollForReturn('admin-manage');
    const got = consumeScrollForReturn('admin-manage');
    expect(got).toEqual({ path: '/x', y: 420 });
    expect(consumeScrollForReturn('admin-manage')).toBeNull();
  });

  it('lists all pending entries and ignores foreign keys', () => {
    sessionStorage.setItem('dlogos:scroll_restore:a', JSON.stringify({ path: '/p', y: 1 }));
    sessionStorage.setItem('dlogos:scroll_restore:b', JSON.stringify({ path: '/q', y: 2 }));
    sessionStorage.setItem('unrelated', 'x');
    const all = consumeAllPendingScrollEntries();
    expect(all).toHaveLength(2);
    expect(all.map((e) => e.key).sort()).toEqual(['a', 'b']);
  });
});

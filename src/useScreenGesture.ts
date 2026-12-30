import { useRef, type MouseEvent, type TouchEvent } from 'react';
import { refreshSignal } from './refreshSignal';

export function setCarouselPivot(slide: HTMLElement) {
  const photo = slide.querySelector<HTMLElement>('.listing-image');
  if (!photo) return;
  let center = photo.offsetHeight / 2;
  // Layout offsets stay stable while the slide is already turning.
  for (let element: HTMLElement | null = photo; element && element !== slide; element = element.offsetParent as HTMLElement | null) {
    center += element.offsetTop;
  }
  slide.style.setProperty('--listing-pivot', `${center}px`);
}

export function useScreenGesture({ refresh, swipe }: {
  refresh?: (signal: AbortSignal) => Promise<boolean>;
  swipe?: (direction: -1 | 1) => void;
}) {
  const start = useRef<{ x: number; y: number; atTop: boolean } | null>(null);
  const ignoreClickUntil = useRef(0);
  const surface = useRef<HTMLElement | null>(null);
  const canSwipe = useRef(false);
  const swipeLever = useRef<number | null>(null);
  const indicator = useRef<HTMLDivElement>(null);
  const canRefresh = useRef(false);
  const activeRefresh = useRef<AbortController | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  function show(phase?: 'pull' | 'ready' | 'busy' | 'done' | 'failed', distance = 0) {
    const element = indicator.current;
    if (!element) return;
    element.hidden = !phase;
    element.style.setProperty('--refresh-offset', distance + 'px');
    element.style.setProperty('--refresh-turn', distance * 3 + 'deg');
    if (element.dataset.phase === (phase ?? '')) return;
    element.dataset.phase = phase ?? '';
    const status = element.querySelector('[role="status"]');
    if (status) status.textContent = phase && ['busy', 'done', 'failed'].includes(phase)
      ? element.querySelector('[data-phase="' + phase + '"]')?.textContent ?? '' : '';
  }

  async function runRefresh(load: NonNullable<typeof refresh>) {
    const controller = new AbortController();
    activeRefresh.current = controller;
    show('busy', 14);
    const timeout = new AbortController();
    const deadline = setTimeout(() => timeout.abort(), 15_000);
    const signal = refreshSignal(controller.signal, timeout.signal);
    let success = false;
    try {
      success = await load(signal);
    } catch { /* The failure state offers feedback without replacing the screen. */ }
    finally { clearTimeout(deadline); }
    if (controller.signal.aborted) return;
    activeRefresh.current = null;
    show(success ? 'done' : 'failed', 14);
    hideTimer.current = setTimeout(() => show(), success ? 850 : 1800);
  }

  function resetDrag() {
    swipeLever.current = null;
    surface.current?.removeAttribute('data-dragging');
    surface.current?.style.removeProperty('--listing-tilt');
  }
  const cleanup = useRef<(() => void) | undefined>(undefined);
  const attach = useRef((element: HTMLElement | null) => {
    cleanup.current?.();
    surface.current = element;
    if (!element) {
      activeRefresh.current?.abort();
      activeRefresh.current = null;
      clearTimeout(hideTimer.current);
      start.current = null;
      show();
      return;
    }
    function handleMove(event: globalThis.TouchEvent) {
      const origin = start.current;
      const touch = event.touches[0];
      if (!origin || event.touches.length !== 1) {
        if (origin) {
          start.current = null;
          resetDrag();
          if (!activeRefresh.current) show();
        }
        return;
      }
      const x = touch.clientX - origin.x;
      const y = touch.clientY - origin.y;
      if (canSwipe.current && (swipeLever.current !== null || (Math.abs(x) >= 8 && Math.abs(x) > Math.abs(y) * 1.3))) {
        if (!activeRefresh.current) show();
        if (swipeLever.current === null) {
          const slide = element!.querySelector<HTMLElement>('.listing-slide');
          if (!slide || slide.matches('[data-exiting], [data-direction]')) {
            canSwipe.current = false;
            return;
          }
          setCarouselPivot(slide);
          swipeLever.current = Math.max(160, slide.clientWidth / 2);
          element!.setAttribute('data-dragging', '');
        }
        const angle = Math.max(-22, Math.min(22, Math.atan2(x, swipeLever.current) * 180 / Math.PI));
        element!.style.setProperty('--listing-tilt', `${angle}deg`);
        if (event.cancelable) event.preventDefault();
        return;
      }
      if (canRefresh.current && origin.atTop && window.scrollY <= 1 && y >= 8 && y > Math.abs(x) * 1.5) {
        if (event.cancelable) event.preventDefault();
        if (!activeRefresh.current) show(y >= 80 ? 'ready' : 'pull', Math.min(42, y / 3));
      } else if (!activeRefresh.current) show();
    }
    element.addEventListener('touchmove', handleMove, { passive: false });
    cleanup.current = () => element.removeEventListener('touchmove', handleMove);
  }).current;

  return { indicator, gesture: {
    ref: refresh || swipe ? attach : undefined,
    onTouchStart(event: TouchEvent<HTMLElement>) {
      const touch = event.touches[0];
      ignoreClickUntil.current = 0;
      canSwipe.current = !!swipe && !matchMedia('(prefers-reduced-motion: reduce)').matches;
      canRefresh.current = !!refresh;
      if (!activeRefresh.current) { clearTimeout(hideTimer.current); show(); }
      resetDrag();
      start.current = event.touches.length === 1 &&
        !(event.target instanceof Element && event.target.closest('dialog, input, select, textarea, [contenteditable="true"]'))
        ? { x: touch.clientX, y: touch.clientY, atTop: window.scrollY <= 1 } : null;
    },
    onTouchCancel() { start.current = null; resetDrag(); if (!activeRefresh.current) show(); },
    onTouchEnd(event: TouchEvent<HTMLElement>) {
      const origin = start.current;
      start.current = null;
      const touch = event.changedTouches[0];
      if (!origin || !touch || event.touches.length || event.changedTouches.length !== 1) {
        resetDrag();
        if (!activeRefresh.current) show();
        return;
      }
      const x = touch.clientX - origin.x;
      const y = touch.clientY - origin.y;
      if (refresh && swipeLever.current === null && origin.atTop && window.scrollY <= 1 && y >= 80 && y > Math.abs(x) * 1.5) {
        ignoreClickUntil.current = Date.now() + 350;
        if (!activeRefresh.current) void runRefresh(refresh);
      } else if (swipe && Math.abs(x) >= 55 && Math.abs(x) > Math.abs(y) * 1.5) {
        ignoreClickUntil.current = Date.now() + 350;
        swipe(x < 0 ? 1 : -1);
      }
      if (!activeRefresh.current) show();
      resetDrag();
    },
    onClickCapture(event: MouseEvent<HTMLElement>) {
      if (event.detail > 0 && Date.now() < ignoreClickUntil.current) {
        event.preventDefault();
        event.stopPropagation();
      }
    },
  } };
}

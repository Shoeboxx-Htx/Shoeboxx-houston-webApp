"use client";

import { useEffect } from "react";

/**
 * iOS Safari ignores `user-scalable=no`, so a stray pinch could still leave
 * the page half zoomed. Cancel Safari's pinch gestures and double-tap zoom so
 * every page stays fixed to the screen width. Product photos zoom inside
 * their own full-screen viewer instead.
 */
export function ViewportLock() {
  useEffect(() => {
    const blockGesture = (e: Event) => e.preventDefault();
    // Two-finger touchmove = pinch on browsers without gesture events.
    const blockPinch = (e: TouchEvent) => {
      if (e.touches.length > 1) e.preventDefault();
    };

    const opts: AddEventListenerOptions = { passive: false };
    document.addEventListener("gesturestart", blockGesture, opts);
    document.addEventListener("gesturechange", blockGesture, opts);
    document.addEventListener("touchmove", blockPinch, opts);
    return () => {
      document.removeEventListener("gesturestart", blockGesture, opts);
      document.removeEventListener("gesturechange", blockGesture, opts);
      document.removeEventListener("touchmove", blockPinch, opts);
    };
  }, []);

  return null;
}

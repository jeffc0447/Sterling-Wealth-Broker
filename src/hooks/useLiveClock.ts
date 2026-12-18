import { useState, useEffect } from 'react';

let serverClockOffsetMs = 0;

/**
 * Calibrates the client clock offset against the cPanel PHP server timestamp
 * so date and time remain accurate even if a device clock is skewed.
 */
export function syncServerClockOffset(serverIsoTimestamp?: string | null): void {
  if (!serverIsoTimestamp) return;
  const parsedServerMs = Date.parse(serverIsoTimestamp);
  if (Number.isNaN(parsedServerMs)) return;
  const diff = parsedServerMs - Date.now();
  // Apply offset when drift exceeds 2 seconds to avoid jitter from network latency
  serverClockOffsetMs = Math.abs(diff) > 2000 ? diff : 0;
}

/**
 * Returns the current live Date adjusted for server synchronization.
 */
export function getSyncedNow(): Date {
  return new Date(Date.now() + serverClockOffsetMs);
}

/**
 * Formats a Date into YYYY-MM-DD in local (server-calibrated) calendar time.
 */
export function getLiveIsoDate(date: Date = getSyncedNow()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Formats a Date into "YYYY-MM-DD HH:MM" for ledger, log, and application timestamps.
 */
export function formatTimestampYMDHM(date: Date = getSyncedNow()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

/**
 * Formats a Date into "Oct 28, 2026 · 14:32" style using current live date and time.
 */
export function formatReadableDateTime(date: Date = getSyncedNow(), includeSeconds = false): string {
  const datePart = date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const timePart = date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    ...(includeSeconds ? { second: '2-digit' } : {}),
  });
  return `${datePart} · ${timePart}`;
}

/**
 * React hook returning a live Date that updates automatically at the chosen interval
 * and refreshes immediately when the browser tab or mobile device wakes from sleep.
 */
export function useLiveClock(intervalMs: number = 1000): Date {
  const [now, setNow] = useState<Date>(() => getSyncedNow());

  useEffect(() => {
    const tick = () => {
      setNow(getSyncedNow());
    };

    tick();
    const timer = window.setInterval(tick, intervalMs);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        tick();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [intervalMs]);

  return now;
}

import { EventDoc } from '../types/aposa';

const SAVED_ORIGIN_KEY = 'apocasa_public_origin_v1';

export function isLocalOrigin(origin: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin.trim());
}

export function getPreferredQrOrigin(): string {
  const current = typeof window !== 'undefined' ? window.location.origin : '';
  if (current && !isLocalOrigin(current)) {
    try {
      localStorage.setItem(SAVED_ORIGIN_KEY, current);
    } catch {
      // Ignore storage errors
    }
    return current;
  }
  try {
    const saved = localStorage.getItem(SAVED_ORIGIN_KEY) || '';
    if (saved && !isLocalOrigin(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return current;
}

export function savePreferredQrOrigin(origin: string): void {
  const cleaned = origin.trim().replace(/\/+$/, '');
  if (!cleaned || isLocalOrigin(cleaned)) return;
  try {
    localStorage.setItem(SAVED_ORIGIN_KEY, cleaned);
  } catch {
    // Ignore storage errors
  }
}

export function buildCheckInPath(event: Pick<EventDoc, 'id' | 'qrToken' | 'title' | 'venue' | 'eventDate'>): string {
  const params = new URLSearchParams();
  params.set('t', event.qrToken);
  params.set('title', event.title);
  params.set('venue', event.venue);
  params.set('date', event.eventDate);
  return `/check-in/${encodeURIComponent(event.id)}?${params.toString()}`;
}

export function parseScannedQrTarget(
  rawText: string,
  knownEvents: EventDoc[] = []
): string | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  // 1. Direct match against a known event token or event ID
  const byToken = knownEvents.find(
    (e) => e.qrToken.toLowerCase() === trimmed.toLowerCase() || e.id.toLowerCase() === trimmed.toLowerCase()
  );
  if (byToken) {
    return buildCheckInPath(byToken);
  }

  // 2. JSON payload { eventId, t | token }
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as { eventId?: string; t?: string; token?: string };
      const token = parsed.t || parsed.token || '';
      if (parsed.eventId && token) {
        return `/check-in/${encodeURIComponent(parsed.eventId)}?t=${encodeURIComponent(token)}`;
      }
    } catch {
      // Ignore malformed JSON
    }
  }

  // 3. Full URL or path pointing to /check-in/<eventId>?t=...
  const checkInMatch = trimmed.match(/\/check-in\/([^/?#]+)(\?[^\s#]*)?/i);
  if (checkInMatch) {
    const eventId = decodeURIComponent(checkInMatch[1]);
    const search = checkInMatch[2] || '';
    const params = new URLSearchParams(search);
    if (!params.get('t')) {
      const found = knownEvents.find((e) => e.id === eventId);
      if (found) {
        return buildCheckInPath(found);
      }
    }
    return `/check-in/${encodeURIComponent(eventId)}${search}`;
  }

  // 4. Query string containing t=<token>
  if (trimmed.includes('t=')) {
    try {
      const url = new URL(trimmed.startsWith('http') ? trimmed : `https://local.app/${trimmed.replace(/^\/+/, '')}`);
      const tok = url.searchParams.get('t') || '';
      if (tok) {
        const matched = knownEvents.find((e) => e.qrToken === tok);
        if (matched) return buildCheckInPath(matched);
      }
    } catch {
      // Ignore invalid URL
    }
  }

  return null;
}


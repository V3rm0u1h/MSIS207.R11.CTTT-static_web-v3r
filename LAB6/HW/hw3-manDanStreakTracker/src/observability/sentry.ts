import * as Sentry from '@sentry/react';
import type { RootOptions } from 'react-dom/client';
import { buildSeason } from '../domain/season';
import { readSentryConfig, type SentryConfig } from '../lib/env';

const HOUR = 60 * 60 * 1000;

/** Kickoffs of the focus team's fixtures (from the bundled season schedule). */
export function focusKickoffs(): number[] {
  const season = buildSeason();
  return season.matches.filter((m) => m.homeId === season.focusTeamId || m.awayId === season.focusTeamId).map((m) => Date.parse(m.kickoff));
}

/** Matchday traffic spike window: one hour before kickoff to two and a half hours after. */
export function isMatchdayWindow(now: number, kickoffs: readonly number[]): boolean {
  return kickoffs.some((k) => now >= k - HOUR && now <= k + 2.5 * HOUR);
}

/** A presigned storage URL: its query string is a bearer credential until it expires. */
export const isPresignedUrl = (url: string): boolean => /[?&]X-Amz-(Signature|Credential)=/i.test(url);
export const redactUrl = (url: string): string => url.replace(/\?.*$/, '?[redacted]');

type SamplingContext = Parameters<NonNullable<Parameters<typeof Sentry.init>[0]>['tracesSampler'] & {}>[0];

/**
 * Pageload/navigation spans (which carry LCP, CLS and INP) are sampled at the
 * normal rate, and at the lower matchday rate inside a spike window, so a
 * matchday surge cannot burn the span quota. A distributed trace keeps its
 * parent's decision.
 */
export function createTracesSampler(config: SentryConfig, kickoffs: readonly number[], now: () => number = Date.now) {
  return (ctx: SamplingContext): number => ctx.inheritOrSampleWith(isMatchdayWindow(now(), kickoffs) ? config.matchdayTracesSampleRate : config.tracesSampleRate);
}

export function initSentry(config: SentryConfig | null = readSentryConfig(), kickoffs: readonly number[] = focusKickoffs()): boolean {
  if (!config) return false;
  Sentry.init({
    dsn: config.dsn,
    environment: config.environment,
    ...(config.release ? { release: config.release } : {}),
    // browserTracingIntegration auto-registers webVitalsIntegration: LCP, CLS and INP.
    // No span for the presigned PUT: its URL carries the X-Amz-Signature.
    integrations: [Sentry.browserTracingIntegration({ shouldCreateSpanForRequest: (url) => !isPresignedUrl(url) })],
    tracesSampler: createTracesSampler(config, kickoffs),
    // Trace headers only to our own API, never to Pusher, R2 or Firebase.
    tracePropagationTargets: [/^\/api\//],
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
    beforeBreadcrumb: (breadcrumb) => {
      const url: unknown = breadcrumb.data?.['url'];
      if (typeof url === 'string' && isPresignedUrl(url)) return { ...breadcrumb, data: { ...breadcrumb.data, url: redactUrl(url) } };
      return breadcrumb;
    },
  });
  return true;
}

type RootErrorInfo = Parameters<NonNullable<RootOptions['onUncaughtError']>>[1];

/** React 19 root error hooks: uncaught, caught (error boundary) and recoverable errors reach Sentry. */
export const rootErrorHandlers = {
  onUncaughtError: Sentry.reactErrorHandler<RootErrorInfo>((error: unknown, info) => {
    console.error('Uncaught render error', error, info.componentStack);
  }),
  onCaughtError: Sentry.reactErrorHandler<RootErrorInfo>(),
  onRecoverableError: Sentry.reactErrorHandler<RootErrorInfo>(),
};

import AxeBuilder from '@axe-core/playwright';
import { chromium, type Browser } from '@playwright/test';
import { ToolFailure } from './workspace';

export const WCAG_22_AA_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

export interface WcagViolation {
  id: string;
  impact: string;
  help: string;
  targets: string[];
}
export interface WcagReport {
  url: string;
  violations: WcagViolation[];
  passed: boolean;
}

/** Only paths on the configured loopback app; an absolute URL to another origin is refused. */
export function routeUrl(baseUrl: string, route: string): string {
  const base = new URL(baseUrl);
  const url = new URL(route, base);
  if (url.origin !== base.origin) throw new ToolFailure('OFF_ORIGIN', `Only routes on ${base.origin} can be audited`);
  return url.href;
}

export async function auditWcag(route: string, options: { baseUrl: string; channel?: string; browser?: Browser }): Promise<WcagReport> {
  const url = routeUrl(options.baseUrl, route);
  const browser = options.browser ?? (await chromium.launch(options.channel ? { channel: options.channel } : {}));
  try {
    // AxeBuilder needs a page from an explicit context.
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    try {
      const page = await context.newPage();
      const response = await page.goto(url, { waitUntil: 'networkidle' }).catch((err: unknown) => {
        throw new ToolFailure('UNREACHABLE', `${url} could not be opened: ${err instanceof Error ? (err.message.split('\n')[0] ?? '') : String(err)}`);
      });
      if (response && response.status() >= 400) throw new ToolFailure('HTTP_ERROR', `${url} answered ${response.status()}`);
      const results = await new AxeBuilder({ page }).withTags(WCAG_22_AA_TAGS).analyze();
      const violations = results.violations.map((v) => ({ id: v.id, impact: v.impact ?? 'unknown', help: v.help, targets: v.nodes.map((n) => n.target.join(' ')) }));
      return { url, violations, passed: violations.length === 0 };
    } finally {
      await context.close();
    }
  } finally {
    if (!options.browser) await browser.close();
  }
}

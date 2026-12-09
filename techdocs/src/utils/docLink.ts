/**
 * Shareable links to a tech doc.
 *
 * Port doesn't give plugins the page URL or pass the page's query string to the
 * plugin iframe, so a link can't reopen a dashboard with a doc pre-selected.
 * Instead we link to the doc's own entity page in Port, which renders its
 * markdown and respects the viewer's permissions.
 */

const PORT_HOST = /(^|\.)(port\.io|getport\.io)$/i;

/**
 * Origin of the Port web app the widget runs in, e.g. `https://app.us.port.io`.
 * Prefers the embedding page's origin (`document.referrer`, which browsers send
 * as an origin for cross-origin iframes); otherwise derives it from the API base
 * URL by swapping a leading `api.` for `app.`. Returns `null` when neither works.
 */
export function portAppOrigin(
  apiBaseUrl: string | null | undefined,
  referrer?: string | null
): string | null {
  const fromReferrer = parseHttpUrl(referrer);
  if (fromReferrer && PORT_HOST.test(fromReferrer.hostname)) {
    return fromReferrer.origin;
  }

  const api = parseHttpUrl(apiBaseUrl);
  if (!api || !/^api\./i.test(api.hostname)) return null;
  api.hostname = api.hostname.replace(/^api\./i, "app.");
  return api.origin;
}

/** Port entity page for a tech doc: `<app>/<blueprint>Entity?identifier=<id>`. */
export function techDocEntityUrl(
  appOrigin: string,
  techDocBlueprint: string,
  docIdentifier: string
): string {
  const url = new URL(
    `/${encodeURIComponent(techDocBlueprint)}Entity`,
    appOrigin
  );
  url.searchParams.set("identifier", docIdentifier);
  return url.toString();
}

function parseHttpUrl(value: string | null | undefined): URL | null {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value.trim());
    return /^https?:$/.test(url.protocol) ? url : null;
  } catch {
    return null;
  }
}

// The drinking-window and region suggestions use the partner wine-region feed (VinRegistry).
// CI checks the feed answers before a release, so a broken feed is caught here, not by users.
const FEED = 'https://feeds.vinregistry.net/regions/v2.json';

try {
  const res = await fetch(FEED, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.json();
  if (!Array.isArray(body.regions) || body.regions.length === 0) throw new Error('no regions in the feed');
  console.log(`Region feed OK: ${body.regions.length} regions`);
} catch (err) {
  console.error(`Region feed unreachable (${FEED}): ${err.cause?.code ?? err.message}`);
  process.exit(1);
}

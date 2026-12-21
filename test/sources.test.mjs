import assert from 'node:assert/strict';
import { test } from 'node:test';
import { liveSource } from '../scripts/lib/sources.mjs';

test('Learn discovery, downloads, and provenance use main; TSGs still use main', async (t) => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    requests.push(new URL(url));
    if (url.includes('/contents/')) {
      return new Response(JSON.stringify([
        { type: 'file', name: 'known-issues-extra.md' },
        { type: 'file', name: 'other.md' },
      ]));
    }
    return new Response('markdown');
  });
  const source = liveSource();
  assert.deepEqual(source.learnProvenance, { repository: 'MicrosoftDocs/azure-stack-docs', branch: 'main' });
  assert.deepEqual(await source.learnFiles(), [
    'known-issues.md', 'known-issues-extra.md', 'previous-releases/known-issues-extra.md',
  ]);
  for (const file of [...await source.learnFiles(), 'release-information-23h2.md']) await source.learnFile(file);
  await source.tsgFile('TSG/example.md');
  const learnRequests = requests.filter((url) => url.pathname.includes('/MicrosoftDocs/azure-stack-docs/'));
  assert.ok(learnRequests.length > 0);
  for (const url of learnRequests) {
    if (url.hostname === 'api.github.com') assert.equal(url.searchParams.get('ref'), 'main');
    else assert.match(url.pathname, /^\/MicrosoftDocs\/azure-stack-docs\/main\/azure-local\//);
  }
  assert.match(requests.at(-1).pathname, /^\/Azure\/AzureLocal-Supportability\/main\/TSG\//);
});

test('Learn discovery fallbacks still download from the selected branch and warn', async (t) => {
  const warnings = [];
  const downloads = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.includes('/contents/')) return new Response('', { status: 404 });
    downloads.push(url);
    return new Response('markdown');
  });
  const source = liveSource({ warn: (message) => warnings.push(message) });
  const files = await source.learnFiles();
  assert.deepEqual(files, ['known-issues.md', 'previous-releases/known-issues-24.md', 'previous-releases/known-issues-23.md']);
  assert.equal(warnings.length, 2);
  assert.ok(warnings.every((message) => /could not list.*404/.test(message)));
  for (const file of files) await source.learnFile(file);
  assert.ok(downloads.every((url) => url.includes('/main/azure-local/')));
});

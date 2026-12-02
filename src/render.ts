import { ICONS, STATUS_LABEL, TYPE_LABEL, TYPE_SHORT, bestError, esc, fmtDate, highlight, plural, snippet } from './format';
import { summarizeReleases } from './versions';
import type { Affects, IndexData, Item, Release } from './types';

export interface CardContext {
  terms: string[];
  affects: Affects | null;
  release: Release | null;
  allTrainsAsc: string[];
}

const AFFECTS_LABEL: Record<Affects, string> = {
  yes: 'Affects',
  maybe: 'No release stated',
  'fixed-later': 'Fixed in a later release',
  no: '',
};

export function enrichmentSummary(data: IndexData): string {
  if (!data.enrichment) return '';
  const items = data.items.filter((item) => item.type !== 'release');
  return items.length > 0 && items.every((item) => item.enrichment)
    ? 'All guides and known issues refined by Copilot'
    : `${plural(data.enrichment.enrichedItems, 'item')} refined by Copilot`;
}

function badges(item: Item, ctx: CardContext): string {
  const out: string[] = [`<span class="badge type type-${item.type}">${esc(TYPE_SHORT[item.type])}</span>`];
  if (item.area) out.push(`<span class="badge area">${esc(item.area)}</span>`);
  if (item.status) {
    const fixed = item.status === 'fixed' && item.fixedIn ? ` in ${esc(item.fixedIn)}` : '';
    out.push(`<span class="badge status status-${item.status}">${esc(STATUS_LABEL[item.status])}${fixed}</span>`);
  }
  if (ctx.release && ctx.affects === 'no') {
    out.push(`<span class="badge affects affects-no" title="Not listed for ${esc(ctx.release.id)}">Not listed for ${esc(ctx.release.id)}</span>`);
  } else if (ctx.release && ctx.affects && ctx.affects !== 'no') {
    const label =
      ctx.affects === 'yes'
        ? `Affects ${esc(ctx.release.id)}`
        : ctx.affects === 'fixed-later' && item.fixedIn
          ? `Fixed in ${esc(item.fixedIn)} — upgrade`
          : AFFECTS_LABEL[ctx.affects];
    out.push(`<span class="badge affects affects-${ctx.affects}">${label}</span>`);
  }
  if (item.lifecycle?.state === 'removed') {
    out.push(`<span class="badge removed" title="No longer on the official site since ${esc(fmtDate(item.lifecycle.removedAt))}; kept here for reference">Removed from source</span>`);
  }
  if (item.flags.length) out.push(`<span class="badge flag" title="${esc(item.flags.map((f) => f.message).join('\n'))}">${ICONS.warn}${item.flags.length}</span>`);
  return out.join('');
}

export function primaryLink(item: Item): { label: string; url: string } {
  if (item.type === 'tsg') return { label: 'Open TSG on GitHub', url: item.url };
  if (item.type === 'known-issue') return { label: 'Open in Learn', url: item.url };
  return { label: 'Release info on Learn', url: item.url };
}

export function renderCard(item: Item, ctx: CardContext): string {
  const norm = (s: string) => s.toLowerCase().replace(/[…\s]+/g, ' ').trim();
  let summary = item.symptomSummary ?? item.symptoms;
  // Known issues often open with the very sentence used as the title; don't say it twice.
  if (summary && norm(summary).startsWith(norm(item.title).replace(/ $/, '')) && summary.length <= item.title.length + 40) summary = null;
  const err = bestError(item.errorStrings, ctx.terms);
  const fix = item.mitigationSummary;
  const versions = summarizeReleases(item.releases, ctx.allTrainsAsc);
  const link = primaryLink(item);
  const os = item.osVersions.length ? item.osVersions.join(' / ') : '';
  const meta = [versions ? `Releases ${versions}` : item.versionText, os && !versions ? os : ''].filter(Boolean).join(' · ');
  return `
  <article class="card${item.lifecycle?.state === 'removed' ? ' is-removed' : ''}" data-open="${esc(item.id)}" tabindex="0" aria-label="${esc(item.title)}">
    <div class="card-badges">${badges(item, ctx)}<span class="spacer"></span>${item.lastUpdated ? `<time class="muted small" datetime="${esc(item.lastUpdated)}">${esc(fmtDate(item.lastUpdated))}</time>` : ''}</div>
    <h3 class="card-title">${highlight(item.title, ctx.terms)}</h3>
    ${summary ? `<p class="card-text">${highlight(snippet(summary, ctx.terms, 260), ctx.terms)}</p>` : ''}
    ${err ? `<pre class="card-err"><code>${highlight(snippet(err, ctx.terms, 220), ctx.terms)}</code></pre>` : ''}
    ${fix ? `<p class="card-fix"><span class="label">Fix</span>${highlight(snippet(fix, ctx.terms, 220), ctx.terms)}</p>` : ''}
    <div class="card-foot">
      <span class="muted small card-meta">${esc(meta)}${item.enrichment ? `<span class="enriched" title="Summary, aliases and links refined by Copilot (${esc(item.enrichment.confidence)} confidence)">${ICONS.spark}Copilot-enriched</span>` : ''}</span>
      <span class="card-actions">
        <a class="link" href="${esc(link.url)}" target="_blank" rel="noopener noreferrer">${esc(link.label)}${ICONS.external}</a>
        <button class="btn small" type="button" data-open="${esc(item.id)}">Details</button>
      </span>
    </div>
  </article>`;
}

function codeBlock(text: string, cls = ''): string {
  return `<div class="codeblock${cls ? ` ${cls}` : ''}"><pre><code>${esc(text)}</code></pre><button class="icon-btn copy" type="button" data-copy="${esc(text)}" aria-label="Copy" title="Copy">${ICONS.copy}</button></div>`;
}

const LIST_ITEM = /^( *)(\d+[.)]|[-*+•])\s+(.*)$/;

/** Mitigation text → nested <ol>/<ul> by indentation, paragraphs, and ``` blocks as copyable commands. */
export function richText(text: string): string {
  const out: string[] = [];
  const stack: { indent: number; tag: 'ol' | 'ul' }[] = [];
  const closeTo = (n: number) => {
    while (stack.length > n) out.push(`</li></${stack.pop()!.tag}>`);
  };
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('```')) {
      const code: string[] = [];
      while (++i < lines.length && !lines[i].startsWith('```')) code.push(lines[i]);
      const body = code.join('\n').replace(/\n{3,}/g, '\n\n').trim();
      // Keep a command inside the step it belongs to.
      if (body) out.push(codeBlock(body, 'cmd'));
      continue;
    }
    const m = LIST_ITEM.exec(line);
    if (!m) {
      closeTo(0);
      if (line.trim()) out.push(`<p>${esc(line.trim())}</p>`);
      continue;
    }
    const indent = m[1].length;
    const tag = /\d/.test(m[2]) ? 'ol' : 'ul';
    while (stack.length && indent < stack[stack.length - 1].indent) closeTo(stack.length - 1);
    const top = stack[stack.length - 1];
    if (top && indent === top.indent && top.tag !== tag) closeTo(stack.length - 1);
    const cur = stack[stack.length - 1];
    if (!cur || indent > cur.indent) {
      stack.push({ indent, tag });
      out.push(`<${tag} class="steps">`);
    } else out.push('</li>');
    out.push(`<li>${esc(m[3])}`);
  }
  closeTo(0);
  return out.join('');
}

/** Aliases minus anything already shown as error text or a code, so the list is only new phrasings. */
function freshAliases(item: Item): string[] {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const shown = [...item.errorStrings, ...item.errorCodes, item.title].map(norm);
  return item.aliases.filter((a) => {
    const n = norm(a);
    return n && n.length <= 90 && !shown.some((s) => s === n || (n.length > 40 && s.includes(n)));
  });
}

const ALIAS_PREVIEW = 6;

function aliasSection(aliases: string[], section: (t: string, b: string) => string): string {
  if (!aliases.length) return '';
  const chip = (a: string) => `<button class="chip" type="button" data-search="${esc(a)}">${esc(a)}</button>`;
  const rest = aliases.slice(ALIAS_PREVIEW);
  return section(
    'Also searchable as',
    `<div class="chips">${aliases.slice(0, ALIAS_PREVIEW).map(chip).join('')}</div>${
      rest.length ? `<details class="more-aliases"><summary>+${rest.length} more</summary><div class="chips">${rest.map(chip).join('')}</div></details>` : ''
    }`,
  );
}

export function renderDrawer(item: Item, data: IndexData, byId: Map<string, Item>, allTrainsAsc: string[]): string {
  const versions = summarizeReleases(item.releases, allTrainsAsc);
  const links = [{ label: primaryLink(item).label, url: item.url }, ...item.urls.filter((u) => u.url !== item.url)];
  const related = item.related
    .map((r) => ({ r, target: byId.get(r.id) }))
    .filter((x): x is { r: (typeof item.related)[number]; target: Item } => Boolean(x.target));
  const facts: [string, string][] = [
    ['Type', TYPE_LABEL[item.type]],
    ['Area', [item.area, item.subarea].filter(Boolean).join(' › ')],
    ['Status', item.status ? STATUS_LABEL[item.status] + (item.fixedIn ? ` (fixed in ${item.fixedIn})` : '') : ''],
    ['Releases', versions || (item.versionText ?? '')],
    ['OS', item.osVersions.join(', ')],
    ['Solution versions', item.solutionVersions.join(', ')],
    ['First listed', item.introducedIn ?? ''],
    ['Last updated', fmtDate(item.lastUpdated)],
    ['TSG first seen on GitHub', item.type === 'tsg' ? fmtDate(item.firstSeenOnGitHub) : ''],
    ['First seen here', fmtDate(item.lifecycle?.firstSeen)],
    ['Removed upstream', fmtDate(item.lifecycle?.removedAt)],
    ['Source', item.source ?? ''],
  ].filter(([, v]) => v) as [string, string][];

  const section = (title: string, body: string) => (body ? `<section class="dsec"><h4>${esc(title)}</h4>${body}</section>` : '');

  const removed = item.lifecycle?.state === 'removed';
  const history = item.urls.find((u) => /\/commits\//.test(u.url));
  const archivedNote = removed
    ? `<div class="callout archived">${ICONS.warn}<p><strong>No longer on the official ${item.type === 'tsg' ? 'Supportability repo' : 'Microsoft Learn pages'}</strong> (last seen ${esc(fmtDate(item.lifecycle?.lastSeen))}, removed ${esc(fmtDate(item.lifecycle?.removedAt))}). It is kept here for reference and may be outdated, fixed or replaced.${history ? ` <a href="${esc(history.url)}" target="_blank" rel="noopener noreferrer">View its file history</a>.` : ''}</p></div>`
    : '';

  return `
  <div class="drawer-head">
    <div class="card-badges">${badges(item, { terms: [], affects: null, release: null, allTrainsAsc })}</div>
    <button class="icon-btn" type="button" data-close aria-label="Close details">${ICONS.close}</button>
  </div>
  <h2 class="drawer-title" id="drawer-title">${esc(item.title)}</h2>
  <div class="drawer-links">${links.map((l) => `<a class="btn primary small" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)}${ICONS.external}</a>`).join('')}<button class="btn small" type="button" data-share>${ICONS.link}Copy link</button></div>
  ${archivedNote}
  ${item.type === 'tsg' && !removed ? `<div class="callout info">${ICONS.link}<p>This is a summary. The full step-by-step guide, screenshots and scripts are in the <a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">source TSG</a>.</p></div>` : ''}
  ${item.flags.length ? `<div class="callout warn">${ICONS.warn}<div>${item.flags.map((f) => `<p><strong>${esc(f.kind.replace(/-/g, ' '))}:</strong> ${esc(f.message)}</p>`).join('')}</div></div>` : ''}
  ${section('Symptoms', `${item.symptomSummary ? `<p class="lead">${esc(item.symptomSummary)}</p>` : ''}${item.symptoms ? `<p class="prewrap">${esc(item.symptoms)}</p>` : ''}`)}
  ${section('Error text', item.errorStrings.map((e) => codeBlock(e)).join(''))}
  ${item.errorCodes.length ? section('Codes & identifiers', `<div class="chips">${item.errorCodes.map((c) => `<button class="chip code" type="button" data-search="${esc(c)}" title="Search for ${esc(c)}">${esc(c)}</button>`).join('')}</div>`) : ''}
  ${aliasSection(freshAliases(item), section)}
  ${section('Mitigation', `${item.mitigationSummary ? `<p class="summary"><span class="label">In short</span>${esc(item.mitigationSummary)}</p>` : ''}${item.mitigation ? `<div class="rich">${richText(item.mitigation)}</div>` : ''}`)}
  ${item.releases.length ? section('Affected releases', `<div class="chips">${[...item.releases].reverse().map((r) => `<button class="chip" type="button" data-release="${esc(r)}" title="Show issues for ${esc(r)}">${esc(r)}</button>`).join('')}</div>`) : ''}
  ${related.length ? section('Related', `<ul class="related">${related.map(({ r, target }) => `<li><button type="button" class="rel" data-open="${esc(target.id)}"><span class="badge type type-${target.type}">${esc(TYPE_SHORT[target.type])}</span><span class="rel-title">${esc(target.title)}</span><span class="muted small">${esc(r.relation.replace(/-/g, ' '))}${r.reason ? ` — ${esc(r.reason)}` : ''}</span></button></li>`).join('')}</ul>`) : ''}
  ${section('Details', `<dl class="facts">${facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`)}
  ${item.enrichment ? `<p class="muted small enrich-note">${ICONS.spark}Summaries, aliases and cross-links were refined by Copilot on ${esc(fmtDate(item.enrichment.enrichedAt))} (${esc(item.enrichment.confidence)} confidence). The original text above always comes from the source documents.</p>` : ''}
  <p class="muted small">Index built ${esc(fmtDate(data.generatedAt))}.</p>`;
}

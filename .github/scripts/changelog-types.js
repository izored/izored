// Decides the `type` (and default emoji) of CHANGELOG.json entries.
//
// Every sender used to hardcode `type: 'launch'`, so 57 of 61 entries said
// LAUNCH. The type is now worked out here, in one place, from the entry
// itself:
//
//   launch  the first entry of a project in the feed, and only that one
//   fix     every section of the notes is a fix (Fixed, Bug fixes, Security)
//   docs    the notes only have a documentation section
//   update  everything else: Added, Changed, Removed, mixed, or no sections
//
// A type set by hand (anything other than 'launch' or empty) is kept, except
// that a later entry is never allowed to stay 'launch'. A custom emoji is
// kept; the default rocket follows the type.
//
// Used by .github/workflows/release-entry.yml and by
//   node .github/scripts/changelog-types.js CHANGELOG.json
// to re-run the rules over the whole file.

const TYPE_EMOJI = {
  launch: '🚀',
  update: '✨',
  fix: '🔧',
  docs: '📚',
  experiment: '🧪',
  meta: '📝',
};
const DEFAULT_EMOJIS = new Set(Object.values(TYPE_EMOJI));

const FIX = /^(fixed|fixes|bug ?fixes|security)$/;
const DOCS = /^(docs|documentation)$/;

function sections(description) {
  return (description || '')
    .split('\n')
    .map((l) => l.match(/^##\s+(.+)$/))
    .filter(Boolean)
    .map((m) => m[1].replace(/[^\p{L}\p{N} ]+/gu, ' ').trim().toLowerCase())
    // "## [3.14.0] - 2026-08-30" is a version line that slipped through, not a section.
    .filter((h) => h && !/^\d+ \d+ \d+/.test(h));
}

function classify(description) {
  const hs = sections(description);
  if (hs.length === 0) return 'update';
  if (hs.every((h) => DOCS.test(h))) return 'docs';
  if (hs.every((h) => FIX.test(h) || DOCS.test(h))) return 'fix';
  return 'update';
}

const older = (a, b) =>
  (a.date || '').localeCompare(b.date || '') ||
  (parseInt(a.id, 10) || 0) - (parseInt(b.id, 10) || 0);

// Re-applies the rules to every entry of the given projects (all projects
// when none are named). Mutates the entries in place and returns how many
// changed.
function normalizeTypes(changelog, projects) {
  const only = projects ? new Set(projects) : null;
  const byProject = new Map();
  for (const e of changelog) {
    if (only && !only.has(e.project)) continue;
    if (!byProject.has(e.project)) byProject.set(e.project, []);
    byProject.get(e.project).push(e);
  }
  let changed = 0;
  for (const entries of byProject.values()) {
    entries.sort(older);
    entries.forEach((e, i) => {
      const auto = !e.type || e.type === 'launch';
      let type = e.type;
      if (i === 0) {
        if (auto) type = 'launch';
      } else if (auto) {
        type = classify(e.description);
      }
      let emoji = e.emoji;
      if (!emoji || (DEFAULT_EMOJIS.has(emoji) && emoji !== TYPE_EMOJI[type])) {
        emoji = TYPE_EMOJI[type] || emoji;
      }
      if (type !== e.type || emoji !== e.emoji) changed++;
      e.type = type;
      e.emoji = emoji;
    });
  }
  return changed;
}

module.exports = { TYPE_EMOJI, classify, normalizeTypes };

if (require.main === module) {
  const fs = require('fs');
  const file = process.argv[2] || 'CHANGELOG.json';
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const n = normalizeTypes(data.changelog);
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
  console.log(`${n} entries changed in ${file}`);
}

// Runs the real receiver script from release-entry.yml against a temporary
// copy of CHANGELOG.json. Run from the repo root:
//   node --test .github/scripts/
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.resolve(__dirname, '..', '..');
const yml = fs.readFileSync(path.join(root, '.github/workflows/release-entry.yml'), 'utf8');
const script = yml
  .match(/script: \|\n([\s\S]*?)\n      - name: Commit/)[1]
  .split('\n').map((l) => l.slice(12)).join('\n');
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

function workspace(changelog) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'changelog-'));
  fs.mkdirSync(path.join(dir, '.github/scripts'), { recursive: true });
  fs.copyFileSync(path.join(__dirname, 'changelog-types.js'), path.join(dir, '.github/scripts/changelog-types.js'));
  fs.writeFileSync(path.join(dir, 'CHANGELOG.json'), JSON.stringify({ changelog }));
  return dir;
}

async function dispatch(dir, payload) {
  const cwd = process.cwd();
  process.chdir(dir);
  try {
    // github-script resolves relative requires against the workspace.
    const req = (m) => (m.startsWith('.') ? require(path.resolve(dir, m)) : require(m));
    const context = { eventName: 'repository_dispatch', payload: { client_payload: { type: 'launch', emoji: '🚀', ...payload } }, repo: { owner: 'izored', repo: 'izored' } };
    await new AsyncFunction('require', 'context', 'core', 'github', script)(req, context, { info() {} }, {});
  } finally {
    process.chdir(cwd);
  }
  return JSON.parse(fs.readFileSync(path.join(dir, 'CHANGELOG.json'), 'utf8')).changelog;
}

const entry = (id, project, version, date, description, extra = {}) =>
  ({ id, date, version, emoji: '🚀', title: version, description, type: 'launch', tags: [project], project, projectUrl: '', releaseUrl: '', ...extra });

const find = (log, project, version) => log.find((e) => e.project === project && e.version === version);

test('first release launches, later ones follow their notes', async () => {
  const dir = workspace([]);
  let log = await dispatch(dir, { repo: 'app', version: 'v1.0.0', date: '2026-11-01', title: 'App v1.0.0', description: '## Added\n  • `A` — b' });
  log = await dispatch(dir, { repo: 'app', version: 'v1.0.1', date: '2026-11-02', title: 'App v1.0.1', description: '## Fixed\n  • `A` — b' });
  log = await dispatch(dir, { repo: 'app', version: 'v1.1.0', date: '2026-11-03', title: 'App v1.1.0', description: '## Added\n  • x\n\n## Fixed\n  • y' });
  log = await dispatch(dir, { repo: 'app', version: 'v1.1.1', date: '2026-11-04', title: 'App v1.1.1', description: '## Documentation\n  • z' });
  assert.deepStrictEqual(
    ['v1.0.0', 'v1.0.1', 'v1.1.0', 'v1.1.1'].map((v) => [find(log, 'app', v).type, find(log, 'app', v).emoji]),
    [['launch', '🚀'], ['fix', '🔧'], ['update', '✨'], ['docs', '📚']]);
});

test('a backfill older than the first entry takes the launch over', async () => {
  const dir = workspace([entry('001', 'app', 'v0.2.0', '2026-11-10', '## Added\n  • x')]);
  const log = await dispatch(dir, { repo: 'app', version: 'v0.1.0', date: '2026-11-01', title: 'v0.1.0', description: '## Added\n  • y' });
  assert.strictEqual(find(log, 'app', 'v0.1.0').type, 'launch');
  assert.strictEqual(find(log, 'app', 'v0.2.0').type, 'update');
});

test('hand-set types and custom emojis are kept, other projects untouched', async () => {
  const dir = workspace([
    entry('001', 'app', 'v1.0.0', '2026-11-01', '## Added\n  • x', { type: 'update', emoji: '🧠' }),
    entry('002', 'other', 'v1.0.0', '2026-11-01', '## Fixed\n  • x'),
    entry('003', 'other', 'v1.0.1', '2026-11-02', '## Fixed\n  • x'),
  ]);
  const log = await dispatch(dir, { repo: 'app', version: 'v1.0.1', date: '2026-11-05', title: 'v1.0.1', description: '## Fixed\n  • y', emoji: '🎨' });
  assert.deepStrictEqual([find(log, 'app', 'v1.0.0').type, find(log, 'app', 'v1.0.0').emoji], ['update', '🧠']);
  assert.deepStrictEqual([find(log, 'app', 'v1.0.1').type, find(log, 'app', 'v1.0.1').emoji], ['fix', '🎨']);
  assert.strictEqual(find(log, 'other', 'v1.0.1').type, 'launch', 'only the dispatched project is re-typed');
});

test('a replay keeps its id and gets a real type', async () => {
  const dir = workspace([
    entry('001', 'app', 'v1.0.0', '2026-11-01', '## Added\n  • x'),
    entry('002', 'app', 'v1.0.1', '2026-11-02', '## Fixed\n  • x'),
  ]);
  const log = await dispatch(dir, { repo: 'app', version: 'v1.0.1', date: '2026-11-02', title: 'v1.0.1', description: '## Fixed\n  • x' });
  assert.strictEqual(log.length, 2);
  assert.deepStrictEqual([find(log, 'app', 'v1.0.1').id, find(log, 'app', 'v1.0.1').type], ['002', 'fix']);
});

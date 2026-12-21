// After the nightly job: keeps two GitHub issues, one listing the chains that brought no prices at all, one the branches
// without a location (they stay in the data, but the app can't place them). A comment is added only when a list changes,
// so the repo owner gets an email just then; when a list is empty its issue is closed.
// Run: GH_TOKEN=… node notify.mjs [--out=dir] [--dry: only print, GitHub isn't touched]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const OUT = path.resolve(process.argv.find(a => a.startsWith('--out='))?.split('=')[1] || HERE + 'out') + '/';
const TITLE = 'סניפים בלי מיקום';
const DRY = process.argv.includes('--dry');
const gh = (...a) => { if (!DRY) return execFileSync('gh', a, { encoding: 'utf8' }); console.log('gh', a.join(' ')); return '[]'; };

// One open issue per title. list = [{ id, text }]; the ids are read back from the issue's `…` marks to see what changed
function keepIssue({ title, body, list, addedTitle, fixedTitle, done }) {
  const [issue] = JSON.parse(gh('issue', 'list', '--state', 'open', '--search', `in:title "${title}"`, '--json', 'number,body'));
  const before = new Set(issue ? [...issue.body.matchAll(/`([^`]+)`/g)].map(m => m[1]) : []), now = new Set(list.map(x => x.id));
  const added = list.filter(x => !before.has(x.id)), fixed = [...before].filter(id => !now.has(id));
  if (!list.length) { if (issue) gh('issue', 'close', String(issue.number), '--comment', done); }
  else if (!issue) gh('issue', 'create', '--title', title, '--body', body);
  else if (added.length || fixed.length) {
    gh('issue', 'edit', String(issue.number), '--body', body);
    gh('issue', 'comment', String(issue.number), '--body', [added.length && `**${addedTitle} (${added.length}):**\n${added.map(x => `- ${x.text}`).join('\n')}`,
      fixed.length && `**${fixedTitle} (${fixed.length}):** ${fixed.join(', ')}`].filter(Boolean).join('\n\n'));
  }
  console.log(`${title}: ${list.length} (${added.length} new, ${fixed.length} fixed)`);
}

// ---------- Chains without prices ----------
const { chains } = JSON.parse(fs.readFileSync(OUT + 'report.json'));
const noPrices = Object.entries(chains).filter(([, r]) => !r.prices).map(([id, r]) => ({ id, text: `${r.name} – ${r.error || 'אין קבצי מחירים'}` }));
keepIssue({
  title: 'רשתות שלא נטענו', list: noPrices,
  body: `הרשתות האלה לא הביאו מחירים בריצה האחרונה, ולכן הן לא מופיעות בהשוואה.\n\n${noPrices.map(x => `- ${x.text} (\`${x.id}\`)`).join('\n')}\n`,
  addedTitle: 'הפסיקו להיטען', fixedTitle: 'חזרו להיטען', done: 'כל הרשתות נטענו 🎉',
});

// ---------- Branches without a location ----------
const missing = JSON.parse(fs.readFileSync(OUT + 'branches.json')).filter(b => !b.lat).sort((a, b) => a.k.localeCompare(b.k));
const cell = s => (s || '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim() || '—';
const row = b => `| ${cell(b.chainName)} | ${cell(b.name)} | ${cell(b.address)} | \`${b.k}\` |`;
const body = `הסניפים האלה נמצאים בנתונים, אבל אין לנו מיקום שלהם, ולכן הם לא יופיעו בהשוואה.
מי שיודע איפה סניף נמצא (עיר, או כתובת) – לספר ל־Claude, והוא יוסיף אותו ל־places.json.

| רשת | סניף | כתובת בקובץ | מזהה |
|---|---|---|---|
${missing.map(row).join('\n')}
`;

keepIssue({
  title: TITLE, body, list: missing.map(b => ({ id: b.k, text: `${b.chainName} – ${b.name} (${b.address || '—'})` })),
  addedTitle: 'חדשים בלי מיקום', fixedTitle: 'קיבלו מיקום', done: 'לכל הסניפים יש עכשיו מיקום 🎉',
});

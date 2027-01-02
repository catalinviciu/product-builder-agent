/** One page to read in the browser. It needs no internet connection. */
import { LEVELS } from "./schema-checks.mjs";

const LABEL = { fail: "Failed", split: "Judges disagree", unknown: "Can't be checked", pass: "Passed" };
const ORDER = ["fail", "split", "unknown", "pass"];
const escape = (text) => String(text ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const row = (r) => `<li class="${r.result}"><span class="tag">${LABEL[r.result]}</span><div><strong>${escape(r.text)}</strong> <small>${r.check}</small>${
  r.detail ? `<p>${escape(r.detail).replace(/\n/g, "<br>")}</p>` : ""}</div></li>`;

function group(name, results) {
  const sorted = [...results].sort((a, b) => ORDER.indexOf(a.result) - ORDER.indexOf(b.result));
  const shown = sorted.filter((r) => r.result !== "pass");
  const passed = sorted.filter((r) => r.result === "pass");
  return `<h3>${name}: ${passed.length} of ${results.length} passed</h3>
${shown.length ? `<ul>${shown.map(row).join("")}</ul>` : ""}
${passed.length ? `<details><summary>Show the ${passed.length} that passed</summary><ul>${passed.map(row).join("")}</ul></details>` : ""}`;
}

function comparisonSection(c) {
  if (!c) return "";
  const line = (x) => `<li class="${x.worse ? "fail" : "pass"}"><span class="tag">${x.worse ? "Worse" : "Better"}</span><div><strong>${escape(x.text)}</strong> <small>${x.check}</small><p>${x.before.pass} of ${x.before.of} passed before, ${x.now.pass} of ${x.now.of} now</p></div></li>`;
  return `<section><h2>Compared with ${escape(c.name)}, ${c.date}${c.skillVersion ? `, skill version ${escape(c.skillVersion)}` : ""}</h2>
${c.changes.length ? `<ul>${[...c.changes].sort((a, b) => Number(b.worse) - Number(a.worse)).map(line).join("")}</ul>` : "<p>Nothing changed.</p>"}
${c.reworded.length ? `<p>Not compared, because the question changed: ${c.reworded.join(", ")}.</p>` : ""}</section>`;
}

const table = (tallies) => `<div class="scroll"><table><tr><th>Check</th><th>Passed</th><th>Failed</th><th>Disagree</th><th>Can't check</th></tr>
${tallies.map((t) => `<tr><td>${escape(t.text)} <small>${t.check}</small></td><td>${t.pass}</td><td${t.fail ? ' class="bad"' : ""}>${t.fail}</td><td>${t.split}</td><td>${t.unknown}</td></tr>`).join("\n")}
</table></div>`;

function checksSection(tallies) {
  const open = tallies.filter((t) => t.fail || t.split).sort((a, b) => b.fail - a.fail || b.split - a.split);
  const rest = tallies.filter((t) => !t.fail && !t.split);
  return `<section><h2>What failed most</h2>
${open.length ? table(open) : "<p>Nothing failed.</p>"}
${rest.length ? `<details><summary>Show the ${rest.length} checks where nothing failed</summary>${table(rest)}</details>` : ""}</section>`;
}

export function renderReport(run, tallies, comparison) {
  const title = run.productLine?.name ?? run.source;
  const notes = [
    `${run.items.length} checked`,
    run.finished && `${run.finished} finished left out`,
    run.leftOut && `${run.leftOut} left out by the filter`,
    run.skillVersion && `define product line skill ${run.skillVersion} on this computer`,
  ].filter(Boolean).join(" · ");
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)} - evaluation ${run.date}</title>
<style>
:root { color-scheme: light dark; --line: light-dark(#ddd, #3a3a3a); --soft: light-dark(#666, #aaa); --fail: light-dark(#b3261e, #ff8a80); --split: light-dark(#8a5300, #ffc266); --pass: light-dark(#1b6e3c, #7fd6a0); }
body { font: 16px/1.5 system-ui, sans-serif; max-width: 860px; margin: 0 auto; padding: 32px 20px 64px; }
h1 { margin-bottom: 4px; } h2 { margin: 0 0 4px; font-size: 1.2rem; } h3 { margin: 20px 0 8px; font-size: 1rem; }
small, .soft { color: var(--soft); } p { margin: 4px 0; }
section { border: 1px solid var(--line); border-radius: 10px; padding: 20px; margin-top: 24px; }
ul { list-style: none; margin: 0; padding: 0; } li { display: flex; gap: 14px; padding: 10px 0; border-top: 1px solid var(--line); }
li > div { flex: 1; min-width: 0; overflow-wrap: anywhere; } .tag { flex: 0 0 120px; font-weight: 600; color: var(--soft); }
.fail .tag, td.bad { color: var(--fail); } .split .tag { color: var(--split); } .pass .tag { color: var(--pass); }
summary { cursor: pointer; margin: 8px 0; } .scroll { overflow-x: auto; }
table { border-collapse: collapse; width: 100%; } th, td { text-align: left; padding: 8px 12px 8px 0; border-top: 1px solid var(--line); vertical-align: top; }
@media (max-width: 560px) { li { flex-direction: column; gap: 2px; } .tag { flex-basis: auto; } }
</style></head><body>
<h1>${escape(title)}</h1>
<p class="soft">${run.date} · ${escape(notes)}</p>
<p class="soft">A script did the schema checks. Two AI judges answered each quality question separately. They see only what's in the export, so they can tell if a source is named, and not if it's real.</p>
${comparisonSection(comparison)}
${checksSection(tallies)}
${run.items.map((item) => `<section><p class="soft">${LEVELS[item.level].name}</p><h2>${escape(item.title)}</h2>
${group("Quality", item.quality)}
${group("Schema", item.schema)}</section>`).join("\n")}
</body></html>
`;
}

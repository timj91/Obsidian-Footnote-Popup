// compares the reader with answers recorded from the real Obsidian app
import { readFileSync, readdirSync } from "node:fs";
import { findDefinitions, lookUp } from "../out/footnotes.mjs";
const dir = process.argv[2]; const show = Number(process.argv[3] ?? 0);
const tot = {};
for (const f of readdirSync(dir).filter(f=>f.endsWith(".json"))) {
  const t = { notes:0, defs:0, same:0, refused:0, wrongRange:0, phantom:0, calledMissing:0 };
  let shown=0;
  for (const c of JSON.parse(readFileSync(`${dir}/${f}`,"utf8"))) {
    t.notes++;
    const mine = findDefinitions(c.text);
    const say=(k)=>{ if(shown++<show) console.log(k, JSON.stringify(c.text), "real", JSON.stringify(c.defs), "mine", JSON.stringify(mine.map(d=>[d.label,d.start,d.end]))); };
    for (const [name,start,,end] of c.defs) {
      t.defs++;
      const m = mine.find(d=>d.start===start && d.label.toLowerCase()===name.toLowerCase());
      if (m) { if (m.end===end) t.same++; else { t.wrongRange++; say("RANGE"); } }
      else if (lookUp(c.text,name).kind==="missing") { t.calledMissing++; say("MISSING"); } else t.refused++;
    }
    for (const d of mine) if (!c.defs.some(([n,s])=>s===d.start && n.toLowerCase()===d.label.toLowerCase())) { t.phantom++; say("PHANTOM"); }
  }
  console.log(f, JSON.stringify(t)); for (const k in t) tot[k]=(tot[k]??0)+t[k];
}
console.log("ALL", JSON.stringify(tot));

// Checks the ladder, desks and gear without a browser: names that must match, fair layouts, and full bot duels on every desk.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";
import { BANDS, BOOSTS, COLORS, HATS, SHAPES } from "../lib/duel.js";

const read = (f) => readFileSync(new URL(`../public/${f}`, import.meta.url), "utf8");
const view = read("view.js");
const ctx = vm.createContext({ Math, console });
vm.runInContext(read("sim.js") + "\n" + view.slice(0, view.indexOf("const view=(")), ctx);
const get = (e) => vm.runInContext(e, ctx);
const plain = (e) => JSON.parse(get(`JSON.stringify(${e})`));
const tables = plain("Object.keys(TABLES)");

test("the duel server accepts exactly the gear the game offers", () => {
  assert.deepEqual([...COLORS].sort(), plain("Object.keys(COLORS)").sort());
  assert.deepEqual([...HATS].sort(), plain("Object.keys(HATS)").sort());
  assert.deepEqual([...SHAPES].sort(), plain("Object.keys(SHAPES)").sort());
  assert.deepEqual([...BANDS].sort(), plain("Object.keys(BANDS)").filter((b) => b !== "smash").sort());
  assert.deepEqual(BOOSTS, plain("BOOSTS"));
});

test("every rival uses real gear, and every unlock can be reached", () => {
  const n = get("LADDER.length");
  for (const r of plain("LADDER")) {
    assert.ok(COLORS.includes(r.col), r.name);
    assert.ok(HATS.includes(r.hat), r.name);
    assert.ok(BANDS.includes(r.band), r.name);
    assert.ok(!r.shape || SHAPES.includes(r.shape), r.name);
    assert.ok(!r.table || tables.includes(r.table), r.name);
    assert.ok(get(`!!ROOMS[${JSON.stringify(r.room)}]`), r.name);
  }
  const needs = plain("[...Object.values(COLORS).map(c=>c[4]),...Object.values(HATS),...Object.values(SHAPES),...Object.values(BANDS).map(b=>b.need||0)]");
  assert.ok(Math.max(...needs) <= n);
});

test("each desk looks the same from both ends", () => {
  for (const t of tables) for (const seed of [1, 7, 99]) {
    get(`table=${JSON.stringify(t)};mode='bot';clock=0;newRound(${seed})`);
    const cov = plain("covers.map(c=>({k:c.kind,x:c.x0,y:c.y,roll:c.roll?c.roll.s:0}))");
    for (const c of cov) {
      const twin = cov.find((d) => d.k === c.k && Math.abs(d.x - (400 - c.x)) < 0.01 && Math.abs(d.y - (680 - c.y)) < 5 && d.roll === (c.roll ? -c.roll : 0));
      assert.ok(twin, `${t}: ${c.k} at ${c.x},${c.y} has no twin`);
    }
    for (const x of plain(`TABLES[${JSON.stringify(t)}].glue||[]`)) assert.ok(plain(`TABLES[${JSON.stringify(t)}].glue`).includes(400 - x));
  }
});

test("online duels always get the classic desk, whatever was played before", () => {
  get("table='classic';mode='net';net={pull(){},requestNext(){}};newRound(1234)");
  const want = plain("covers.map(c=>[c.kind,c.x,c.y,c.hp])");
  get("table='drawer';newRound(1234)");
  assert.deepEqual(plain("covers.map(c=>[c.kind,c.x,c.y,c.hp])"), want);
  assert.equal(want.length, 5);
  assert.equal(get("table"), "classic");
});

test("a duck sends a band back at the player who fired it", () => {
  get("table='pond';mode='bot';phase='play';clock=0;newRound(5);var quacks=0;fx=(n)=>{if(n==='quack')quacks++};botL={...LV.Practice,dodge:0};holdFire=true;me.x=me.from=me.to=146;foe.x=146;covers=covers.filter(c=>c.kind==='duck');aim(me,146,.95);fire(me)");
  get("for(let i=0;i<240;i++){foe.x=foe.from=foe.to=146;foe.dash=1;step(DT)}");
  assert.equal(get("quacks"), 1);
  assert.equal(get("me.hits"), 1);
  assert.equal(get("foe.hits"), 0);
  get("fx=()=>{};holdFire=false");
});

test("a curl band leaves the straight line but still arrives on target", () => {
  get("table='classic';newRound(3);var b=shot(me,260,.8,'curl')");
  assert.ok(Math.abs(get("at(b,.5).x") - 230) > 40);
  assert.ok(Math.abs(get("at(b,1).x") - 260) < 0.01);
});

test("rounds finish on every desk, against every rival", () => {
  const out = [];
  for (const [i, r] of plain("LADDER").entries()) {
    get(`table=${JSON.stringify(r.table || "classic")};mode='bot';botL=LADDER[${i}].ai;var ends=[0,0,0]`);
    for (let k = 0; k < 6; k++) {
      get(`newRound(${k + 1});me.band='classic';foe.band=${JSON.stringify(r.band)};phase='play';fx=()=>{};var n=0;var done=false;
        while(n++<120*150){bot(me,LV.Hard,DT);step(DT);if(phase==='over'){done=true;break}}
        ends[done?(me.hits>=3?1:0):2]++`);
    }
    const e = plain("ends");
    out.push(`${r.name}: a Hard bot won ${e[0]}, lost ${e[1]}, unfinished ${e[2]}`);
    assert.ok(e[2] <= 1, `${r.name} rounds do not finish: ${e}`);
  }
  if (process.env.SHOW) console.log(out.join("\n"));
});

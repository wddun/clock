// Runs each page's own script against a small stand-in for the browser, with a
// clock the test controls.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const PAGES = ["index.html", "noui/index.html"];
const COLUMNS = ["hour-tens", "hour-units", "min-tens", "min-units", "sec-tens", "sec-units", "period-column"];

class Element {
  constructor(text = "") {
    this.textContent = text;
    this.children = [];
    this.style = {};
    this.disabled = false;
    this.listeners = {};
    const names = new Set();
    this.classList = {
      add: (n) => names.add(n),
      remove: (n) => names.delete(n),
      contains: (n) => names.has(n),
      toggle: (n, on = !names.has(n)) => (on ? names.add(n) : names.delete(n)),
    };
  }
  appendChild(child) { child.parentNode = this; this.children.push(child); }
  removeChild(child) { child.parentNode = null; this.children = this.children.filter((c) => c !== child); }
  addEventListener(type, fn) { this.listeners[type] = fn; }
  click() { this.listeners.click({ target: this }); }
}

function open(page, ...localTime) {
  const html = readFileSync(new URL(`../${page}`, import.meta.url), "utf8");
  const start = new Date(...localTime).getTime();
  let elapsed = 0, timers = [], frames = [], nextId = 1;

  const elements = {};
  for (const [, tag, id] of html.matchAll(/<(\w+)[^>]*\sid="([^"]+)"/g)) elements[id] = new Element(tag);
  const masks = {};
  for (const id of COLUMNS) {
    const mask = (masks[id] = new Element());
    mask.appendChild(new Element("0"));
    mask.querySelector = () => mask.children.at(-1);
    elements[id].querySelector = () => mask;
  }
  const controls = new Element();
  const context = {
    document: {
      body: new Element(),
      getElementById: (id) => elements[id],
      createElement: () => new Element(),
      addEventListener() {},
      querySelector(selector) {
        const column = /^#([\w-]+) \.digit-mask span$/.exec(selector);
        return column ? masks[column[1]].children[0] : controls;
      },
    },
    Date: class extends Date { constructor() { super(start + elapsed); } },
    performance: { now: () => elapsed },
    requestAnimationFrame: (fn) => (frames.push({ id: nextId, fn }), nextId++),
    cancelAnimationFrame: (id) => { frames = frames.filter((f) => f.id !== id); },
    setTimeout: (fn, ms) => (timers.push({ id: nextId, at: elapsed + ms, fn }), nextId++),
    clearTimeout: (id) => { timers = timers.filter((t) => t.id !== id); },
  };
  vm.runInNewContext(/<script>([\s\S]*?)<\/script>/.exec(html)[1], context);

  return {
    context, elements, masks,
    // Let time pass, running timers as they fall due and then one animation frame.
    pass(ms) {
      const end = elapsed + ms;
      for (;;) {
        timers.sort((a, b) => a.at - b.at);
        if (!timers.length || timers[0].at > end) break;
        const timer = timers.shift();
        elapsed = timer.at;
        timer.fn();
      }
      elapsed = end;
      frames.splice(0).forEach((f) => f.fn(elapsed));
    },
    // What a viewer reads, such as "9:05:07 AM".
    shown() {
      const [h1, h2, m1, m2, s1, s2, period] = COLUMNS.map((id) => masks[id].children.at(-1).textContent);
      const tens = elements["hour-tens"].classList.contains("hide-leading-zero") ? "" : h1;
      return `${tens}${h2}:${m1}${m2}:${s1}${s2} ${period}`.trim();
    },
  };
}

for (const page of PAGES) {
  test(`${page}: shows 12-hour time`, () => {
    for (const [h, m, s, expected] of [
      [0, 0, 0, "12:00:00 AM"], [9, 5, 7, "9:05:07 AM"], [11, 59, 59, "11:59:59 AM"],
      [12, 0, 0, "12:00:00 PM"], [13, 30, 0, "1:30:00 PM"], [22, 10, 45, "10:10:45 PM"],
    ]) assert.equal(open(page, 2026, 0, 15, h, m, s).shown(), expected);
  });

  test(`${page}: changes on the second and clears the old digits`, () => {
    const clock = open(page, 2026, 0, 15, 12, 59, 59, 250);
    clock.pass(749);
    assert.equal(clock.shown(), "12:59:59 PM");
    clock.pass(1);
    assert.equal(clock.shown(), "1:00:00 PM");
    clock.pass(3500);
    assert.equal(clock.shown(), "1:00:03 PM");
    for (const id of COLUMNS) assert.equal(clock.masks[id].children.length, 1, id);
  });
}

test("24-hour format can be switched on and off", () => {
  const clock = open("index.html", 2026, 0, 15, 0, 5, 9);
  clock.elements["format-toggle"].click();
  assert.equal(clock.shown(), "00:05:09");
  clock.elements["format-toggle"].click();
  assert.equal(clock.shown(), "12:05:09 AM");

  const evening = open("index.html", 2026, 0, 15, 21, 5, 9);
  evening.elements["format-toggle"].click();
  assert.equal(evening.shown(), "21:05:09");
});

test("the clock keeps time with animation off", () => {
  const clock = open("index.html", 2026, 0, 15, 9, 59, 59);
  clock.elements["anim-toggle"].click();
  clock.pass(1000);
  assert.equal(clock.shown(), "10:00:00 AM");
});

test("stopwatch times are minutes, seconds and hundredths", () => {
  const { formatStopwatch } = open("index.html", 2026, 0, 15).context;
  for (const [ms, expected] of [[0, "00:00:00"], [9, "00:00:00"], [1999, "00:01:99"], [61234, "01:01:23"], [3661000, "61:01:00"]]) {
    assert.equal(formatStopwatch(ms), expected);
  }
});

test("stopwatch leaves out paused time and resets", () => {
  const { elements, pass } = open("index.html", 2026, 0, 15);
  const [toggle, reset, time] = ["stopwatch-toggle", "stopwatch-reset", "stopwatch-time"].map((id) => elements[id]);
  elements["mode-toggle"].click();
  toggle.click();
  pass(5000);
  assert.equal(time.textContent, "00:05:00");
  assert.ok(reset.disabled, "cannot reset while running");
  toggle.click();
  pass(60000);
  assert.deepEqual([time.textContent, toggle.textContent, reset.disabled], ["00:05:00", "Resume", false]);
  toggle.click();
  pass(2500);
  assert.equal(time.textContent, "00:07:50");
  toggle.click();
  reset.click();
  assert.deepEqual([time.textContent, toggle.textContent, reset.disabled], ["00:00:00", "Start", true]);
});

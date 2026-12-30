import { Application } from "pixi.js";
import { RIG } from "./src/chibi/draw";
import { takasugiSit } from "./src/chibi/seated";
import { bookPreview, bookLabels, bookLayers, paintBook } from "./book-preview";
import { fromSvg, toCode, toSvg } from "./art-source";
import { letter, letterLabels, music, playPreview, shamisenLabels, wingLabels } from "./play-preview";
import { letterArt } from "./src/chibi/letter";
import { readingBookArt } from "./src/chibi/reading-book";
import { shamisenArt } from "./src/chibi/shamisen";
import { shamisenWingsArt } from "./src/chibi/shamisen-wings";
import { takasugiSitArt } from "./src/chibi/takasugi-sit";

const $ = id => document.getElementById(id);
const birdLabels = {
  body: "身体", "body-light": "身体亮面", "body-shadow": "身体阴影",
  "support-shadow": "支撑翅阴影", "support-wing": "支撑翅",
  "folded-leg": "横折的左侧衣褶", "folded-shadow": "横折阴影", "folded-light": "横折亮面",
  "folded-foot": "中间蹼足", "raised-knee": "右侧膝盖", "raised-shadow": "膝盖阴影",
  "raised-light": "膝盖亮面", "raised-foot": "右侧蹼足",
  wing: "搭膝的翅膀", "wing-shadow": "搭膝翅阴影", "wing-light": "搭膝翅亮面",
};
const ARTS = {
  sit: { link: "坐姿", heading: "高杉 · 坐姿绘图", part: "身体", name: "takasugi-sit",
    variable: "takasugiSitArt", art: takasugiSitArt, labels: birdLabels, first: "folded-leg" },
  book: { link: "书本", heading: "读书 · 书本绘图", part: "书本", name: "reading-book",
    variable: "readingBookArt", art: readingBookArt, labels: bookLabels, first: "right-cover",
    note: "书本由所有角色共用。选中「翻动的书页」时，画布将它放到最上层，右边仍按实际顺序翻页。" },
  shamisen: { link: "三味线", heading: "弹琴 · 三味线绘图", part: "三味线", name: "shamisen",
    variable: "shamisenArt", art: shamisenArt, labels: shamisenLabels, first: "body-rim",
    note: "琴杆在画布上保持水平，右边按实际角度弹奏。" },
  wings: { link: "弹琴的翅膀", heading: "弹琴 · 翅膀绘图", part: "翅膀", name: "shamisen-wings",
    variable: "shamisenWingsArt", art: shamisenWingsArt, labels: wingLabels, first: "pluck",
    note: "身体和三味线仅供对照，不会写入翅膀图层。拨子跟着拨弦翅一起动。" },
  letter: { link: "写信", heading: "写信 · 信纸与翅膀绘图", part: "写信", name: "letter",
    variable: "letterArt", art: letterArt, labels: letterLabels, first: "write",
    note: "身体和矮桌仅供对照，桂和高杉共用这张图。「一行字」只画一次，其余几行自动重复。" },
};
const query = new URLSearchParams(location.search).get("art");
const art = Object.hasOwn(ARTS, query) ? query : "sit";
const { name, variable, labels, part, note } = ARTS[art];
// The body is edited under the live head. The others play in a preview at the side.
const side = art !== "sit";
const source = toSvg(ARTS[art].art);
const code = () => toCode(variable, fromSvg(svg));
const parse = text => new DOMParser().parseFromString(text, "image/svg+xml").documentElement;
/** Unsaved work, unless the source file has changed since. */
function draftOf({ name, art }) {
  const draft = JSON.parse(localStorage.getItem(name + ".draft") || "null");
  return draft?.source === toSvg(art) ? draft.art : undefined;
}
for (const [id, { link }] of Object.entries(ARTS)) {
  const a = document.createElement("a");
  a.href = location.pathname + (id === "sit" ? "" : "?art=" + id);
  a.textContent = link;
  if (id === art) a.ariaCurrent = "page";
  $("arts").append(a);
}
const app = new Application();
await app.init({ width: 1000, height: 900, backgroundAlpha: 0, antialias: true, autoStart: false });
app.stage.scale.set(5);
let preview;
let rest;
if (side) {
  document.title = document.querySelector("h1").textContent = ARTS[art].heading;
  $("head").parentElement.hidden = true;
  $("solo").parentElement.hidden = false;
  $("palette").textContent = part + "配色";
  $("layers").size = 7;
  $("title").textContent = part + "图层";
  $("layers").setAttribute("aria-label", part + "图层");
  $("file").textContent = "app/src/chibi/" + name + ".ts";
  $("note").textContent = note;
  if (art === "book") preview = bookPreview(app);
  else {
    const latest = other => fromSvg(parse(draftOf(other) ?? toSvg(other.art)));
    const arts = {
      shamisen: edited => [edited, latest(ARTS.wings)],
      wings: edited => [latest(ARTS.shamisen), edited],
      letter: edited => [edited],
    };
    let redraw;
    ({ update: preview, rest, redraw } = playPreview(app, art === "letter" ? letter : music, arts[art], art !== "shamisen"));
    $("character").onchange = () => { redraw(); render(); };
  }
} else {
  const { parts } = takasugiSit({ base: "elizabeth", outfit: "takasugi", color: "#62537e" });
  const body = parts.body.getChildByLabel("sitting-body");
  app.stage.addChild(parts.view);
  $("stage").prepend(app.canvas);
  preview = svg => {
    parts.head.visible = $("head").checked;
    body.clear().svg(svg);
    app.render();
  };
}
const canvas = $("overlay");
const ctx = canvas.getContext("2d");
const key = name + ".draft";
const draft = draftOf(ARTS[art]);
let svg = parse(draft ?? source);
if (draft && draft !== source) $("status").textContent = "已恢复浏览器草稿";
const { x: left, y: top, width, height } = svg.viewBox.baseVal;
const scale = canvas.width / width;
const unit = 5 / scale;
let selected = svg.getElementById(ARTS[art].first) ?? svg.lastElementChild;
let mode = "edit";
let drag;
const undo = [], redo = [];
const serialize = () => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + svg.getAttribute("viewBox") + '">\n' +
  Array.from(svg.children, path => "  " + path.outerHTML.replace(' xmlns="http://www.w3.org/2000/svg"', "")).join("\n") +
  "\n</svg>\n";

function snapshot() {
  return { art: serialize(), id: selected.id };
}
function record(before) {
  if (before.art === serialize()) return;
  undo.push(before);
  if (undo.length > 80) undo.shift();
  redo.length = 0;
  persist();
}
function persist() {
  localStorage.setItem(key, JSON.stringify({source, art: serialize()}));
  $("status").textContent = "草稿已存于浏览器";
  refresh();
}
function restore(from, to) {
  if (!from.length || drag) return;
  to.push(snapshot());
  const { art, id } = from.pop();
  svg = parse(art);
  selected = svg.getElementById(id) ?? svg.lastElementChild;
  mode = "edit";
  persist();
}
$("undo").onclick = () => restore(undo, redo);
$("redo").onclick = () => restore(redo, undo);
window.onkeydown = e => {
  if (e.key === "Escape") { cancel(); mode = "edit"; refresh(); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
    e.preventDefault();
    $(e.shiftKey ? "redo" : "undo").click();
  }
};
$("reset").onclick = () => {
  const before = snapshot();
  svg = parse(source);
  selected = svg.getElementById(selected.id) ?? svg.lastElementChild;
  record(before);
  refresh();
};
function paintAttribute() {
  return selected.getAttribute("fill") === "none" ? "stroke" : "fill";
}
function refresh() {
  const layers = [...svg.children].reverse();
  $("layers").replaceChildren(...layers.map(p => new Option(labels[p.id] ?? p.id, p.id, false, p === selected)));
  $("paint").textContent = paintAttribute() === "fill" ? "填色" : "描边";
  $("fill").value = selected.getAttribute(paintAttribute());
  $("outline").hidden = !selected.hasAttribute("stroke") || paintAttribute() === "stroke";
  $("stroke").value = selected.getAttribute("stroke") ?? "#000000";
  $("up").disabled = !selected.nextElementSibling;
  $("down").disabled = !selected.previousElementSibling;
  $("remove").disabled = layers.length === 1 || selected.id === "turning-page";
  $("undo").disabled = !undo.length;
  $("redo").disabled = !redo.length;
  for (const id of ["edit", "redraw", "add"]) $(id).setAttribute("aria-pressed", id === mode);
  $("hint").textContent = mode === "edit" ? "点选色块或图层。拖动圆点改轮廓，拖动方点改弧度。" :
    "按住拖动，松开自动闭合填色。Esc 取消。";
  if (selected.id === "turning-page") $("hint").textContent += " 翻页从右向左，书脊在画布中央。";
  render();
}
$("layers").onchange = e => { selected = svg.getElementById(e.target.value); mode = "edit"; refresh(); };
for (const id of ["edit", "redraw", "add"]) $(id).onclick = () => {
  mode = id;
  $("clean").checked = false;
  refresh();
};
for (const id of ["up", "down", "remove"]) $(id).onclick = () => {
  const before = snapshot();
  if (id === "up") selected.nextElementSibling.after(selected);
  if (id === "down") selected.previousElementSibling.before(selected);
  if (id === "remove") {
    const next = selected.previousElementSibling ?? selected.nextElementSibling;
    selected.remove();
    selected = next;
  }
  record(before);
};
$("solo").onchange = $("head").onchange = $("clean").onchange = () => render();
let colorStart;
for (const id of ["fill", "stroke"]) {
  $(id).oninput = e => {
    colorStart ??= snapshot();
    selected.setAttribute(id === "stroke" ? id : paintAttribute(), e.target.value);
    render();
  };
  $(id).onchange = () => { if (colorStart) record(colorStart); colorStart = null; };
}
const bird = RIG.elizabeth;
const palette = side ? new Set(source.match(/#[0-9a-f]{6}/gi)) :
  [bird.white, bird.light, bird.shade, bird.feet.color].map(value => "#" + value.toString(16).padStart(6, "0"));
for (const color of palette) {
  const button = document.createElement("button");
  button.title = button.ariaLabel = color;
  button.style.background = color;
  button.onclick = () => {
    const before = snapshot();
    selected.setAttribute(paintAttribute(), color);
    record(before);
  };
  $("swatches").append(button);
}

// Each source segment explicitly starts with M, L, Q or C in frame coordinates.
function handles() {
  const d = selected.getAttribute("d");
  if (/[^MLQCZ0-9.,\s-]/.test(d)) return [];
  const nodes = [];
  for (const segment of d.matchAll(/[MLQC][^MLQCZ]*/g)) {
    const points = [...segment[0].matchAll(/(-?[\d.]+)[,\s]+(-?[\d.]+)/g)];
    points.forEach(([pair, x, y], i) => nodes.push({
      x: +x, y: +y, control: i < points.length - 1,
      offset: segment.index + points[i].index, length: pair.length,
    }));
  }
  return nodes;
}
function render() {
  $("hex").textContent = selected.getAttribute(paintAttribute());
  preview(svg);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.scale(scale, scale);
  ctx.translate(-left, -top);
  if (rest && !$("solo").checked) ctx.drawImage(rest, left, top, width, height);
  else if (side) paintBook(ctx, bookLayers(svg, selected));
  if ($("clean").checked) { ctx.restore(); return; }
  ctx.strokeStyle = "#00796c";
  ctx.lineWidth = 0.45 * unit;
  ctx.stroke(new Path2D(selected.getAttribute("d")));
  const nodes = handles();
  if (mode === "edit") {
    ctx.beginPath();
    for (const [i, p] of nodes.entries()) {
      if (p.control || nodes[i - 1]?.control) ctx.lineTo(p.x, p.y);
      else ctx.moveTo(p.x, p.y);
    }
    ctx.setLineDash([unit, unit]);
    ctx.stroke();
    ctx.setLineDash([]);
    for (const p of nodes) {
      ctx.beginPath();
      ctx.fillStyle = p.control ? "#ffcc70" : "#ffffff";
      if (p.control) ctx.rect(p.x - 1.25 * unit, p.y - 1.25 * unit, 2.5 * unit, 2.5 * unit);
      else ctx.arc(p.x, p.y, 1.45 * unit, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
}

function point(e) {
  const box = canvas.getBoundingClientRect();
  const coord = (start, size, t) => Math.round((start + size * Math.max(0, Math.min(1, t))) * 10) / 10;
  return {
    x: coord(left, width, (e.clientX - box.left) / box.width),
    y: coord(top, height, (e.clientY - box.top) / box.height),
  };
}
function hitTest(p) {
  const layers = side ? bookLayers(svg, selected) : [...svg.children];
  return layers.reverse().find(layer => {
    const path = new Path2D(layer.getAttribute("d"));
    if (layer.getAttribute("fill") !== "none") return ctx.isPointInPath(path, p.x, p.y);
    ctx.lineWidth = Number(layer.getAttribute("stroke-width")) + unit;
    return ctx.isPointInStroke(path, p.x, p.y);
  });
}
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
canvas.onpointerdown = e => {
  if (drag || e.button !== 0) return;
  const p = point(e);
  const d = selected.getAttribute("d");
  if (mode === "edit") {
    const node = !$("clean").checked && handles().sort((a,b) => distance(a,p)-distance(b,p))
      .find(n => distance(n, p) < 3 * unit);
    if (!node) {
      const hit = hitTest(p);
      if (hit) { selected = hit; $("clean").checked = false; refresh(); }
      return;
    }
    drag = { before: snapshot(), node, d };
  } else {
    drag = { before: snapshot(), points: [p] };
    if (mode === "add") {
      const path = selected.cloneNode(false);
      path.setAttribute("fill", selected.getAttribute(paintAttribute()));
      path.removeAttribute("stroke");
      path.removeAttribute("stroke-width");
      let i = 1;
      while (svg.getElementById("layer-" + i)) i++;
      path.id = "layer-" + i;
      selected.after(path);
      selected = path;
    }
  }
  canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove = e => {
  if (!drag || !canvas.hasPointerCapture(e.pointerId)) return;
  const p = point(e);
  const { node, points, d } = drag;
  if (node) {
    selected.setAttribute("d", d.slice(0, node.offset) + p.x + " " + p.y + d.slice(node.offset + node.length));
  } else {
    if (distance(points.at(-1), p) < 4 * unit) return;
    points.push(p);
    if (points.length < 3) return;
    // Join the sampled midpoints with quadratic curves so the stroke stays editable.
    const mid = (a, b) => Math.round((a + b) * 5) / 10;
    const commands = points.map(({x,y}, i) => {
      const next = points[(i+1) % points.length];
      return "Q" + x + " " + y + " " + mid(x,next.x) + " " + mid(y,next.y);
    });
    const first = points[0], last = points.at(-1);
    selected.setAttribute("d", "M" + mid(first.x,last.x) + " " + mid(first.y,last.y) + " " + commands.join(" ") + " Z");
  }
  render();
};
function cancel() {
  if (!drag) return;
  svg = parse(drag.before.art);
  selected = svg.getElementById(drag.before.id);
  drag = null;
  refresh();
}
canvas.onpointercancel = cancel;
canvas.onpointerup = e => {
  if (!drag || !canvas.hasPointerCapture(e.pointerId)) return;
  if (drag.points?.length < 3) return cancel();
  const { before } = drag;
  drag = null;
  mode = "edit";
  record(before);
};
$("copy").onclick = async () => {
  await navigator.clipboard.writeText(code());
  $("status").textContent = "代码已复制";
};
$("save").onclick = async () => {
  const filename = name + ".ts";
  const blob = new Blob([code()], {type: "text/plain"});
  if (window.showSaveFilePicker) {
    try {
      const file = await window.showSaveFilePicker({ suggestedName: filename, types: [{description: "TypeScript", accept: {"text/plain":[".ts"]}}] });
      const writer = await file.createWritable();
      await writer.write(blob);
      await writer.close();
      $("status").textContent = "已保存 " + file.name;
      return;
    } catch (error) {
      if (error.name === "AbortError") return;
    }
  }
  const link = document.createElement("a");
  link.download = filename;
  link.href = URL.createObjectURL(blob);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
};
refresh();
document.documentElement.dataset.ready = "true";

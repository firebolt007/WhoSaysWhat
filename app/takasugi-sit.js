import { Application } from "pixi.js";
import { RIG } from "./src/chibi/draw";
import { takasugiSit } from "./src/chibi/seated";
import { bookPreview, bookLabels, bookLayers, paintBook } from "./book-preview";
import bookSource from "./src/chibi/reading-book.svg?raw";
import bodySource from "./src/chibi/takasugi-sit.svg?raw";

const $ = id => document.getElementById(id);
const book = new URLSearchParams(location.search).get("art") === "book";
const name = book ? "reading-book" : "takasugi-sit";
const source = book ? bookSource : bodySource;
const app = new Application();
await app.init({ width: 1000, height: 900, backgroundAlpha: 0, antialias: true, autoStart: false });
app.stage.scale.set(5);
let preview;
if (book) {
  document.title = document.querySelector("h1").textContent = "读书 · 书本绘图";
  $("switch").href = location.pathname;
  $("switch").textContent = "编辑坐姿";
  $("head").parentElement.hidden = true;
  $("solo").parentElement.hidden = false;
  $("palette").textContent = "书本配色";
  $("layers").size = 7;
  $("title").textContent = "书本图层";
  $("layers").setAttribute("aria-label", "书本图层");
  $("file").textContent = "app/src/chibi/" + name + ".svg";
  $("note").textContent = "书本由所有角色共用。选中「翻动的书页」时，画布将它放到最上层，右边仍按实际顺序翻页。";
  preview = bookPreview(app);
} else {
  const { parts } = takasugiSit({ base: "elizabeth", outfit: "takasugi", color: "#62537e" });
  const art = parts.body.getChildByLabel("sitting-body");
  app.stage.addChild(parts.view);
  $("stage").prepend(app.canvas);
  preview = svg => {
    parts.head.visible = $("head").checked;
    art.clear().svg(svg);
    app.render();
  };
}
const canvas = $("overlay");
const ctx = canvas.getContext("2d");
const labels = book ? bookLabels : {
  body: "身体", "body-light": "身体亮面", "body-shadow": "身体阴影",
  "support-shadow": "支撑翅阴影", "support-wing": "支撑翅",
  "folded-leg": "横折的左侧衣褶", "folded-shadow": "横折阴影", "folded-light": "横折亮面",
  "folded-foot": "中间蹼足", "raised-knee": "右侧膝盖", "raised-shadow": "膝盖阴影",
  "raised-light": "膝盖亮面", "raised-foot": "右侧蹼足",
  wing: "搭膝的翅膀", "wing-shadow": "搭膝翅阴影", "wing-light": "搭膝翅亮面",
};
const key = name + ".draft";
const draft = JSON.parse(localStorage.getItem(key) || "null");
const parse = text => new DOMParser().parseFromString(text, "image/svg+xml").documentElement;
let svg = parse(draft?.source === source ? draft.art : source);
if (draft?.source === source && draft.art !== source) $("status").textContent = "已恢复浏览器草稿";
const { x: left, y: top, width, height } = svg.viewBox.baseVal;
const scale = canvas.width / width;
const unit = 5 / scale;
let selected = svg.querySelector(book ? "#right-cover" : "#folded-leg") ?? svg.lastElementChild;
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
const palette = book ? new Set(source.match(/#[0-9a-f]{6}/gi)) :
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
  if (book) paintBook(ctx, bookLayers(svg, selected));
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
  const layers = book ? bookLayers(svg, selected) : [...svg.children];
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
  await navigator.clipboard.writeText(serialize());
  $("status").textContent = "SVG 已复制";
};
$("save").onclick = async () => {
  const filename = name + ".svg";
  const blob = new Blob([serialize()], {type: "image/svg+xml"});
  if (window.showSaveFilePicker) {
    try {
      const file = await window.showSaveFilePicker({ suggestedName: filename, types: [{description: "SVG", accept: {"image/svg+xml":[".svg"]}}] });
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

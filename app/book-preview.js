import { bookreading } from "./src/chibi/seated";

const $ = id => document.getElementById(id);

export const bookLabels = {
  back: "封底", paper: "纸张", "paper-top": "上层书页", "turning-page": "翻动的书页",
  "left-cover": "左封面", "right-cover": "右封面", "left-trim": "左边框", "right-trim": "右边框",
  label: "题签", title: "题签上行", subtitle: "题签下行", seal: "印章", spine: "书脊", ribbon: "书签",
};

// Keep the working surface still while showing the real reading animation beside it.
export function bookPreview(app) {
  $("preview").hidden = false;
  $("reader").append(app.canvas);
  const reachStart = 0.79;
  const duration = 12000 * (1 - reachStart);
  let drawing, current, version, frame;
  function show() {
    // Scrub just the reach and turn at the end of the 12-second loop.
    const progress = reachStart + (1 - reachStart) * Number($("progress").value) / 100;
    drawing.animate({ phase: "loop", progress });
    app.render();
  }
  function update(svg) {
    const outfit = $("character").value;
    const next = outfit + svg.innerHTML;
    if (version === next) return;
    current = svg;
    version = next;
    drawing?.parts.view.destroy({ children: true });
    const base = outfit === "stick" ? "stick" : "elizabeth";
    drawing = bookreading({ base, outfit, color: "#427782" }, svg);
    app.stage.addChild(drawing.parts.view);
    show();
  }
  function stop() {
    cancelAnimationFrame(frame);
    frame = undefined;
    $("play").textContent = "翻页";
  }
  $("character").onchange = () => update(current);
  $("progress").oninput = () => { stop(); show(); };
  $("play").onclick = () => {
    if (frame !== undefined) return stop();
    $("play").textContent = "暂停";
    const start = performance.now() - (Number($("progress").value) % 100) * duration / 100;
    const tick = time => {
      $("progress").value = (time - start) * 100 / duration;
      show();
      if (Number($("progress").value) === 100) stop();
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  };
  return update;
}

// The animated sheet lies under the covers. Bring it to the front for editing.
export function bookLayers(svg, selected) {
  if ($("solo").checked) return [selected];
  const layers = [...svg.children].filter(layer => layer.id !== "turning-page");
  if (selected.id === "turning-page") layers.push(selected);
  return layers;
}

export function paintBook(ctx, layers) {
  for (const layer of layers) {
    const path = new Path2D(layer.getAttribute("d"));
    if (layer.getAttribute("fill") !== "none") {
      ctx.fillStyle = layer.getAttribute("fill");
      ctx.fill(path);
    }
    if (layer.hasAttribute("stroke")) {
      ctx.strokeStyle = layer.getAttribute("stroke");
      ctx.lineWidth = Number(layer.getAttribute("stroke-width"));
      ctx.stroke(path);
    }
  }
}

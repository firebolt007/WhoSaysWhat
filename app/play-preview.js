import { fromSvg } from "./art-source";
import { scrubber } from "./book-preview";
import { Container, Graphics } from "pixi.js";
import tableSvg from "./src/home/scenery/zataku.svg?raw";
import { letterwriting, TABLE_EDGE } from "./src/chibi/letterwriting";
import { musicplaying } from "./src/chibi/musicplaying";

const $ = id => document.getElementById(id);

export const shamisenLabels = {
  tail: "尾绳", "body-side": "琴身侧面", "body-rim": "琴身木框", skin: "琴皮", "skin-shade": "琴皮阴影",
  cover: "琴身布套", "cover-trim": "布套金边", "peg-back": "下方琴轸", "peg-one": "上方琴轸一", "peg-two": "上方琴轸二",
  neck: "琴杆", "neck-light": "琴杆亮面", headstock: "琴头", "headstock-light": "琴头亮面", strings: "琴弦", bridge: "琴码",
};
export const wingLabels = {
  pick: "拨子", "pick-light": "拨子亮面",
  "pluck-shadow": "拨弦翅阴影", pluck: "拨弦翅", "pluck-light": "拨弦翅亮面",
  "fret-shadow": "按弦翅阴影", fret: "按弦翅", "fret-light": "按弦翅亮面",
};

export const letterLabels = {
  "ink-shadow": "砚台影子", "ink-stone": "砚台", "ink-pool": "墨池", "paper-shadow": "信纸影子", paper: "信纸",
  column: "一行字", "roll-shade": "纸卷阴影", roll: "纸卷", "roll-tie": "纸卷红绳",
  "hold-shadow": "按纸翅阴影", hold: "按纸翅", "hold-light": "按纸翅亮面",
  "write-shadow": "执笔翅阴影", "brush-tip": "笔尖", "brush-collar": "笔箍", brush: "笔杆",
  write: "执笔翅", "write-light": "执笔翅亮面",
};

const look = outfit => ({ base: "elizabeth", outfit, color: "#62537e" });

/** The editor's choices: how to build a figure from the art being edited. */
export const music = {
  title: "弹奏预览", play: "弹奏", duration: 4000, characters: ["takasugi"],
  build(outfit, shamisen, wings) {
    const { parts, animate } = musicplaying(look(outfit), shamisen, wings);
    return { view: parts.view, animate };
  },
};
export const letter = {
  title: "写信预览", play: "写信", duration: 6000, characters: ["katsura", "takasugi"],
  build(outfit, art) {
    const { parts, desk, animate } = letterwriting(look(outfit), art);
    // The left seat at the low table, at its size in the wide room.
    const table = new Graphics().svg(tableSvg);
    table.scale.set(370 / 400, 86 / 120);
    table.position.set(100 - 370 * 0.3, TABLE_EDGE);
    const view = new Container();
    view.addChild(parts.view, table, desk.art);
    return { view, animate };
  },
};

/** Play the loop at the side. `arts` puts the edited art in its place among the others. */
export function playPreview(app, { title, play, duration, characters, build }, arts, underlay) {
  $("preview").hidden = false;
  for (const option of [...$("character").options]) if (!characters.includes(option.value)) option.remove();
  $("character").value = characters[0];
  $("character").hidden = characters.length < 2;
  $("preview").querySelector("strong").textContent = title;
  $("reader").append(app.canvas);
  // The resting pose, in the art's own coordinates, to draw over.
  const rest = document.createElement("canvas");
  rest.width = app.canvas.width;
  rest.height = app.canvas.height;
  let drawing, current, version;
  const show = scrubber({
    label: play, duration, loop: true,
    show(progress) {
      drawing.animate({ phase: "loop", progress: progress % 1 });
      app.render();
    },
  });
  function update(svg) {
    const next = $("character").value + svg.innerHTML;
    if (version === next) return;
    current = svg;
    version = next;
    drawing?.view.destroy({ children: true });
    drawing = build($("character").value, ...arts(fromSvg(svg)));
    app.stage.addChild(drawing.view);
    drawing.animate(undefined);
    app.render();
    const picture = rest.getContext("2d");
    picture.clearRect(0, 0, rest.width, rest.height);
    picture.drawImage(app.canvas, 0, 0);
    show();
  }
  return { update, rest: underlay ? rest : undefined, redraw: () => update(current) };
}

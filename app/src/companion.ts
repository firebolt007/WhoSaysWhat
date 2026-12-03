import { element } from "./dom";
import type { Emotion } from "./types";

// Reusing the existing widget's Cubism 2 renderer, without changing its vendor
// files. Each iframe owns its WebGL context, globals, animation loop and cleanup.
const sample =
  "https://cdn.jsdelivr.net/gh/guansss/pixi-live2d-display@31317b37d5e22955a44d5b11f37f421e94a11269/test/assets/shizuku/shizuku.model.json";

export class Live2DView {
  readonly host = element("div", "live2d-view");
  private frame = element("iframe");
  private status = element("span", "model-status", "正在召唤…");
  private emotion: Emotion = "none";
  private ready = false;
  private timer: ReturnType<typeof setTimeout>;
  private onMessage = (event: MessageEvent) => {
    if (
      event.source !== this.frame.contentWindow ||
      event.origin !== location.origin
    )
      return;
    if (event.data?.type === "reader-model:ready") {
      this.ready = true;
      clearTimeout(this.timer);
      this.status.hidden = true;
      this.setEmotion(this.emotion);
    }
    if (event.data?.type === "reader-model:error")
      this.status.textContent = "模型未加载，可重试召唤";
  };

  constructor(name: string) {
    this.frame.title = `${name} · Live2D 临时模型 Shizuku`;
    this.frame.setAttribute("aria-hidden", "true");
    this.frame.tabIndex = -1;
    const runtime = new URL("./live2d/", document.baseURI).href;
    // Only fixed, trusted URLs/code enter srcdoc. Reader text never does.
    this.frame.srcdoc = `<!doctype html><html><head><style>html,body{margin:0;width:100%;height:100%;overflow:hidden}canvas{width:100%;height:100%;object-fit:contain}</style></head><body><canvas id="live2d" width="600" height="600"></canvas><script src="${runtime}live2d.min.js"></script><script type="module">
      const origin = ${JSON.stringify(location.origin)};
      const send = type => parent.postMessage({type}, origin);
      let renderer, current = 'none';
      const expressions = {happy:'f04',sad:'f02',angry:'f03',calm:'f01',none:'f01'};
      function apply() {
        const model = renderer?.live2DMgr.getModel();
        const name = expressions[current];
        if (model?.expressions?.[name]) model.setExpression(name);
      }
      addEventListener('message', event => {
        if (event.source !== parent || event.origin !== origin || event.data?.type !== 'reader-model:emotion') return;
        if (Object.hasOwn(expressions,event.data.emotion)) {current=event.data.emotion;apply();}
      });
      try {
        const {default:Renderer} = await import(${JSON.stringify(runtime + "chunk/index.js")});
        const response = await fetch(${JSON.stringify(sample)});
        if (!response.ok) throw Error('Model unavailable');
        const settings = await response.json();
        // This iteration is silent: do not autoplay sample audio.
        for (const group of Object.values(settings.motions ?? {})) for (const motion of group) delete motion.sound;
        renderer = new Renderer();
        await renderer.init('live2d', ${JSON.stringify(sample)}, settings);
        if (!renderer.gl) throw Error('WebGL unavailable');
        const check = setInterval(() => {
          const model = renderer.live2DMgr.getModel();
          if (model?.initialized && ['f01','f02','f03','f04'].every(name => model.expressions?.[name])) {clearInterval(check);apply();send('reader-model:ready');}
        },100);
        addEventListener('pagehide', () => {clearInterval(check);renderer.destroy();});
      } catch { send('reader-model:error'); }
    </script></body></html>`;
    this.host.append(this.frame, this.status);
    window.addEventListener("message", this.onMessage);
    this.timer = setTimeout(() => {
      this.status.textContent = "模型加载较慢，请检查网络或重试召唤";
    }, 20000);
  }
  setEmotion(emotion: Emotion) {
    this.emotion = emotion;
    if (this.ready)
      this.frame.contentWindow?.postMessage(
        { type: "reader-model:emotion", emotion },
        location.origin,
      );
  }
  destroy() {
    clearTimeout(this.timer);
    window.removeEventListener("message", this.onMessage);
    this.frame.remove();
    this.host.remove();
  }
}

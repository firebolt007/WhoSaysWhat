import {
  cp,
  mkdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";

const source = new URL(
  "../live2d-widget/dist/",
  import.meta.url,
);
const destination = new URL(
  "../app/public/live2d/",
  import.meta.url,
);

// Read and validate before replacing generated files.
const loader = await readFile(
  new URL("autoload.js", source),
  "utf8",
);
const pathSetting = /^const live2d_path = .*;$/m;

if (!pathSetting.test(loader)) {
  throw new Error(
    "Unrecognized Live2D loader: check its live2d_path setting.",
  );
}

await rm(destination, { recursive: true, force: true });
await mkdir(destination, { recursive: true });
await cp(source, destination, { recursive: true });

await cp(
  new URL("../live2d-widget/LICENSE", import.meta.url),
  new URL("LICENSE", destination),
);

await cp(
  new URL("../live2d-widget/licenses/", import.meta.url),
  new URL("licenses/", destination),
  { recursive: true },
);
await cp(
  new URL("../live2d-widget/THIRD_PARTY_NOTICES.md", import.meta.url),
  new URL("THIRD_PARTY_NOTICES.md", destination),
);

// Website-owned model entries; the fork's original Live2D list is preserved.
const tipsFile = new URL("waifu-tips.json", destination);
const tips = JSON.parse(await readFile(tipsFile, "utf8"));
const customModels = JSON.parse(await readFile(
  new URL("../app/config/widget-models.json", import.meta.url), "utf8",
));
tips.models.push(...customModels);
await writeFile(tipsFile, JSON.stringify(tips, null, 2) + "\n");

await writeFile(
  new URL("autoload.js", destination),
  loader.replace(
    pathSetting,
    'const live2d_path = new URL("./", document.currentScript.src).href;',
  ),
);

console.log("Prepared Live2D website assets.");

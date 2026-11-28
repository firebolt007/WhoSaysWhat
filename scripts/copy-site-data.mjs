import { copyFile, mkdir, readdir } from "node:fs/promises";
import { join } from "node:path";

const source = "data/dataset_v3";
const destination = "dist/data";

await mkdir(join(destination, "episodes"), { recursive: true });
await copyFile(join(source, "manifest.json"), join(destination, "manifest.json"));

const episodes = await readdir(join(source, "episodes"), { withFileTypes: true });
await Promise.all(
  episodes
    .filter((entry) => entry.isDirectory())
    .map(async (entry) => {
      const target = join(destination, "episodes", entry.name);
      await mkdir(target, { recursive: true });
      await copyFile(
        join(source, "episodes", entry.name, "lines.jsonl"),
        join(target, "lines.jsonl"),
      );
    }),
);

console.log(`Copied ${episodes.length} episode exports to ${destination}.`);

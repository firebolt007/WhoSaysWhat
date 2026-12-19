import { cp } from "node:fs/promises";

const source = "data/views/web";
const destination = "dist/data";

await cp(source, destination, { recursive: true });
console.log(`Copied website data views from ${source} to ${destination}.`);

/// <reference types="node" />
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

// Serve the existing generated view read-only during development. Production
// already copies this view to dist/data via scripts/copy-site-data.mjs.
export function siteData(): Plugin {
  const directory = fileURLToPath(
    new URL("../data/views/web/", import.meta.url),
  );
  return {
    name: "reader-site-data",
    // Test traces contain HTML; they must not trigger Vite's page reloads.
    config: () => ({ server: { watch: { ignored: ["**/.test-results/**"] } } }),
    configureServer(server) {
      server.middlewares.use("/data", async (request, response, next) => {
        try {
          const path = resolve(
            directory,
            "." + decodeURIComponent((request.url ?? "/").split("?")[0]),
          );
          if (
            !path.startsWith(
              directory.endsWith(sep) ? directory : directory + sep,
            )
          ) {
            response.statusCode = 403;
            response.end();
            return;
          }
          if (!(await stat(path)).isFile()) {
            next();
            return;
          }
          response.setHeader(
            "Content-Type",
            path.endsWith(".jsonl")
              ? "application/x-ndjson; charset=utf-8"
              : "application/json; charset=utf-8",
          );
          const stream = createReadStream(path);
          stream.on("error", () => {
            response.destroy();
          });
          stream.pipe(response);
        } catch {
          next();
        }
      });
    },
  };
}

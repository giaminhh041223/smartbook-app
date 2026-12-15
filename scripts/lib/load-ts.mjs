// Loads TypeScript modules from src/ for plain-node tests, without a bundler or a
// running server. Relative and "@/" imports are loaded from source; "overrides" replace
// any specifier (for example "@/lib/db" or "./holds"); bare imports come from node_modules.
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const nodeRequire = createRequire(path.join(root, "package.json"));

function resolveSource(specifier, from) {
  const base = specifier.startsWith("@/")
    ? path.join(root, "src", specifier.slice(2))
    : path.resolve(path.dirname(from), specifier);
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")]) {
    if (existsSync(candidate) && /\.tsx?$/.test(candidate)) return candidate;
  }
  throw new Error(`Cannot resolve ${specifier} from ${path.relative(root, from)}`);
}

export function createLoader({ overrides = {}, env = {} } = {}) {
  const cache = new Map();

  function load(file) {
    const absolute = path.isAbsolute(file) ? file : path.join(root, file);
    if (cache.has(absolute)) return cache.get(absolute).exports;
    const { outputText } = ts.transpileModule(readFileSync(absolute, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
      },
    });
    const moduleRecord = { exports: {} };
    cache.set(absolute, moduleRecord);
    const require = (specifier) => {
      if (Object.hasOwn(overrides, specifier)) return overrides[specifier];
      if (specifier === "server-only") return {};
      if (specifier.startsWith(".") || specifier.startsWith("@/")) {
        return load(resolveSource(specifier, absolute));
      }
      return nodeRequire(specifier);
    };
    runInNewContext(
      outputText,
      {
        module: moduleRecord,
        exports: moduleRecord.exports,
        require,
        console,
        process: { env: { NODE_ENV: "test", ...env } },
        setTimeout,
        clearTimeout,
        URL,
        URLSearchParams,
        Date,
        Promise,
        Response,
        Request,
        Headers,
        Buffer,
        TextEncoder,
        TextDecoder,
        AbortSignal,
        crypto: globalThis.crypto,
      },
      { filename: absolute },
    );
    return moduleRecord.exports;
  }

  return { load };
}

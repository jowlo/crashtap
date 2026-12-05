import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { build } from "esbuild";

const output = new URL("../dist/", import.meta.url);

try {
  // Never leave legacy static medical pages in a dynamic deployment.
  await rm(output, { recursive: true, force: true });
  await mkdir(output, { recursive: true });
  for (const path of ["assets", "robots.txt", "_headers"]) {
    await cp(
      new URL(`../src/static/${path}`, import.meta.url),
      new URL(path, output),
      { recursive: true },
    );
  }
  for (const file of ["icon.svg", "icon-text-path.svg"]) {
    await cp(
      new URL(`../graphics/${file}`, import.meta.url),
      new URL(`assets/${file}`, output),
    );
  }
  await cp(
    new URL("../LICENSE", import.meta.url),
    new URL("assets/crashtap-LICENSE.txt", output),
  );
  const icon = await readFile(
    new URL("../graphics/icon.svg", import.meta.url),
    "utf8",
  );
  await writeFile(
    new URL("assets/favicon.svg", output),
    icon.replace("<svg ", '<svg fill="#d45757" '),
  );
  await build({
    entryPoints: [
      new URL("../src/browser/crypto.js", import.meta.url).pathname,
    ],
    outfile: new URL("assets/profile-crypto.js", output).pathname,
    bundle: true,
    format: "iife",
    globalName: "CrashTapCrypto",
    platform: "browser",
    target: "es2020",
    minify: true,
    banner: {
      js: "/*! CrashTap original code: SPDX-License-Identifier: GPL-3.0-only; https://www.gnu.org/licenses/gpl-3.0.html */",
    },
  });
  await build({
    entryPoints: [new URL("../lib/units.js", import.meta.url).pathname],
    outfile: new URL("assets/profile-units.js", output).pathname,
    bundle: true,
    format: "iife",
    globalName: "CrashTapUnits",
    platform: "browser",
    target: "es2020",
    minify: true,
    banner: {
      js: "/*! CrashTap original code: SPDX-License-Identifier: GPL-3.0-only; https://www.gnu.org/licenses/gpl-3.0.html */",
    },
  });
  await build({
    entryPoints: [
      new URL("../src/browser/display-units.js", import.meta.url).pathname,
    ],
    outfile: new URL("assets/display-units.js", output).pathname,
    bundle: true,
    platform: "browser",
    target: "es2020",
    minify: true,
    banner: {
      js: "/*! CrashTap original code: SPDX-License-Identifier: GPL-3.0-only; https://www.gnu.org/licenses/gpl-3.0.html */",
    },
  });
  await build({
    entryPoints: [
      new URL("../src/browser/read-profile.js", import.meta.url).pathname,
    ],
    outfile: new URL("assets/read-profile.js", output).pathname,
    bundle: true,
    platform: "browser",
    target: "es2020",
    minify: true,
    banner: {
      js: "/*! CrashTap original code: SPDX-License-Identifier: GPL-3.0-only; https://www.gnu.org/licenses/gpl-3.0.html */",
    },
  });
  await cp(
    new URL("../node_modules/qrcode-generator/dist/qrcode.js", import.meta.url),
    new URL("assets/qrcode.js", output),
  );
} catch (error) {
  await rm(output, { recursive: true, force: true });
  console.error(
    `Asset build failed; no deployable output retained (${error.code ?? error.name}).`,
  );
  process.exitCode = 1;
}

import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";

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
      new URL(`../${file}`, import.meta.url),
      new URL(`assets/${file}`, output),
    );
  }
  const icon = await readFile(new URL("../icon.svg", import.meta.url), "utf8");
  await writeFile(
    new URL("assets/favicon.svg", output),
    icon.replace("<svg ", '<svg fill="#d45757" '),
  );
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

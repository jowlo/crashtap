import { parseArgs } from "node:util";
import { origin } from "../lib/riders.js";
import { verifySite } from "../lib/verify.js";

try {
  const { values } = parseArgs({
    options: {
      "base-url": { type: "string" },
      tag: { type: "string" },
      local: { type: "boolean" },
      "removed-tag": { type: "string" },
    },
  });
  const base = origin(
    values["base-url"] ??
      process.env.CRASHTAP_BASE_URL ??
      process.env.CYCLESOS_BASE_URL,
    { local: values.local },
  );
  if (!values.tag)
    throw new Error("Supply --tag TAG_TOKEN from the public URL.");
  await verifySite(base, values.tag, {
    removedToken: values["removed-tag"],
  });
  console.log(
    "Verified: clean live URL, rider-specific tag writer, response headers, cache policy, static assets, generic 404s and crawler exclusion.",
  );
} catch (error) {
  console.error(`Verification failed: ${error.message}`);
  process.exitCode = 1;
}

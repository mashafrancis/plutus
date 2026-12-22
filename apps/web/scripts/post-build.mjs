import fs from "node:fs/promises";
import path from "node:path";

const outputDir = path.resolve(process.cwd(), ".output");
const serverDir = path.join(outputDir, "server");
const wranglerJsonPath = path.join(serverDir, "wrangler.json");

async function fileExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function isCloudflareModuleBuild() {
  if (await fileExists(wranglerJsonPath)) {
    return true;
  }
  const nitroJsonPath = path.join(outputDir, "nitro.json");
  if (await fileExists(nitroJsonPath)) {
    const nitroJson = JSON.parse(await fs.readFile(nitroJsonPath, "utf8"));
    return nitroJson.preset?.includes("cloudflare");
  }
  return false;
}

async function patchCloudflareRuntime() {
  const runtimeFile = path.join(serverDir, "_runtime.mjs");
  const pattern = /createRequire\(import\.meta\.url\)/g;
  const replacement = 'createRequire(import.meta.url || "file:///")';

  let source;
  try {
    source = await fs.readFile(runtimeFile, "utf8");
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      console.info("[post-build] No _runtime.mjs file found, skipping patch.");
      return;
    }
    throw error;
  }

  if (!pattern.test(source)) {
    console.info("[post-build] No createRequire(import.meta.url) pattern found.");
    return;
  }

  const nextSource = source.replace(pattern, replacement);
  await fs.writeFile(runtimeFile, nextSource, "utf8");
  console.info("[post-build] Applied createRequire guard for Cloudflare Workers.");
}

async function copyNodeObservabilityFiles() {
  const files = ["instrument.server.mjs", "observability.node.mjs"];
  for (const file of files) {
    const srcPath = path.resolve(process.cwd(), file);
    const destPath = path.join(serverDir, file);
    try {
      await fs.copyFile(srcPath, destPath);
      console.info(`[post-build] Copied ${file} to .output/server/`);
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
        console.warn(`[post-build] Source file ${file} not found, skipping.`);
      } else {
        throw error;
      }
    }
  }
}

async function main() {
  const isCloudflare = await isCloudflareModuleBuild();
  console.info(`[post-build] Detected build target: ${isCloudflare ? "cloudflare-module" : "node-server"}`);

  if (isCloudflare) {
    await patchCloudflareRuntime();
  } else {
    await copyNodeObservabilityFiles();
  }

  console.info("[post-build] Done.");
}

main().catch((error) => {
  console.error("[post-build] Error:", error);
  process.exit(1);
});

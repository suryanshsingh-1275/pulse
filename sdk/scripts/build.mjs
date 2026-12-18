import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

fs.rmSync("dist", { recursive: true, force: true });
fs.rmSync("dist-cjs", { recursive: true, force: true });

execSync("npx tsc -p tsconfig.json", { stdio: "inherit" });
execSync("npx tsc -p tsconfig.cjs.json", { stdio: "inherit" });

for (const file of fs.readdirSync("dist-cjs")) {
  const src = path.join("dist-cjs", file);
  if (file.endsWith(".js")) {
    const dest = path.join("dist", file.replace(/\.js$/, ".cjs"));
    let content = fs.readFileSync(src, "utf8");
    // Rewrite relative .js requires in CJS output to .cjs so require("./index.cjs") resolves
    content = content.replace(/require\((["'])(\.[^"']+)\.js\1\)/g, 'require($1$2.cjs$1)');
    fs.writeFileSync(dest, content, "utf8");
  } else if (file.endsWith(".d.ts")) {
    const dest = path.join("dist", file.replace(/\.d\.ts$/, ".d.cts"));
    fs.copyFileSync(src, dest);
  }
}

fs.rmSync("dist-cjs", { recursive: true, force: true });

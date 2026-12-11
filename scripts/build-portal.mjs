import { cp, mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const output = path.join(root, "public");
const rootFiles = [
  "index.html",
  "captcha.js",
  "design-system.css",
  "consultation-standard.css",
  "module-auth-guard.js",
  "portal-menu-branding.js",
  "portal-admin.js",
  "portal-catalog-admin.js",
  "portal-auth-critical.css",
  "portal-login-reference.css",
  "portal-auth.js",
  "portal-modern.css",
  "portal-watermark.css",
  "portal-runtime.js",
  "portal-idle-lock.js",
  "portal-entry-state.js",
  "portal-access-policy.js",
  "shared-runtime.js",
  "responsive-workspace.css",
  "responsive-navigation.js",
  "suggestion-lists.js",
  "supabase-config.js",
];

await rm(output, { recursive: true, force: true });
await mkdir(path.join(output, "modules"), { recursive: true });

await Promise.all(rootFiles.map((file) => cp(path.join(root, file), path.join(output, file))));
await Promise.all([
  cp(path.join(root, "modules", "logo-municipal.png"), path.join(output, "modules", "logo-municipal.png")),
  cp(path.join(root, "assets"), path.join(output, "assets"), { recursive: true }),
  cp(path.join(root, "modules", "logo-educacao-uberaba.png"), path.join(output, "modules", "logo-educacao-uberaba.png")),
  cp(path.join(root, "modules", "monitor"), path.join(output, "modules", "monitor"), { recursive: true }),
  cp(path.join(root, "modules", "inteligencia"), path.join(output, "modules", "inteligencia"), { recursive: true }),
  cp(path.join(root, "modules", "tecnoinventario"), path.join(output, "modules", "tecnoinventario"), { recursive: true }),
]);

const moduleFiles = await readdir(path.join(root, "modules"), { withFileTypes: true });
await Promise.all(
  moduleFiles
    .filter((entry) => entry.isFile() && entry.name.endsWith(".css"))
    .map((entry) => cp(path.join(root, "modules", entry.name), path.join(output, "modules", entry.name))),
);

console.log("Portal estático preparado em public/.");

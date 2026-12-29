// Publishes the site to GitHub Pages: builds it for its public address and pushes the result to the gh-pages branch,
// which GitHub serves. The branch holds built files only and is replaced on every run.
//
// Usage: node deploy.mjs          a draft copy: a notice on every page that the details are examples, and search
//                                 engines asked to leave it out
//        LIVE=1 node deploy.mjs   the real site: no notice, search engines allowed
//
// The address is worked out from the git remote "origin": github.com/owner/name is served at owner.github.io/name.
// Set SITE_URL to publish for another address, such as your own domain.
// It builds from the files as they are in this folder, whether or not they are committed.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const git = (args, cwd = root) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

const remote = git(["remote", "get-url", "origin"]);
const m = /github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/.exec(remote);
if (!m && !process.env.SITE_URL) throw new Error('Set SITE_URL: the git remote "origin" is not a GitHub address.');
const url = (process.env.SITE_URL || `https://${m[1].toLowerCase()}.github.io/${m[2]}`).replace(/\/$/, "");
const live = !!process.env.LIVE;

if (live) {
  const { brand } = (await import("./site.config.mjs")).default;
  if (/example\./.test(brand.url + " " + brand.email)) throw new Error("site.config.mjs still has example contact details. Replace the PLACEHOLDER values before publishing the real site.");
}

const commit = git(["rev-parse", "--short", "HEAD"]);
const changed = git(["status", "--porcelain"]) !== "";
const out = fs.mkdtempSync(path.join(os.tmpdir(), "site-deploy-"));
try {
  execFileSync(process.execPath, ["tests/colour.test.js"], { cwd: root, stdio: "inherit" });
  const env = { ...process.env, OUT: out, SITE_URL: url };
  delete env.PREVIEW;
  if (live) delete env.DRAFT; else env.DRAFT = "1";
  execFileSync(process.execPath, ["build.mjs"], { cwd: root, stdio: "inherit", env });
  fs.rmSync(path.join(out, ".htaccess"), { force: true });   // for other web hosts; GitHub Pages does not read it
  fs.writeFileSync(path.join(out, ".nojekyll"), "");          // tells GitHub Pages to serve the files as they are
  git(["init", "-q", "-b", "gh-pages"], out);
  for (const key of ["user.name", "user.email"]) {
    let value = "";
    try { value = git(["config", key]); } catch (e) {}
    if (value) git(["config", key, value], out);
  }
  git(["add", "-A"], out);
  git(["commit", "-q", "-m", `Built site (${live ? "live" : "draft copy"}) from main ${commit}${changed ? " plus uncommitted changes" : ""}`], out);
  execFileSync("git", ["push", "--force", remote, "gh-pages"], { cwd: out, stdio: "inherit" });
  console.log(`Published to ${url}/ as ${live ? "the live site" : "a draft copy"}. It can take a minute or two to show.`);
} finally {
  fs.rmSync(out, { recursive: true, force: true });
}

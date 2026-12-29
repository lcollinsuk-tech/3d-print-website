// Publishes the site to GitHub Pages: builds it for its public address and pushes the built files to the gh-pages
// branch, which GitHub serves.
//
// Usage: node deploy.mjs
//
// What it publishes follows "launched" in site.config.mjs:
//   launched: false   a draft copy at the repository's github.io address. Every page says the details are examples,
//                     and search engines are asked to leave it out.
//   launched: true    the real site at the address in brand.url. It refuses while example details remain.
//                     If that address is your own domain, the domain must already point at GitHub Pages.
// The address comes from those two places only, whatever is set in the window this runs in.
//
// It builds from the files as they are in this folder, whether or not they are committed. Each run replaces the
// gh-pages branch, but GitHub can still serve an earlier build to anyone who has its id, so treat whatever has been
// published as public for good.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import config from "./site.config.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));
const git = (args, cwd = root) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
const quiet = (args, cwd) => { try { return git(args, cwd); } catch (e) { return ""; } };
const stop = (message) => { console.error(message); process.exit(1); };

const remote = quiet(["config", "--get", "remote.origin.url"]);
const m = /^(?:https:\/\/(?:[^@/]+@)?|git@|ssh:\/\/git@)github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/.exec(remote);
if (!m) stop('The git remote "origin" is not a GitHub repository, so there is no GitHub Pages site to publish to.');
const [, owner, name] = m;
const live = config.launched === true;

// Launching: stop while anything a visitor would read is still an example.
if (live) {
  const marked = fs.readFileSync(path.join(root, "site.config.mjs"), "utf8").split(/\r?\n/)
    .map((line, i) => [i + 1, line]).filter(([, line]) => /PLACEHOLDER/.test(line) && !/Values marked PLACEHOLDER/.test(line));
  const why = [];
  if (marked.length) why.push(`${marked.length} lines of site.config.mjs are still marked PLACEHOLDER (lines ${marked.slice(0, 10).map(([n]) => n).join(", ")}${marked.length > 10 ? " and more" : ""}). Put the real value in each, then delete the word.`);
  if (/^Your Studio 3D/.test(config.brand.name) || /^Your Studio 3D/.test(config.brand.legalName)) why.push("brand.name or brand.legalName is still the example name.");
  if (/example\./.test(config.brand.url + " " + config.brand.email)) why.push("brand.url or brand.email is still an example address.");
  if (why.length) stop("Not published: launched is true in site.config.mjs, but\n  - " + why.join("\n  - "));
}

const address = (live ? config.brand.url : `https://${owner.toLowerCase()}.github.io/${name}`).replace(/\/$/, "");
const host = new URL(address).hostname;
const branch = quiet(["rev-parse", "--abbrev-ref", "HEAD"]) || "this folder";
const commit = quiet(["rev-parse", "--short", "HEAD"]);
const changed = git(["status", "--porcelain"]) !== "";

const out = fs.mkdtempSync(path.join(os.tmpdir(), "site-deploy-"));
let failure = "";
try {
  execFileSync(process.execPath, ["tests/colour.test.js"], { cwd: root, stdio: "inherit" });
  // The build's settings come from here only, whatever is set in the window this runs in.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(preview|draft|out|site_url)$/i.test(key)));
  Object.assign(env, { OUT: out, SITE_URL: address }, live ? {} : { DRAFT: "1" });
  execFileSync(process.execPath, ["build.mjs"], { cwd: root, stdio: "inherit", env });
  if (live) for (const page of ["privacy.html", "terms.html"]) {
    if (fs.readFileSync(path.join(out, page), "utf8").includes("<strong>Draft.</strong>")) throw new Error(`Not published: ${page} is still the built-in draft. Put the real text in build.mjs first.`);
  }
  fs.rmSync(path.join(out, ".htaccess"), { force: true });   // for other web hosts; GitHub Pages does not read it
  fs.writeFileSync(path.join(out, ".nojekyll"), "");          // tells GitHub Pages to serve the files as they are
  if (!/\.github\.io$/i.test(host)) fs.writeFileSync(path.join(out, "CNAME"), host + "\n");   // keeps your own domain attached
  // The build branch is public, so its commits carry a GitHub no-reply address, never a personal one.
  const mail = quiet(["config", "user.email"]);
  const who = /@users\.noreply\.github\.com$/i.test(mail) ? [quiet(["config", "user.name"]) || owner, mail] : [owner, `${owner}@users.noreply.github.com`];
  git(["init", "-q", "-b", "gh-pages"], out);
  git(["config", "user.name", who[0]], out);
  git(["config", "user.email", who[1]], out);
  git(["add", "-A"], out);
  git(["commit", "-q", "-m", `Built site (${live ? "live" : "draft copy"}) from ${branch}${commit ? " " + commit : ""}${changed ? " plus uncommitted changes" : ""}`], out);
  execFileSync("git", ["push", "--force", remote, "HEAD:refs/heads/gh-pages"], { cwd: out, stdio: "inherit" });
  console.log(`Published to ${address}/ as ${live ? "the live site" : "a draft copy"}. It can take a minute or two to show.`);
} catch (e) {
  failure = e.message || String(e);
} finally {
  fs.rmSync(out, { recursive: true, force: true });
}
if (failure) stop(failure + "\nNothing was published.");

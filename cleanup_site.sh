#!/usr/bin/env bash
# =============================================================================
# cleanup_site.sh: applies CLEANUP_PLAN.md to the AlePuglisi.github.io repo.
#
# Run it from the ROOT of the repo, with a clean working tree:
#     bash /path/to/cleanup_site.sh [options]
#
# Default actions (the plan's recommended phases):
#   - create the branch "cleanup" from the current branch
#   - Phase 1   delete dead template files
#   - Phase 2   remove template demo pages and unused features
#               (demo pages, tag/category archives, JSON CV, teaching placeholders,
#                talk map + its workflow, markdown_generator, hidden CV lists)
#   - Phase 3   new structure: tools/, _includes/components/, _sass/custom/, images/site/
#   - Phase 4   tidy _config.yml, Gemfile, package.json
#   - fixes     email link, /about redirect, sidebar typo, stale front matter
#   - write the new README.md
#   - one commit per step on the new branch
# It never pushes and never touches master. To undo everything:
#     git switch master && git branch -D cleanup
#
# Options:
#   --branch NAME            branch to create (default: cleanup)
#   --no-commit              stage the changes instead of committing them
#   --description "TEXT"     site description for search engines / link previews (_config.yml)
#   --keep-teaching          keep the Teaching page and collection
#   --keep-tags              keep the /tags/ and /categories/ archive pages
#   --remove-comments        also remove the disabled comments system and share buttons  [plan 2h]
#   --remove-air-theme       also remove the unused "air" colour theme                      [plan 2i]
#   --drop-plotly            remove Plotly from main.min.js and rebuild it (needs npm)      [plan 5a]
#   --drop-mathjax-mermaid   remove the MathJax and Mermaid scripts from every page         [plan 5b]
#   --no-fixes               skip the small bug fixes
#   --verify                 build the site before and after (needs bundle), then report
#                            removed/changed files and any newly broken internal link
#   -h, --help               show this help
# =============================================================================
set -euo pipefail

BRANCH=cleanup
COMMIT=1
DESCRIPTION=""
KEEP_TEACHING=0
KEEP_TAGS=0
REMOVE_COMMENTS=0
REMOVE_AIR=0
DROP_PLOTLY=0
DROP_CDN=0
FIXES=1
VERIFY=0

usage() { sed -n '2,/^# =====/p' "$0" | sed '$d; s/^# \{0,1\}//'; }

while [ $# -gt 0 ]; do
  case "$1" in
    --branch)               BRANCH=${2:?--branch needs a name}; shift ;;
    --no-commit)            COMMIT=0 ;;
    --description)          DESCRIPTION=${2:?--description needs a text}; shift ;;
    --keep-teaching)        KEEP_TEACHING=1 ;;
    --keep-tags)            KEEP_TAGS=1 ;;
    --remove-comments)      REMOVE_COMMENTS=1 ;;
    --remove-air-theme)     REMOVE_AIR=1 ;;
    --drop-plotly)          DROP_PLOTLY=1 ;;
    --drop-mathjax-mermaid) DROP_CDN=1 ;;
    --no-fixes)             FIXES=0 ;;
    --verify)               VERIFY=1 ;;
    -h|--help)              usage; exit 0 ;;
    *) echo "unknown option: $1 (see --help)" >&2; exit 2 ;;
  esac
  shift
done

# ----------------------------------------------------------------------------- helpers
say()  { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
info() { printf '    %s\n' "$*"; }
warn() { printf '\033[1;33m    warning: %s\033[0m\n' "$*" >&2; }
die()  { printf '\033[1;31merror: %s\033[0m\n' "$*" >&2; exit 1; }

BRANCH_CREATED=""
START_BRANCH=""
on_exit() {
  local rc=$?
  [ "$rc" -eq 0 ] && return
  printf '\n\033[1;31mStopped before finishing (exit code %s). Nothing was pushed.\033[0m\n' "$rc" >&2
  if [ -n "$BRANCH_CREATED" ]; then
    cat >&2 <<EOF
To throw away what the script did and return to where you were:
    git reset --hard -q && git clean -fdq -- _sass/custom _includes/components images/site tools
    git switch "$START_BRANCH" && git branch -D "$BRANCH"
EOF
  fi
}
trap on_exit EXIT

grm() {   # git rm -r, skipping paths that are not tracked
  local p
  for p in "$@"; do
    if [ -n "$(git ls-files -- "$p")" ]; then git rm -rq -- "$p"; info "removed  $p"
    else warn "not tracked, skipped: $p"; fi
  done
}

gmv() {   # gmv DEST_DIR SRC...
  local dest=$1 p; shift
  mkdir -p "$dest"
  for p in "$@"; do
    if [ -n "$(git ls-files -- "$p")" ]; then git mv -- "$p" "$dest/"; info "moved    $p -> $dest/"
    else warn "not tracked, skipped: $p"; fi
  done
}

commit() {
  git add -A
  if [ "$COMMIT" = 1 ]; then
    if git diff --cached --quiet; then info "(nothing to commit)"
    else git commit -qm "$1"; info "committed: $1"; fi
  fi
}

# Python helpers for text edits. Every edit checks that the text it expects is there;
# if a file has changed since the plan was written, the script stops instead of guessing.
PY_HELPERS=$(cat <<'PY'
import json, os, pathlib, re, sys
def die(msg):
    print("\033[1;31merror: " + msg + "\033[0m", file=sys.stderr); sys.exit(1)
def read(p): return pathlib.Path(p).read_text(encoding="utf-8")
def write(p, s): pathlib.Path(p).write_text(s, encoding="utf-8")
def _check(p, what, n, count):
    if (count is None and n == 0) or (count is not None and n != count):
        die(f"{p}: expected {count if count is not None else 'at least 1'} x {what}, found {n}. "
            "The file changed since the plan was written: edit it by hand or adapt the script.")
def sub(p, old, new, count=1):
    s = read(p); _check(p, repr(old[:70]), s.count(old), count); write(p, s.replace(old, new))
def resub(p, pattern, repl, count=1, flags=re.M):
    s = read(p); new, n = re.subn(pattern, repl, s, flags=flags)
    _check(p, "/" + pattern[:70] + "/", n, count); write(p, new)
PY
)
py() { local code; code=$(cat); python3 -c "$PY_HELPERS"$'\n'"$code" "$@"; }

# ----------------------------------------------------------------------------- checks
preflight() {
  command -v git >/dev/null || die "git is required"
  command -v python3 >/dev/null || die "python3 is required"
  [ "$(git rev-parse --show-toplevel 2>/dev/null)" = "$PWD" ] || die "run this from the root of the website repo"
  [ -f _config.yml ] && grep -q 'AlePuglisi' _config.yml || die "this does not look like the AlePuglisi.github.io repo"
  [ -d _includes/components ] && die "the cleanup seems to be applied already (_includes/components exists)"
  [ -z "$(git status --porcelain)" ] || die "the working tree has uncommitted changes: commit or stash them first (see: git status)"
  git show-ref --verify --quiet "refs/heads/$BRANCH" && die "branch '$BRANCH' already exists (use --branch NAME)"
  if [ "$DROP_PLOTLY" = 1 ]; then command -v npm >/dev/null || die "--drop-plotly needs npm (Node.js)"; fi
  if [ "$VERIFY" = 1 ];      then command -v bundle >/dev/null || die "--verify needs bundle (Ruby Bundler)"; fi
  START_BRANCH=$(git symbolic-ref --short -q HEAD || git rev-parse --short HEAD)
  return 0
}

baseline_build() {
  [ "$VERIFY" = 1 ] || return 0
  VERIFY_DIR=$(mktemp -d "${TMPDIR:-/tmp}/site-cleanup.XXXXXX")
  say "Building the current site (baseline) into $VERIFY_DIR/before"
  bundle exec jekyll build -q -d "$VERIFY_DIR/before" \
    || die "the baseline build failed: fix it first, or run without --verify"
}

# ----------------------------------------------------------------------------- phase 1
phase1() {
  say "Phase 1: delete dead files"
  grm apply_button_style.py CONTRIBUTING.md .github/ISSUE_TEMPLATE
  grm _data/comments _data/authors.yml _drafts
  grm _includes/feature_row _includes/gallery _includes/paginator.html
  grm _layouts/splash.html _layouts/archive-taxonomy.html _layouts/cv-layout.html
  grm assets/css/academicons.min.css assets/css/collapse.css assets/js/collapse.js
  grm images/themes images/bio-photo.jpg images/bio-photo-2.jpg images/editing-talk.png
  py <<'PY'
s = read(".gitignore")
add = [l for l in (".jekyll-cache/", ".jekyll-metadata") if l not in s.splitlines()]
if add:
    write(".gitignore", s.rstrip("\n") + "\n\n# Jekyll caches\n" + "\n".join(add) + "\n")
PY
  info "edited   .gitignore (Jekyll caches)"
  commit "chore(cleanup): remove unused template files"
}

# ----------------------------------------------------------------------------- phase 2
phase2() {
  say "Phase 2: remove template demo pages and unused features"

  info "-- 2a demo and guide pages"
  grm _pages/markdown.md _pages/non-menu-page.md _pages/archive-layout-with-content.md \
      _pages/page-archive.html _pages/collection-archive.html _pages/sitemap.md _pages/terms.md
  py <<'PY'
resub("_data/navigation.yml", r'^[ \t]*# - title: "Guide"\n[ \t]*#   url: /markdown/[ \t]*(\n|\Z)', "")
sub("_includes/footer/custom.html", '<!-- <a href="/sitemap/">Sitemap</a> -->\n\n', "")
PY

  if [ "$KEEP_TAGS" = 0 ]; then
    info "-- 2b tag and category archives"
    grm _pages/category-archive.html _pages/tag-archive.html _includes/group-by-array
  fi

  info "-- 2c JSON CV"
  grm _pages/cv-json.md _includes/cv-template.html _data/cv.json _sass/layout/_json_cv.scss \
      images/500x300.png scripts/cv_markdown_to_json.py scripts/update_cv_json.sh
  py <<'PY'
sub("assets/css/main.scss", '    "layout/json_cv",\n', "")
resub("_data/navigation.yml", r'^[ \t]*# - title: "CV"\n[ \t]*#   url: /cv-json/[ \t]*\n', "")
resub("_data/navigation.yml", r'^#\n# NOTE that only one of the CV options[^\n]*\n#[^\n]*JSON\.\n', "")
PY

  if [ "$KEEP_TEACHING" = 0 ]; then
    info "-- 2d teaching placeholders"
    grm _teaching _pages/teaching.html
    py <<'PY'
resub("_config.yml", r'^  teaching:\n    output: true\n    permalink: /:collection/:path/\n', "")
resub("_config.yml", r'^  # _teaching\n  - scope:\n      path: ""\n      type: teaching\n    values:\n(?:      .*\n)+', "")
resub("_data/navigation.yml", r'^[ \t]*# - title: "Teaching"\n[ \t]*#   url: /teaching/[ \t]*\n', "")
PY
  fi

  info "-- 2e talk map and its workflow"
  grm talkmap .github/workflows talkmap.py talkmap.ipynb talkmap_out.ipynb _pages/talkmap.html
  py <<'PY'
resub("_config.yml", r'^talkmap_link\s*:.*\n', "")
sub("_pages/research.html",
    "{% if site.talkmap_link == true %}\n\n"
    "<p style=\"text-decoration:underline;\"><a href=\"/talkmap.html\">See a map of all the places I've given a talk!</a></p>\n\n"
    "{% endif %}\n\n", "")
PY

  info "-- 2f markdown_generator"
  grm markdown_generator

  info "-- 2g hidden Publications/Talks/Teaching lists at the end of cv.md"
  py <<'PY'
resub("_pages/cv.md", r'\n(?:[ \t]*\n)*<!-- Publications\n.*?slack teams -->[ \t]*\n?', "\n", flags=re.S)
PY
  grm _includes/archive-single-cv.html _includes/archive-single-talk-cv.html

  if [ "$REMOVE_COMMENTS" = 1 ]; then
    info "-- 2h comments system and share buttons"
    grm _includes/comments-providers _includes/comments.html _includes/comment.html _includes/social-share.html
    py <<'PY'
for f in ("_layouts/single.html", "_layouts/talk.html"):
    sub(f, "      <!-- {% if page.share %}{% include social-share.html %}{% endif %} -->\n\n", "")
    sub(f, "\n    {% if site.comments.provider and page.comments %}\n"
           "      {% include comments.html %}\n    {% endif %}\n", "")
resub("_config.yml", r'^comments:\n(?:[ \t].*\n)+staticman:\n(?:[ \t].*\n)+', "")
resub("_config.yml", r'^      (?:comments|comment|share)[ \t]*:[ \t]*true[ \t]*\n', "", count=None)
PY
  fi

  if [ "$REMOVE_AIR" = 1 ]; then
    info "-- 2i air colour theme"
    grm _sass/theme/_air_light.scss _sass/theme/_air_dark.scss
    py <<'PY'
resub("_config.yml", r'^(site_theme\s*:\s*"default")[ \t]*#.*$',
      r'\1 # colours: _sass/theme/_default_light.scss and _default_dark.scss')
PY
  fi

  py <<'PY'
# tidy navigation.yml: no trailing spaces, no runs of blank lines
s = read("_data/navigation.yml")
s = "\n".join(l.rstrip() for l in s.splitlines())
s = re.sub(r"\n{3,}", "\n\n", s).strip("\n") + "\n"
write("_data/navigation.yml", s)
PY
  commit "chore(cleanup): remove template demo pages and unused features"
}

# ----------------------------------------------------------------------------- phase 3
phase3() {
  say "Phase 3: folder structure"

  info "-- 3a tools/ (offline scripts, excluded from the site in phase 4)"
  gmv tools scripts/colmap_frames_to_tum.py
  py <<'PY'
sub("_includes/photogrammetry-viewer.html", "scripts/colmap_frames_to_tum.py", "tools/colmap_frames_to_tum.py")
PY

  info "-- 3b _includes/components/"
  gmv _includes/components _includes/news.html _includes/ocean-skills.html _includes/photogrammetry-viewer.html
  py <<'PY'
pat = re.compile(r'(\{%-?\s*include\s+)(news|ocean-skills|photogrammetry-viewer)\.html')
found = {}
for d in ("_pages", "_posts", "_projects", "_talks", "_dives", "_layouts", "_includes"):
    for p in sorted(pathlib.Path(d).rglob("*")) if os.path.isdir(d) else []:
        if p.suffix not in (".md", ".html") or not p.is_file():
            continue
        s = p.read_text(encoding="utf-8")
        new, n = pat.subn(lambda m: m.group(1) + "components/" + m.group(2) + ".html", s)
        if n:
            p.write_text(new, encoding="utf-8")
            for m in pat.finditer(s):
                found[m.group(2)] = found.get(m.group(2), 0) + 1
            print(f"    edited   {p} ({n} include{'s' if n > 1 else ''})")
for name in ("news", "ocean-skills", "photogrammetry-viewer"):
    if not found.get(name):
        die(f"no '{{% include {name}.html %}}' found to update")
sub("assets/dives/ocean-skills.js", "(loaded by _includes/ocean-skills.html)",
    "(loaded by _includes/components/ocean-skills.html)")
PY

  info "-- 3c your CSS from assets/css/main.scss into _sass/custom/"
  py <<'PY'
p = "assets/css/main.scss"
s = read(p)
i0 = s.find("/* Custom overrides */")
m1 = re.search(r"^/\* =+\n   HOME BANNER", s, re.M)
m2 = re.search(r"^/\* =+\n   NEWS SECTION", s, re.M)
if i0 < 0 or not m1 or not m2 or not (i0 < m1.start() < m2.start()):
    die(f"{p}: could not find the 'Custom overrides', 'HOME BANNER' and 'NEWS SECTION' sections in this order")
head, parts = s[:i0], {
    "overrides":   ("Site-wide overrides: no link underline, mobile sidebar layout.", s[i0:m1.start()]),
    "home-banner": ("Home page banner (front matter `home_banner:`) with the profile photo overlapping it.", s[m1.start():m2.start()]),
    "news":        ("News list on the home page (_includes/components/news.html).", s[m2.start():]),
}
os.makedirs("_sass/custom", exist_ok=True)
for name, (title, body) in parts.items():
    write(f"_sass/custom/_{name}.scss",
          f"// {title}\n// Imported at the end of assets/css/main.scss.\n\n" + body.strip("\n") + "\n")
    print(f"    created  _sass/custom/_{name}.scss")
old_end = '    "vendor/font-awesome/brands"\n;'
if head.count(old_end) != 1:
    die(f"{p}: could not find the end of the @import list")
head = head.replace(old_end, '    "vendor/font-awesome/brands",\n\n'
                             '    "custom/overrides",\n    "custom/home-banner",\n    "custom/news"\n;')
write(p, head.rstrip() + "\n")
PY

  info "-- 3d site-wide images into images/site/"
  gmv images/site images/banner.jpg images/profile_pic.png images/favicon* \
      images/apple-touch-icon-180x180.png images/manifest.json
  py <<'PY'
resub("_config.yml", r'^(\s+avatar\s*:\s*)"profile_pic\.png"', r'\1"site/profile_pic.png"')
resub("_pages/about.md", r'^home_banner:\s*banner\.jpg[ \t]*$', "home_banner: site/banner.jpg")
sub("_includes/head/custom.html", "{{ base_path }}/images/", "{{ base_path }}/images/site/", count=5)
sub("_includes/head/custom.html", 'href="/images/favicon.ico"', 'href="/images/site/favicon.ico"')
sub("images/site/manifest.json", '"/images/favicon-', '"/images/site/favicon-', count=2)
resub("images/site/manifest.json", r'"name"\s*:\s*"[^"]*"', '"name": "Alessandro Puglisi"')
PY
  commit "refactor(cleanup): tools/, _includes/components/, _sass/custom/, images/site/"
}

# ----------------------------------------------------------------------------- phase 4
phase4() {
  say "Phase 4: tidy _config.yml, Gemfile, package.json"
  py "$DESCRIPTION" <<'PY'
c = "_config.yml"
desc = sys.argv[1]
if desc:
    resub(c, r'^description(\s*:\s*&description\s*).*$', lambda m: "description" + m.group(1) + json.dumps(desc))
sub(c, "include:\n  - .htaccess\n  - _pages\n  - files\n", "include:\n  - _pages\n")
resub(c, r'^exclude:\n(?:  - .*\n)+',
      "exclude:\n" + "".join(f"  - {x}\n" for x in (
          ".bundle", ".github", ".jekyll-cache", ".sass-cache",
          "assets/js/_main.js", "assets/js/plugins",
          "Gemfile", "Gemfile.lock", "LICENSE", "node_modules",
          "package.json", "package-lock.json", "README.md", "tools", "vendor")))
sub(c, "  - jekyll-gist\n  - jekyll-paginate\n", "", count=2)
sub(c, "# paginate: 5 # amount of posts to show\n# paginate_path: /page:num/\n", "")
resub(c, r'^# https://github\.com/jekyll/jekyll-archives\n(?:#.*\n)*?#     tag: /tags/:name/\n', "")
PY
  info "edited   _config.yml (include/exclude, unused plugins, dead comments)"

  cat > Gemfile <<'RUBY'
source "https://rubygems.org"

# Same Jekyll version and plugins that GitHub Pages runs on its servers
gem "github-pages", group: :jekyll_plugins

gem "webrick", "~> 1.8"          # needed by `jekyll serve` on Ruby 3+
gem "connection_pool", "2.5.0"   # pin kept from the previous setup
RUBY
  info "rewrote  Gemfile"

  py <<'PY'
d = json.loads(read("package.json"))
d["name"] = "alepuglisi.github.io"
d["description"] = "Build scripts for the JS bundle (assets/js/main.min.js) of alepuglisi.github.io"
d["private"] = True
d["repository"] = {"type": "git", "url": "https://github.com/AlePuglisi/AlePuglisi.github.io"}
d["homepage"] = "https://alepuglisi.github.io"
d.pop("bugs", None)
write("package.json", json.dumps(d, indent=2, ensure_ascii=False) + "\n")
PY
  info "edited   package.json (name, description, repository, homepage)"
  commit "chore(cleanup): tidy _config.yml, Gemfile and package.json"
}

# ----------------------------------------------------------------------------- fixes
fixes() {
  [ "$FIXES" = 1 ] || return 0
  say "Small bug fixes"
  py <<'PY'
sub("_pages/about.md", 'mailto:alessandro.puglisi@lirmm.fr}"', 'mailto:alessandro.puglisi@lirmm.fr"')
print("    fixed    Email button on the home page (stray '}' in the mailto link)")
sub("_config.yml", '"University of Montpelliery"', '"University of Montpellier"')
print("    fixed    sidebar typo 'Montpelliery'")
sub("_pages/extended_about.md", "redirect_from:\n  - /about\n", "")
print("    fixed    /about redirect conflict (/about, /about/ and /about.html now all go to the home page)")
resub("_dives/genova-christ.md", r'^published: true[ \t]+#.*$', "published: true")
print("    fixed    stale comment in _dives/genova-christ.md")
n = 0
for d in ("_projects", "_talks"):
    for p in sorted(pathlib.Path(d).glob("*.md")):
        s = p.read_text(encoding="utf-8")
        new, k = re.subn(r'^collection: portfolio[ \t]*\n', "", s, flags=re.M)
        if k:
            p.write_text(new, encoding="utf-8"); n += k
print(f"    removed  'collection: portfolio' template leftover from {n} files")
PY
  if [ -f _posts/2026-01-01-drawings.md ] && grep -q '^date: 2025-01-01' _posts/2026-01-01-drawings.md; then
    git mv _posts/2026-01-01-drawings.md _posts/2025-01-01-drawings.md
    info "renamed  _posts/2026-01-01-drawings.md -> 2025-01-01-drawings.md (matches its date; URL /drawings/ unchanged)"
  fi
  commit "fix: email link, /about redirect, sidebar typo, front matter leftovers"
}

# ----------------------------------------------------------------------------- phase 5 (optional)
phase5() {
  [ "$DROP_PLOTLY" = 1 ] || [ "$DROP_CDN" = 1 ] || return 0
  say "Phase 5: performance"
  if [ "$DROP_PLOTLY" = 1 ]; then
    info "-- 5a Plotly out of main.min.js"
    py <<'PY'
d = json.loads(read("package.json"))
if d.get("dependencies", {}).pop("plotly.js-dist-min", None) is None:
    die("package.json: plotly.js-dist-min is not a dependency")
u = d["scripts"]["uglify"]
if " node_modules/plotly.js-dist-min/plotly.min.js" not in u:
    die("package.json: the uglify script does not list plotly")
d["scripts"]["uglify"] = u.replace(" node_modules/plotly.js-dist-min/plotly.min.js", "")
write("package.json", json.dumps(d, indent=2, ensure_ascii=False) + "\n")
p = "assets/js/_main.js"
s = read(p)
m1 = re.search(r"^/\* =+\n   Plotly integration", s, re.M)
m2 = re.search(r"^/\* =+\n   Actions that should occur", s, re.M)
if not m1 or not m2 or m1.start() > m2.start():
    die(f"{p}: could not find the Plotly section")
write(p, s[:m1.start()] + s[m2.start():])
PY
    grm assets/js/theme.js
    info "running  npm install && npm run build:js"
    npm install --no-audit --no-fund --silent
    npm run --silent build:js
    if grep -q 'theme\.js' assets/js/main.min.js || grep -q 'Plotly' assets/js/main.min.js; then
      die "the rebuilt main.min.js still references Plotly/theme.js"
    fi
    info "rebuilt  assets/js/main.min.js ($(du -h assets/js/main.min.js | cut -f1))"
  fi
  if [ "$DROP_CDN" = 1 ]; then
    info "-- 5b MathJax and Mermaid"
    grep -q 'MathJax' _includes/footer/custom.html && grep -q 'mermaid' _includes/footer/custom.html \
      || die "_includes/footer/custom.html no longer contains MathJax and Mermaid"
    printf '<!-- start custom footer snippets -->\n\n<!-- end custom footer snippets -->\n' > _includes/footer/custom.html
    info "emptied  _includes/footer/custom.html"
  fi
  commit "perf: drop unused Plotly / MathJax / Mermaid"
}

# ----------------------------------------------------------------------------- README
readme() {
  say "New README.md"
  write_readme
  py "$KEEP_TEACHING" "$DROP_PLOTLY" "$DROP_CDN" <<'PY'
keep_teaching, drop_plotly, drop_cdn = (a == "1" for a in sys.argv[1:4])
p = "README.md"
s = read(p)
if keep_teaching:
    s = s.replace("├── _publications/         papers (create it with the first paper)\n",
                  "├── _publications/         papers (create it with the first paper)\n"
                  "├── _teaching/             teaching entries                  → /teaching/<filename>/\n")
drop = []
if drop_plotly:
    s = s.replace("jQuery Smooth Scroll, Plotly, greedy navigation", "jQuery Smooth Scroll, greedy navigation")
    s = s.replace("- `assets/js/theme.js` (Plotly colour themes) is imported by the bundle **at runtime**. Deleting it\n"
                  "  breaks all site JS.\n", "")
    drop.append("  - Charts with Plotly:")
if drop_cdn:
    s = s.replace("extra footer scripts (MathJax, Mermaid)", "extra footer scripts (none at the moment)")
    drop += ["  - Equations with MathJax:", "  - Diagrams with Mermaid:"]
if drop_plotly and drop_cdn:
    drop.append("- **Markdown extras available on every page:**")
s = "\n".join(l for l in s.split("\n") if not any(l.startswith(d) for d in drop))
write(p, s)
PY
  info "wrote    README.md"
  commit "docs: rewrite README for this site"
}

# ----------------------------------------------------------------------------- verification
verify() {
  [ "$VERIFY" = 1 ] || return 0
  say "Building the cleaned-up site into $VERIFY_DIR/after"
  bundle install --local --quiet >/dev/null 2>&1 || bundle install --quiet
  bundle exec jekyll build -q -d "$VERIFY_DIR/after"
  py "$VERIFY_DIR/before" "$VERIFY_DIR/after" <<'PY'
import collections, difflib
before, after = sys.argv[1], sys.argv[2]
def tree(root):
    return {os.path.relpath(os.path.join(d, f), root) for d, _, fs in os.walk(root) for f in fs}
B, A = tree(before), tree(after)
NORM = [(re.compile(r'\?v=\d+'), '?v=N'),
        (re.compile(r'Site last updated \d{4}-\d{2}-\d{2}'), 'Site last updated D'),
        (re.compile(r'<updated>[^<]*</updated>'), '<updated/>')]
def text(path):
    try:
        s = open(path, encoding="utf-8").read()
    except UnicodeDecodeError:
        return None
    for r, t in NORM:
        s = r.sub(t, s)
    return s

def group(paths):
    g = collections.Counter()
    for p in paths:
        parts = p.split(os.sep)
        g[os.sep.join(parts[:2]) + (os.sep + "…" if len(parts) > 2 else "")] += 1
    return g

print("\n  Removed from the site (folder: files):")
for k, n in sorted(group(B - A).items()):
    print(f"    - {k}" + (f"  ({n} files)" if n > 1 else ""))
print("\n  New paths:")
for k, n in sorted(group(A - B).items()):
    print(f"    + {k}" + (f"  ({n} files)" if n > 1 else ""))

changed, lines = [], collections.Counter()
for f in sorted(A & B):
    pa, pb = os.path.join(before, f), os.path.join(after, f)
    if open(pa, "rb").read() == open(pb, "rb").read():
        continue
    ta, tb = text(pa), text(pb)
    if ta is not None and ta == tb:
        continue
    changed.append(f)
    if ta is not None and tb is not None and f.endswith((".html", ".xml", ".json")):
        for l in difflib.unified_diff(ta.splitlines(), tb.splitlines(), lineterm="", n=0):
            if not l.startswith(("---", "+++", "@@")) and l[1:].strip():
                lines[l[0] + " " + l[1:].strip()[:150]] += 1
print(f"\n  Kept files whose content changed: {len(changed)}")
for f in changed[:25]:
    print(f"    ~ {f}")
if len(changed) > 25:
    print(f"    … and {len(changed) - 25} more")
print("\n  Most frequent changed lines (count = number of occurrences across all pages):")
for l, n in lines.most_common(30):
    print(f"    {n:4d}  {l}")

HOST = re.compile(r'^(https?://(alepuglisi\.github\.io|localhost:4000))', re.I)
REF = re.compile(r'''(?:href|src)\s*=\s*["']([^"'#?]+)''', re.I)
import html, urllib.parse
def broken(root):
    out = collections.defaultdict(set)
    for f in tree(root):
        if not f.endswith(".html"):
            continue
        page = open(os.path.join(root, f), encoding="utf-8", errors="replace").read()
        for ref in REF.findall(re.sub(r"<!--.*?-->", "", page, flags=re.S)):
            ref = urllib.parse.unquote(html.unescape(HOST.sub("", ref.strip())))
            if not ref.startswith("/") or ref.startswith("//") or "{{" in ref:
                continue
            t = os.path.join(root, ref.lstrip("/"))
            if ref.endswith("/"):
                t = os.path.join(t, "index.html")
            if not (os.path.exists(t) or os.path.exists(t + ".html") or os.path.exists(os.path.join(t, "index.html"))):
                out[ref].add(f)
    return out
bb, ba = broken(before), broken(after)
new = {r: ps for r, ps in ba.items() if r not in bb}
print(f"\n  Internal links broken by the cleanup: {len(new)}")
for r, ps in sorted(new.items()):
    print(f"    ! {r}   (in {', '.join(sorted(ps)[:3])}{' …' if len(ps) > 3 else ''})")
if bb:
    print(f"  (internal links that were already broken before, unchanged: {len(bb)})")

nav = re.findall(r'^\s*-?\s*url:\s*(/\S*)', read("_data/navigation.yml"), re.M)
missing = [u for u in nav if not os.path.exists(os.path.join(after, u.strip("/"), "index.html"))]
print(f"\n  Menu pages present in the new build: {len(nav) - len(missing)}/{len(nav)}" +
      ("" if not missing else "   MISSING: " + ", ".join(missing)))
PY
  info "Both builds are kept in $VERIFY_DIR (before/ and after/) if you want to compare by hand."
}

# ----------------------------------------------------------------------------- main
main() {
  preflight
  baseline_build
  git switch -q -c "$BRANCH"
  BRANCH_CREATED=1
  say "Working on new branch '$BRANCH' (from '$START_BRANCH')"
  phase1
  phase2
  phase3
  phase4
  fixes
  phase5
  readme
  verify

  say "Done"
  if [ "$COMMIT" = 1 ]; then
    info "Review the commits:   git log --stat $START_BRANCH..$BRANCH"
  else
    info "Review the changes:   git diff --cached --stat"
  fi
  info "Reinstall gems (Gemfile changed):   bundle install"
  info "Preview:              bundle exec jekyll serve -l -H localhost"
  [ -z "$DESCRIPTION" ] && warn "_config.yml 'description' is still the template placeholder: set it, or rerun with --description"
  info "Not done by the script (see CLEANUP_PLAN.md): image/PDF compression (5c, 5d), personal files"
  info "that nothing references (profile_pic_previous.png, diving_me.jpg, …), trimming empty author keys."
  info "When happy:  git switch $START_BRANCH && git merge $BRANCH && git push"
  info "To discard:  git switch $START_BRANCH && git branch -D $BRANCH"
}

# The new README, written by readme(). Edit it here if you want to change it before running.
write_readme() {
cat > README.md <<'__README_EOF__'
# alepuglisi.github.io

Source of my personal website, **https://alepuglisi.github.io**: marine robotics research,
projects, blog and dive logs.

The site is built with [Jekyll](https://jekyllrb.com/) and hosted by GitHub Pages. The theme
started as [AcademicPages](https://github.com/academicpages/academicpages.github.io), a fork of
[Minimal Mistakes](https://mmistakes.github.io/minimal-mistakes/), and has since been customised
and trimmed. The Dives section, the 3D photogrammetry viewer, the news list and the home banner
are custom additions.

- [1. Edit, preview, publish](#1-edit-preview-publish)
- [2. Repository map](#2-repository-map)
- [3. Where to change what](#3-where-to-change-what)
- [4. Sections](#4-sections)
- [5. Look and feel](#5-look-and-feel)
- [6. JavaScript](#6-javascript)
- [7. Writing tips](#7-writing-tips)
- [8. Gotchas](#8-gotchas)
- [9. Tools](#9-tools)

---

## 1. Edit, preview, publish

### Run locally

You need Ruby with its development headers and Bundler. Node.js is only needed to rebuild the JS
bundle (see [JavaScript](#6-javascript)).

```bash
sudo apt install ruby-dev ruby-bundler build-essential   # once
bundle config set --local path vendor/bundle              # install gems inside the repo (git-ignored)
bundle install
bundle exec jekyll serve -l -H localhost                  # → http://localhost:4000, with live reload
```

- Changes to Markdown, HTML and SCSS reload on their own. **Changes to `_config.yml` need a restart.**
- Local builds don't compress the HTML; GitHub's build does. See [Gotchas](#8-gotchas).

### Publish

Push to `master`. GitHub Pages builds the site with the `github-pages` gem
(Settings → Pages → "Deploy from a branch"), so only
[plugins supported by GitHub Pages](https://pages.github.com/versions/) work.
To see the build status, open the **Actions** tab and look for "pages build and deployment".

---

## 2. Repository map

```
.
├── _config.yml            site settings, sidebar profile (author:), collections, plugins
├── Gemfile                Ruby dependencies (local preview only)
├── package.json           Node scripts to rebuild assets/js/main.min.js
│
├── _pages/                one file per top-level page (permalink set in each file)
│   ├── about.md               home page  "/"
│   ├── extended_about.md      "/extended_about/"
│   ├── projects.html          "/projects/"      lists _projects/
│   ├── publications.html      "/publications/"  lists _publications/
│   ├── research.html          "/research/"      lists _talks/
│   ├── blog.html              "/blog/"          lists _posts/
│   ├── dives.html             "/dives/"         map + photogrammetry + robot dives
│   ├── cv.md                  "/cv/"
│   └── 404.md
│
├── _projects/             one Markdown file per project    → /projects/<filename>/
├── _talks/                research talks and reviews        → /talks/<filename>/
├── _posts/                blog posts (YYYY-MM-DD-slug.md)   → /<slug>/
├── _dives/                dive reports                      → /dives/<filename>/
├── _publications/         papers (create it with the first paper)
│
├── _data/
│   ├── navigation.yml         top menu
│   ├── news.yml               news list on the home page
│   ├── ocean_skills.yml       "Ocean skills" panel on /dives/
│   └── ui-text.yml            theme labels ("Published:", "Follow"…) per language
│
├── _layouts/              page skeletons: default → single | archive | talk  (compress wraps all)
├── _includes/             reusable HTML pieces
│   ├── components/            MY components: news, ocean-skills, photogrammetry-viewer
│   ├── head/custom.html       extra <head> tags (favicons, Academicons CSS)
│   ├── footer/custom.html     extra footer scripts (MathJax, Mermaid)
│   └── …                      theme pieces (masthead, sidebar, author-profile, seo, …)
├── _sass/
│   ├── custom/                MY styles: overrides, home banner, news
│   ├── theme/                 light/dark colour variables
│   ├── layout/                theme styles per area (buttons, sidebar, masthead, …)
│   └── vendor/                third-party SCSS (grid, breakpoints, Font Awesome)
│
├── assets/
│   ├── css/main.scss          stylesheet entry point (imports only)
│   ├── js/                    theme JS; main.min.js is a BUILT bundle
│   ├── dives/                 Dives app: JS, CSS, CSV data, 3D models
│   └── fonts/, webfonts/      icon fonts (Academicons, Font Awesome)
├── images/                pictures, one folder per section (site/, about/, blog/, projects/, research/)
├── files/                 PDFs, one folder per section (cv/, blog/, projects/, research/)
└── tools/                 offline helper scripts (not published)
```

**What gets published:** every file except those in folders starting with `_` or `.` (Jekyll
processes these instead) and those listed under `exclude:` in `_config.yml`. Anything in
`assets/`, `images/` and `files/` is public at the same path.

---

## 3. Where to change what

| I want to change… | Edit |
|---|---|
| Site title, sidebar bio, location, employer, social links | `_config.yml` → `author:` |
| Profile picture | `images/site/profile_pic.png` (path set in `author.avatar`) |
| Top menu (order, add/remove entries) | `_data/navigation.yml` |
| Home page text | `_pages/about.md` |
| Home banner image | `images/site/banner.jpg` (path set in `home_banner:` of `about.md`) |
| News on the home page | `_data/news.yml` |
| Extended About page | `_pages/extended_about.md` + `images/about/` |
| Add a project | new file in `_projects/` ([how](#projects-projects)) |
| Add a talk/review | new file in `_talks/` ([how](#research-research)) |
| Add a blog post | new file in `_posts/` ([how](#blog-blog)) |
| Add a paper | new file in `_publications/` ([how](#publications-publications)) |
| CV text / CV PDF | `_pages/cv.md` / `files/cv/PuglisiAlessandro_CV.pdf` |
| Add a dive, dive site or 3D model | `assets/dives/data/*.csv`, `_dives/` ([how](#dives-dives)) |
| Ocean skills panel | `_data/ocean_skills.yml` |
| Colours (light/dark), corner radius | `_sass/theme/_default_light.scss`, `_default_dark.scss` |
| Buttons | `_sass/layout/_buttons.scss` |
| My own site-wide CSS | `_sass/custom/` |
| Footer text | `_includes/footer.html` |
| Favicon | `images/site/favicon*` + `_includes/head/custom.html` |
| Labels like "Published:" | `_data/ui-text.yml` |

---

## 4. Sections

### Home (`/`)

- **Text:** `_pages/about.md`.
- **Banner:** `home_banner: site/banner.jpg` in the front matter (path relative to `images/`).
  `_layouts/single.html` renders it, and `_sass/custom/_home-banner.scss` holds its CSS (the
  profile photo overlaps the banner).
- **News:** `_data/news.yml`, one entry per item: a `date:` plus a Markdown `text:`. The newest 5
  are shown and the rest sit under "Show older news". To change the count, use
  `{% include components/news.html visible=8 %}`. Styles: `_sass/custom/_news.scss`.
- **Sidebar** (same on every page): comes from `author:` in `_config.yml` and is rendered by
  `_includes/author-profile.html`. That file lists every supported link key (`googlescholar`,
  `orcid`, `researchgate`, `github`, `linkedin`, `youtube`, `sketchfab`, …). An empty key hides
  its link. The label "RSM, LIRMM" of the `lab` link is written directly in `author-profile.html`.

### About (`/extended_about/`)

`_pages/extended_about.md`, with pictures and videos in `images/about/`.
See [Writing tips](#7-writing-tips) for the side-by-side image pattern used there.

### Projects (`/projects/`)

- `_pages/projects.html` writes the intro and lists every file in `_projects/`, using
  `_includes/archive-single.html` (title + excerpt).
- **Order = filename order.** That's why the files have number prefixes (`project_02_…` shows first).
- **URL = filename:** `_projects/project_03_sonardriver.md` → `/projects/project_03_sonardriver/`.
  Don't rename published files (see [Gotchas](#8-gotchas)).
- Media go in `images/projects/NN_name/`, the list thumbnail in `images/projects/Project<Name>.png`,
  and PDFs in `files/projects/`.

New project template:

```markdown
---
title: "Project title"
excerpt: "<img align='left' src='/images/projects/ProjectName.png' width='450' style='margin-right: 15px; margin-bottom: 15px;'/>**Context - Status** <br>
Kind of project - Year <br>
Tool - Tool - Tool <br>
Two or three lines shown in the Projects list."
---

**Status** - Year | Keyword - Keyword <br>
<div class="project-github-link">
  <a href="https://github.com/AlePuglisi/..." class="btn btn--inverse">GitHub Repo</a>
</div><br>

Body in Markdown…

<iframe src="/files/projects/Report.pdf" width="100%" height="700" frameborder="no"></iframe>
```

### Research (`/research/`)

- `_pages/research.html` holds the intro, the Gaussian-splat viewer (a SuperSplat `<iframe>`;
  change its `src` id to show another scene) and the lab photo, then lists `_talks/` using
  `_includes/archive-single-talk.html`.
- The list is in **reverse filename order**, so `research50_…` appears above `research49_…`.
  Give a new talk a higher number (`research51_…`).
- Talk pages use `_layouts/talk.html`. URL: `/talks/<filename>/`. Slides go in `files/research/`.
- Front matter: `title`, `excerpt` (same thumbnail pattern as projects). `date`, `venue`,
  `location` and `talk_type` are optional and shown when present.

### Blog (`/blog/`)

- Files: `_posts/YYYY-MM-DD-slug.md`. URL: `/slug/` (`permalink: /:categories/:title/` in
  `_config.yml`; posts have no categories, so they sit at the root).
- A `date:` in the front matter overrides the date in the filename. `future: true` in
  `_config.yml` means future-dated posts are published as well.
- Images go in `images/blog/<slug>/`, PDFs in `files/blog/`. Use an `excerpt:` with a thumbnail,
  as for projects.
- Default layout and sidebar for posts come from `defaults:` in `_config.yml`.

### Publications (`/publications/`)

- `_pages/publications.html` groups the files in `_publications/` by `category:`. The categories
  and their headings are `publication_category:` in `_config.yml` (`books`, `manuscripts`,
  `conferences`). Delete the "Coming Soon…" line in the page when the first paper is in.
- Filling `author.googlescholar` in `_config.yml` adds a "find my articles on Google Scholar" line.
- `_layouts/single.html` turns `paperurl`, `slidesurl` and `bibtexurl` into download links.

```yaml
---
title: "Paper title"
category: conferences
date: 2027-05-01
venue: "OCEANS 2027"
excerpt: "One-line summary."
citation: "A. Puglisi, … (2027). Title. In OCEANS 2027."
paperurl: "/files/publications/paper.pdf"
slidesurl: "/files/publications/slides.pdf"
bibtexurl: "/files/publications/paper.bib"
---
```

### CV (`/cv/`)

`_pages/cv.md` is plain Markdown. The button at the top opens `files/cv/PuglisiAlessandro_CV.pdf`.
The skill icons come from [skillicons.dev](https://skillicons.dev): edit the `i=` list in the image URL.

### Dives (`/dives/`): custom

| Part | File |
|---|---|
| Page markup (tabs, legend, containers) | `_pages/dives.html` |
| Map, cards, filters, tabs | `assets/dives/dives.js` |
| CSV loading and joining (testable in Node) | `assets/dives/dives-core.js` |
| Styles (map, cards, legend, skills panel) | `assets/dives/dives.css` |
| Data | `assets/dives/data/*.csv` |
| Dive report pages | `_dives/*.md` |
| 3D viewer | `_includes/components/photogrammetry-viewer.html` + `assets/dives/photogrammetry-viewer.js` |
| 3D models | `assets/dives/models/<name>/` |
| Ocean skills panel | `_includes/components/ocean-skills.html` + `assets/dives/ocean-skills.js`, content in `_data/ocean_skills.yml` |

External libraries are loaded from CDNs, so there is nothing to install: MapLibre GL 4.7.1,
PapaParse 5.4.1 and three.js 0.160.0.

**Data: three CSV files in `assets/dives/data/`**

1. `logbook-scuba.csv`: the export from the SSI app. Overwrite it on every re-export. Italian and
   English column names are both recognised (`COLS` in `dives-core.js`).
2. `sites.csv` (`site,lat,lon,note`): one row per dive site. The name must match the logbook's
   "Dive Site" (case and spaces are ignored). Sites without coordinates are left off the map and
   listed in a notice above it.
3. `extras.csv` (`nr,type,site,date,depth,duration,lat,lon,country,photogrammetry,title,report,thumb,model,notes`):
   - **Row with `nr`** (a logbook dive number) adds information to that dive:
     `photogrammetry=yes`, `title`, `report` (the filename of a `_dives/` page, without `.md`),
     `thumb` (card image), `notes`, or `type=robot` to show it as a robot dive.
   - **Row without `nr`** is an entry that isn't in the SSI logbook. Set `type` to `robot` (the
     default when empty) or `photo` (photogrammetry without a scuba dive, e.g. snorkelling), and
     fill `site,date,lat,lon,country` (plus `depth,duration` if relevant).
   - The `model` column is read but not used by the page at the moment.

**Add a dive with a photogrammetry model**

1. Overwrite `logbook-scuba.csv` with a fresh SSI export, and add any new site to `sites.csv`.
2. Put the model files in `assets/dives/models/<name>/`: `scene_texture.glb`, `points3D.ply`,
   `trajectory.txt`, `cover.jpg`.
3. Make the trajectory from COLMAP: `python3 tools/colmap_frames_to_tum.py frames.txt -o trajectory.txt`.
4. Copy an existing `_dives/*.md` to `_dives/<slug>.md` and point its viewer include to the new files:

   ```liquid
   {% include components/photogrammetry-viewer.html
      glb="/assets/dives/models/<name>/scene_texture.glb"
      ply="/assets/dives/models/<name>/points3D.ply"
      traj="/assets/dives/models/<name>/trajectory.txt"
      point_size="1.2" traj_color="#A30000" %}
   ```

   The comment at the top of the include documents every option: `obj`/`mtl`, `frames` (unordered
   SfM cameras), `orient`, `rotate_x/y/z`, `view`, `height`, `show`, `frustum_fraction`,
   `line_width`, play speed… Add `debug="true"` to get rotate buttons that print the values to
   paste back into the include.
5. Add a row to `extras.csv`:
   `nr=<dive number>, photogrammetry=yes, title=…, report=<slug>, thumb=/assets/dives/models/<name>/cover.jpg`.

Keep each model file well under GitHub's 100 MB limit (the Genova GLB is 22 MB).

**Ocean skills panel:** `_data/ocean_skills.yml` is a list of groups, each with a `title` and
`items`. Each item needs a `name`; `org`, `date`, `url` and `detail` are optional.

---

## 5. Look and feel

- **Entry point:** `assets/css/main.scss` only imports partials. Order matters: theme variables,
  then layout, then Font Awesome, then `custom/`.
- **Colours:** `_sass/theme/_default_light.scss` (`:root`) and `_default_dark.scss`
  (`html[data-theme="dark"]`) define CSS variables for text, background, links and button
  hover/active colours. The site-wide corner radius is `$border-radius` in the light file.
- **Fonts, type scale, breakpoints, grid:** `_sass/_themes.scss`.
- **Buttons:** `.btn`, `.btn--inverse` and `.btn--toggle` (the Dives tabs and filters) are in
  `_sass/layout/_buttons.scss`.
- **Areas:** top bar in `_masthead.scss` and `_navigation.scss`, sidebar in `_sidebar.scss`, page
  body in `_page.scss`, lists in `_archive.scss` (all in `_sass/layout/`).
- **My styles:** `_sass/custom/`: `_overrides.scss` (no link underline, mobile sidebar layout),
  `_home-banner.scss`, `_news.scss`. Put new site-wide CSS there and add it to the end of the
  import list. Page-specific CSS stays with its page, as the Dives section does.
- **Dark mode:** sun/moon toggle in the top bar. The logic is in `assets/js/_main.js`
  (`setTheme`). It follows the OS preference until the visitor picks a mode, then remembers the
  choice in `localStorage`.
- **Icons:** Font Awesome 6 (`<i class="fa-solid fa-ship">`, `fa-brands fa-github`) and
  Academicons (`<i class="ai ai-google-scholar">`).

Theme files I modified compared with upstream AcademicPages: `_includes/author-profile.html`,
`footer.html`, `footer/custom.html`; `_layouts/single.html` (home banner), `talk.html`;
`_sass/layout/_buttons.scss`, `_footer.scss`, `_masthead.scss`, `_navigation.scss`, `_page.scss`,
`_sidebar.scss`; `_sass/theme/*`; `_sass/_themes.scss`.

---

## 6. JavaScript

- `assets/js/main.min.js` is a **built bundle**, loaded on every page. It contains jQuery, FitVids,
  jQuery Smooth Scroll, Plotly, greedy navigation (menu entries that don't fit move into a
  hamburger) and `assets/js/_main.js` (theme toggle, sticky footer, Follow button).
  **Don't edit it.** Edit the sources and rebuild, then commit the new `main.min.js`
  (GitHub Pages does not run npm):

  ```bash
  npm install
  npm run build:js
  ```

- `assets/js/theme.js` (Plotly colour themes) is imported by the bundle **at runtime**. Deleting it
  breaks all site JS.
- Page-specific scripts live with their feature (`assets/dives/*.js`).
- Extra tags for every page: `_includes/head/custom.html` (inside `<head>`) and
  `_includes/footer/custom.html` (end of `<body>`).

---

## 7. Writing tips

- **Emoji:** `:diving_mask:` (jemoji plugin).
- **Button link:** `<a href="…" class="btn btn--inverse">Label</a>`. Wrap several in
  `<div class="project-github-link">`.
- **Images side by side:**

  ```html
  <div style="display: flex; justify-content: center; gap: 5px;">
    <img style="width: 48%;" src="/images/about/a.jpg">
    <img style="width: 48%;" src="/images/about/b.jpg">
  </div>
  ```

- **Looping video:** `<video autoplay loop muted playsinline><source src="/images/…/x.mp4" type="video/mp4"></video>`
- **Collapsible block:** `<details><summary>Title</summary> … </details>`
- **Embedded PDF:** `<iframe src="/files/…/doc.pdf" width="100%" height="700" frameborder="no"></iframe>`
- **Markdown inside an HTML block** is not parsed unless you add `markdown="1"` to the tag, e.g.
  `<div markdown="1">`.
- **Markdown extras available on every page:**
  - Equations with MathJax: `$$ … $$` for display, `\\( … \\)` inline.
  - Diagrams with Mermaid: a ```` ```mermaid ```` code block.
  - Charts with Plotly: a ```` ```plotly ```` code block holding JSON `{ "data": [...], "layout": {...} }`.

---

## 8. Gotchas

1. **`_config.yml` is not reloaded** by `jekyll serve`. Restart it.
2. **Inline `<script>`: no `//` comments.** On GitHub (production), `_layouts/compress.html` puts
   the whole page on one line, so a `//` comment silences the rest of the script. It works on
   localhost and breaks online. Use `/* … */`, or put the JS in a file under `assets/`.
3. **Liquid runs inside HTML comments.** `<!-- {% include x.html %} -->` still includes `x.html`,
   and the build fails if the file is missing. To disable Liquid, use
   `{% comment %} … {% endcomment %}`.
4. **Filenames are URLs** in `_projects/`, `_talks/`, `_posts/` and `_dives/`. To rename a
   published file, add `redirect_from: [/old/url/]` to its front matter.
5. **File size limits:** GitHub rejects files over 100 MB and warns above 50 MB. Compress PDFs,
   videos and photos before committing.
6. **Everything in `assets/`, `images/` and `files/` is public**, even files that no page links to.
7. **Plugins:** only those GitHub Pages supports work (see [Publish](#publish)).
8. **Dives caching:** the Dives JS and CSS carry `?v=<build time>` to defeat the browser cache, and
   the CSVs are fetched with `no-cache`. If an update doesn't show, check that the GitHub build has
   finished, then allow a few minutes for GitHub's CDN to refresh.

---

## 9. Tools

| Script | Use |
|---|---|
| `tools/colmap_frames_to_tum.py` | Converts COLMAP poses (`frames.txt` or `images.txt`) into a TUM trajectory for the 3D viewer. `python3 tools/colmap_frames_to_tum.py frames.txt -o trajectory.txt [--fps 10] [--opengl]` |

---

Theme code: AcademicPages / Minimal Mistakes, MIT license (see `LICENSE`).
__README_EOF__
}

main "$@"

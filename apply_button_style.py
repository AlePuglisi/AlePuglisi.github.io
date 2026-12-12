#!/usr/bin/env python3
"""Make every button on the site share ONE style (corner radius, hover colour, selected colour, animation).

Run from the ROOT of the website repo:   python3 apply_button_style.py
It edits 4 SCSS files in place (use `git diff` to review, `git checkout _sass` to undo).
Safe to run twice: it skips what is already done and stops with a message if a file looks different than expected.
"""
import re, sys, pathlib

RADIUS = "2px"          # <- corner radius for the whole site (0px = square, 4px = old look)
HOVER_LIGHT = "#0b3a5c"  # <- hover colour, light mode (deep navy from your palette, 11.8:1 with white text)
HOVER_DARK = "#2f7f93"   # <- hover colour, dark mode (the theme's teal $info-color, 4.6:1 with white text)

root = pathlib.Path(".")
LIGHT = root / "_sass/theme/_default_light.scss"
DARK = root / "_sass/theme/_default_dark.scss"
BTN = root / "_sass/layout/_buttons.scss"
NAV = root / "_sass/layout/_navigation.scss"
for f in (LIGHT, DARK, BTN, NAV):
    if not f.exists():
        sys.exit(f"Run this script from the repo root: {f} not found")

problems = []

def edit(path, steps):
    s = path.read_text(encoding="utf-8")
    for label, fn in steps:
        new = fn(s)
        if new is None:
            problems.append(f"{path}: could not find the place for '{label}'")
        else:
            s = new
    path.write_text(s, encoding="utf-8")

def sub_once(pattern, repl, flags=0, skip_if=None):
    def fn(s):
        if skip_if and re.search(skip_if, s):
            return s                                   # already applied
        new, n = re.subn(pattern, repl, s, count=1, flags=flags)
        return new if n else None
    return fn

def sub_n(pattern, repl, n_expected, flags=0, skip_if=None):
    def fn(s):
        if skip_if and re.search(skip_if, s):
            return s
        new, n = re.subn(pattern, repl, s, flags=flags)
        return new if n == n_expected else None
    return fn

radius = (r"^\$border-radius\s*:\s*[\d.]+px;", f"$border-radius              : {RADIUS};")

# ---------------------------------------------------------------- theme variables
edit(LIGHT, [
    ("radius", sub_once(radius[0], radius[1], re.M)),
    ("light variables", sub_once(r":root \{\n", ":root {\n"
        "    --global-border-radius              : #{$border-radius};\n"
        "    --global-btn-hover-bg               : " + HOVER_LIGHT + ";   /* hover of EVERY button */\n"
        "    --global-btn-hover-text             : #ffffff;\n"
        "    --global-btn-active-bg              : #12619e;   /* selected / pressed / current page */\n"
        "    --global-btn-active-text            : #ffffff;\n",
        skip_if=r"--global-btn-hover-bg")),
])
edit(LIGHT, [
    ("light hover colour", sub_once(r"(--global-btn-hover-bg\s*:\s*)#[0-9a-fA-F]{3,8}", lambda m: m.group(1) + HOVER_LIGHT)),
])
edit(DARK, [
    ("dark hover colour", lambda s: re.sub(r"(--global-btn-hover-bg\s*:\s*)#[0-9a-fA-F]{3,8}", lambda m: m.group(1) + HOVER_DARK, s, count=1)
        if "--global-btn-hover-bg" in s else
        re.sub(r'html\[data-theme="dark"\] \{\n', lambda m: m.group(0) + "    --global-btn-hover-bg               : " + HOVER_DARK + ";\n", s, count=1)),

    ("radius", sub_once(radius[0], radius[1], re.M)),
    ("dark variables", sub_once(r'html\[data-theme="dark"\] \{\n', 'html[data-theme="dark"] {\n'
        "    --global-btn-active-bg              : #7babb3;\n"
        "    --global-btn-active-text            : #172230;\n",
        skip_if=r"--global-btn-active-bg")),
    # the old dark-only pagination hover override is replaced by the shared variables
    ("dark pagination override", lambda s: s if ".pagination" not in s else (
        (lambda r: r[0] if r[1] else None)(re.subn(r"\n    \.pagination--pager,\s*\n    \.pagination li a \{.*?\n    \}", "", s, count=1, flags=re.S)))),
])

# ---------------------------------------------------------------- .btn family
TOGGLE = '''  /* toggle / tab / filter button: outlined, FILLED when selected (aria-pressed / aria-selected / .is-active) */

  &--toggle {
    color: var(--global-text-color) !important;
    border: 1px solid var(--global-border-color) !important;
    background-color: var(--global-code-background-color);

    &:hover {
      color: var(--global-btn-hover-text) !important;
      border-color: var(--global-btn-hover-bg) !important;
      background-color: var(--global-btn-hover-bg);
    }

    &[aria-pressed="true"],
    &[aria-selected="true"],
    &.is-active {
      color: var(--global-btn-active-text) !important;
      border-color: var(--global-btn-active-bg) !important;
      background-color: var(--global-btn-active-bg);

      &:hover {
        color: var(--global-btn-hover-text) !important;
        border-color: var(--global-btn-hover-bg) !important;
        background-color: var(--global-btn-hover-bg);
      }
    }

    &[aria-pressed="false"] {
      opacity: 0.5;

      &:hover {
        opacity: 1;
      }
    }
  }

'''
edit(BTN, [
    ("default hover", sub_once(r"background-color: mix\(white, #000, 20%\);", "background-color: var(--global-btn-hover-bg);",
                               skip_if=r"background-color: var\(--global-btn-hover-bg\);\s*\}\s*\.icon")),
    ("inverse hover", sub_once(
        r"&:hover \{\s*color: var\(--global-bg-color\) !important;\s*background-color: var\(--global-text-color\);\s*border-color: var\(--global-text-color\);\s*\}",
        "&:hover {\n      color: var(--global-btn-hover-text) !important;\n      background-color: var(--global-btn-hover-bg);\n"
        "      border-color: var(--global-btn-hover-bg) !important;\n    }",
        skip_if=r"color: var\(--global-btn-hover-text\) !important;\s*background-color: var\(--global-btn-hover-bg\);\s*border-color")),
    ("toggle modifier", lambda s: s if "&--toggle" in s else (
        s.replace("  /* social buttons */", TOGGLE + "  /* social buttons */", 1) if "  /* social buttons */" in s else None)),
])

# ---------------------------------------------------------------- no underline on button-like links
# main.scss has `.page__content a:hover { text-decoration: underline !important }`; these selectors are more specific.
NOUL = """
/* no underline on button-like links (beats `.page__content a:hover` in main.scss) */
a.btn,
a.btn:hover,
a.btn:focus,
.page__content a.btn,
.page__content a.btn:hover,
.archive a.btn:hover,
.author__urls a.btn:hover,
.page__content .pagination a:hover,
.page__content a.pagination--pager:hover {
  text-decoration: none !important;
}
"""
edit(BTN, [("no underline on buttons", lambda s: s if "no underline on button-like links" in s else s.rstrip() + "\n" + NOUL)])

# ---------------------------------------------------------------- pagination (page numbers + prev/next)
edit(NAV, [
    ("pagination hover", sub_n(
        r"background-color: var\(--global-base-color\);\s*color: #fff;\s*border-color: var\(--global-base-color\);",
        "background-color: var(--global-btn-hover-bg);\n        color: var(--global-btn-hover-text);\n        border-color: var(--global-btn-hover-bg);",
        2, skip_if=r"--global-btn-hover-bg")),
    ("pagination current", sub_once(
        r"&\.current \{\s*color: #fff;\s*background: var\(--global-base-color\);\s*\}",
        "&.current {\n        color: var(--global-btn-active-text);\n        background: var(--global-btn-active-bg);\n      }",
        skip_if=r"--global-btn-active-bg")),
])

# ---------------------------------------------------------------- CV chips had a hardcoded 4px radius
CV = root / "_sass/layout/_json_cv.scss"
if CV.exists():
    t = CV.read_text(encoding="utf-8")
    CV.write_text(re.sub(r"border-radius:\s*4px;", "border-radius: $border-radius;", t), encoding="utf-8")

if problems:
    print("DONE WITH WARNINGS:"); [print(" -", p) for p in problems]; sys.exit(1)
print("Button style applied. Review with: git diff _sass")

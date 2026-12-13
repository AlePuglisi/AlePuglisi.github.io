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

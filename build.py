#!/usr/bin/env python3
"""Writes the pages of the site from the files in content/.

Run in this folder:  python3 build.py

It needs Python 3.11 or later and nothing else. The pages it writes are part of the
repository, since the site is served as plain files.
"""

import hashlib
import html
import json
import struct
import sys
import tomllib
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CONTENT = ROOT / "content"
SITE = "https://ah96.github.io/"
OWNER = "Amar Halilovic"

# The links of the top bar: key, label, address below the root of the site.
NAV = [
    ("about", "About", ""),
    ("research", "Research", "research/"),
    ("publications", "Publications", "publications/"),
    ("papers", "Papers", "papers/"),
    ("teaching", "Teaching", "teaching/"),
    ("talks", "Talks", "talks/"),
    ("contact", "Contact", "#contact"),
]

# Letters outside ASCII are written as LaTeX commands in a BibTeX entry.
LATEX = {
    "ć": r"{\'c}", "č": r"{\v{c}}", "š": r"{\v{s}}", "ž": r"{\v{z}}", "đ": r"{\dj}",
    "ı": r"{\i}", "ş": r"{\c{s}}", "ö": r'{\"o}', "ü": r'{\"u}', "ä": r'{\"a}', "é": r"{\'e}",
    "–": "--", "’": "'", "&": r"\&",
}


def esc(text):
    return html.escape(str(text), quote=True)


def fail(message):
    sys.exit("build.py: " + message)


# ---------------------------------------------------------------- publications

def load_publications():
    with open(CONTENT / "publications.toml", "rb") as handle:
        pubs = tomllib.load(handle)["publication"]
    seen = set()
    for pub in pubs:
        for key in ("slug", "year", "venue", "title", "authors", "where", "bibtex"):
            if key not in pub:
                fail("a publication lacks '%s': %s" % (key, pub.get("title", pub)))
        if pub["slug"] in seen:
            fail("the slug '%s' is used twice" % pub["slug"])
        seen.add(pub["slug"])
        if pub.get("selected") and not pub.get("menu"):
            fail("'%s' is selected and needs a label 'menu'" % pub["slug"])
    return pubs


def to_latex(text, slug):
    out = "".join(LATEX.get(char, char) for char in text)
    if not out.isascii():
        odd = sorted({char for char in out if not char.isascii()})
        fail("no LaTeX command known for %s in '%s'. Add it to LATEX in build.py." % (" ".join(odd), slug))
    return out


def bibtex(pub):
    extra = dict(pub["bibtex"])
    kind = extra.pop("type")
    key = extra.pop("key")
    names = []
    for author in pub["authors"]:
        first, _, last = author.rpartition(" ")
        names.append(last + ", " + first if first else last)
    fields = [("title", pub["title"]), ("author", " and ".join(names))]
    for name in ("journal", "booktitle", "series", "volume", "number", "pages", "publisher"):
        if name in extra:
            fields.append((name, extra.pop(name)))
    fields.append(("year", str(pub["year"])))
    plain = []
    if pub.get("doi"):
        plain.append(("doi", pub["doi"]))
    if pub.get("arxiv"):
        plain.append(("eprint", pub["arxiv"]))
        plain.append(("archivePrefix", "arXiv"))
        if not pub.get("doi") and "url" not in extra:
            plain.append(("url", "https://arxiv.org/abs/" + pub["arxiv"]))
    if "url" in extra:
        plain.append(("url", extra.pop("url")))
    fields += [(name, value) for name, value in extra.items()]
    width = max(len(name) for name, _ in fields + plain)
    lines = ["@%s{%s," % (kind, key)]
    for name, value in fields:
        lines.append("  %s = {%s}," % (name.ljust(width), to_latex(value, pub["slug"])))
    for name, value in plain:
        lines.append("  %s = {%s}," % (name.ljust(width), value))
    lines[-1] = lines[-1].rstrip(",")
    lines.append("}")
    return "\n".join(lines)


def link_items(pub, long_labels=False):
    """The links of a publication as (label, address), the publication page first."""
    items = []
    if pub.get("doi"):
        items.append(("Publication page" if long_labels else "DOI", "https://doi.org/" + pub["doi"]))
    if pub.get("url"):
        items.append((pub.get("url_label", "Publication page"), pub["url"]))
    if pub.get("arxiv"):
        items.append(("arXiv", "https://arxiv.org/abs/" + pub["arxiv"]))
    pdf = pub.get("pdf") or ("https://arxiv.org/pdf/" + pub["arxiv"] if pub.get("arxiv") else None)
    if pdf:
        items.append(("PDF", pdf))
    for key, label in (("code", "Code"), ("demo", "Demo"), ("video", "Video")):
        if pub.get(key):
            items.append((label, pub[key]))
    return items


def image_size(path):
    """Width and height of a WebP, PNG or JPEG file, read from its first bytes."""
    data = path.read_bytes()
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        kind = data[12:16]
        if kind == b"VP8 ":
            width, height = struct.unpack("<HH", data[26:30])
            return width & 0x3FFF, height & 0x3FFF
        if kind == b"VP8L":
            bits = int.from_bytes(data[21:25], "little")
            return (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
        if kind == b"VP8X":
            return int.from_bytes(data[24:27], "little") + 1, int.from_bytes(data[27:30], "little") + 1
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return struct.unpack(">II", data[16:24])
    if data[:2] == b"\xff\xd8":
        at = 2
        while at + 9 < len(data):
            marker, length = data[at + 1], struct.unpack(">H", data[at + 2:at + 4])[0]
            if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
                height, width = struct.unpack(">HH", data[at + 5:at + 9])
                return width, height
            at += 2 + length
    fail("the size of %s cannot be read. Use WebP, PNG or JPEG." % path.relative_to(ROOT))


def thumb(pub):
    """The small picture of a paper, assets/papers/<slug>/thumb.webp, or None if there is none."""
    path = ROOT / "assets" / "papers" / pub["slug"] / "thumb.webp"
    return "assets/papers/%s/thumb.webp" % pub["slug"] if path.is_file() else None


def thumb_tag(pub, root):
    width, height = image_size(ROOT / thumb(pub))
    return '<img src="%s%s" width="%d" height="%d" alt="" loading="lazy">' % (root, thumb(pub), width, height)


def figure_html(pub, figure, root):
    """One figure of a paper: its images side by side, each opening large, and the caption below."""
    slug = pub["slug"]
    panels = figure["panels"]
    columns = figure.get("columns") or (2 if len(panels) == 4 else min(len(panels), 3))
    label = "Figure %d" % figure["number"]
    items = []
    for index, panel in enumerate(panels):
        path = ROOT / "assets" / "papers" / slug / panel["file"]
        if not path.is_file():
            fail("'%s' names the image %s, which is not in assets/papers/%s/" % (slug, panel["file"], slug))
        width, height = image_size(path)
        letter = "(%s)" % "abcdefghijklmnopqrstuvwxyz"[index] if len(panels) > 1 else ""
        name = " ".join(part for part in (label, letter) if part)
        sub = ""
        if letter:
            sub = '<span class="fig-sub"><b>%s</b> %s</span>' % (letter, esc(panel.get("caption", "")))
        items.append('<a class="fig-panel" href="{root}assets/papers/{slug}/{file}" data-figure="figure-{number}" data-name="{name}" data-sub="{text}">'
                     '<img src="{root}assets/papers/{slug}/{file}" width="{width}" height="{height}" alt="{name}" loading="lazy">{sub}</a>'
                     .format(root=root, slug=slug, file=esc(panel["file"]), number=figure["number"], name=name,
                             text=esc(panel.get("caption", "")), width=width, height=height, sub=sub))
    return """<figure class="fig{one}" id="figure-{number}">
  <div class="fig-panels fig-cols-{columns}">
    {items}
  </div>
  <figcaption><span class="fig-n">{label}</span> <span class="fig-text">{caption}</span></figcaption>
</figure>""".format(one=" fig-one" if len(panels) == 1 else "", number=figure["number"], columns=columns, items="\n    ".join(items), label=label, caption=esc(figure["caption"]))


def author_line(pub, link_owner=None):
    parts = []
    for author in pub["authors"]:
        if author == OWNER:
            parts.append('<a href="%s"><b>%s</b></a>' % (link_owner, esc(author)) if link_owner else "<b>%s</b>" % esc(author))
        else:
            parts.append(esc(author))
    return ", ".join(parts)


def paragraphs(text):
    blocks = [" ".join(block.split()) for block in text.strip().split("\n\n")]
    return "\n".join("<p>%s</p>" % esc(block) for block in blocks if block)


def entry(pub, root):
    """One publication in a list: badge, title, authors, venue, links, and the two parts that open."""
    slug = pub["slug"]
    page = "%spapers/%s/" % (root, slug)
    links = []
    panels = []
    if pub.get("abstract"):
        links.append('<button type="button" class="tag" data-panel="abs-%s" aria-expanded="false" aria-controls="abs-%s" hidden>Abs</button>' % (slug, slug))
        panels.append('<div class="pub-panel" id="abs-%s" hidden>\n%s\n</div>' % (slug, paragraphs(pub["abstract"])))
    for label, address in link_items(pub):
        links.append('<a class="tag" href="%s">%s</a>' % (esc(address), esc(label)))
    links.append('<button type="button" class="tag" data-panel="bib-%s" aria-expanded="false" aria-controls="bib-%s" hidden>Bib</button>' % (slug, slug))
    panels.append('<div class="pub-panel" id="bib-%s" hidden><pre class="bib">%s</pre></div>' % (slug, esc(bibtex(pub))))
    links.append('<a class="tag tag-page" href="%s">Page</a>' % page)
    picture = '<a class="pub-thumb" href="%s" tabindex="-1" aria-hidden="true">%s</a>' % (page, thumb_tag(pub, root)) if thumb(pub) else ""
    return "\n".join([
        '<li class="pub" id="%s">' % slug,
        '  <div class="pub-side"><span class="venue">%s</span>%s</div>' % (esc(pub["venue"]), picture),
        '  <div class="pub-main">',
        '    <p class="title"><a href="%s">%s</a></p>' % (page, esc(pub["title"])),
        '    <p class="authors">%s</p>' % author_line(pub),
        '    <p class="where">%s</p>' % esc(pub["where"]),
        '    <p class="pub-links">%s</p>' % " ".join(links),
        "    " + "\n    ".join(panels),
        "  </div>",
        "</li>",
    ])


def selected_list(pubs, root):
    chosen = [pub for pub in pubs if pub.get("selected")]
    return '<ol class="pubs">\n%s\n</ol>' % "\n".join(entry(pub, root) for pub in chosen)


# ---------------------------------------------------------------- news

NEWS_ON_START_PAGE = 5
MONTHS = ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December")


def load_news():
    with open(CONTENT / "news.toml", "rb") as handle:
        news = tomllib.load(handle)["news"]
    for item in news:
        for key in ("date", "text"):
            if key not in item:
                fail("a piece of news lacks '%s': %s" % (key, item))
        parts = item["date"].split("-")
        if len(parts) not in (2, 3) or not all(part.isdigit() for part in parts) or not 1 <= int(parts[1]) <= 12:
            fail("the date '%s' of a piece of news is not written as 2026-11 or 2026-11-17" % item["date"])
    if [item["date"] for item in news] != sorted((item["date"] for item in news), reverse=True):
        fail("the news in content/news.toml are not in order, newest first")
    return news


def news_list(news, root):
    """Pieces of news as a list: the date, written out, and the text."""
    rows = []
    for item in news:
        parts = item["date"].split("-")
        written = "%s %s" % (MONTHS[int(parts[1]) - 1], parts[0])
        if len(parts) == 3:
            written = "%d %s" % (int(parts[2]), written)
        rows.append('<li>\n  <time class="when" datetime="%s">%s</time>\n  <span class="what">%s</span>\n</li>'
                    % (item["date"], written, " ".join(item["text"].split()).replace("{{root}}", root)))
    return '<ul class="events">\n%s\n</ul>' % "\n".join(rows)


# ---------------------------------------------------------------- the frame of every page

MOON = '<svg class="icon-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>'
SUN = '<svg class="icon-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/></svg>'
BARS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'
ARROW_UP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/></svg>'


def asset_version():
    """A mark that changes with the stylesheet and the scripts, so that a browser fetches them anew."""
    digest = hashlib.sha256()
    for path in sorted((ROOT / "assets").rglob("*")):
        if path.suffix in (".css", ".js"):
            digest.update(path.read_bytes())
    return digest.hexdigest()[:8]


def top_bar(current, root, pubs):
    items = []
    for key, label, address in NAV:
        href = (root + address) or "./"
        here = ' aria-current="page"' if key == current else ""
        if key != "papers":
            items.append('<li><a href="%s"%s>%s</a></li>' % (href, here, label))
            continue
        rows = []
        for pub in pubs:
            if pub.get("selected"):
                rows.append('<li><a href="%spapers/%s/"><span>%s</span><span class="menu-venue">%s</span></a></li>'
                            % (root, pub["slug"], esc(pub["menu"]), esc(pub["venue"])))
        rows.append('<li><a class="menu-all" href="%spapers/">All papers</a></li>' % root)
        items.append('<li class="has-menu"><a href="%s"%s>%s<span class="caret" aria-hidden="true"></span></a>\n'
                     '          <ul class="menu" aria-label="Selected papers">\n            %s\n          </ul>\n        </li>'
                     % (href, here, label, "\n            ".join(rows)))
    return """<header class="topbar">
  <div class="wrap topbar-inner">
    <a class="brand" href="%s">%s</a>
    <nav aria-label="Pages" id="site-nav">
      <ul class="nav">
        %s
      </ul>
    </nav>
    <button class="menu-toggle" type="button" id="menu-toggle" aria-label="Show the pages" aria-expanded="false" aria-controls="site-nav" hidden>%s</button>
    <button class="theme-toggle" type="button" id="theme-toggle" aria-label="Switch between light and dark colours">
      %s
      %s
    </button>
  </div>
</header>""" % (root or "./", OWNER, "\n        ".join(items), BARS, MOON, SUN)


def frame(*, path, title, description, body, current, pubs, version, scripts=("site.js",), head="", image="assets/portrait.jpg"):
    root = "../" * path.count("/")
    today = date.today()
    script_tags = "\n".join('<script src="%sassets/%s?v=%s" defer></script>' % (root, name, version) for name in scripts)
    return """<!doctype html>
<!-- This file is written by build.py from the files in content/. Change those, then run build.py. -->
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{title}</title>
  <meta name="description" content="{description}">
  <meta name="author" content="{owner}">
  <link rel="canonical" href="{site}{path}">

  <meta property="og:type" content="{og_type}">
  <meta property="og:title" content="{title}">
  <meta property="og:description" content="{description}">
  <meta property="og:url" content="{site}{path}">
  <meta property="og:image" content="{site}{image}">
  <meta name="twitter:card" content="summary">

  <meta name="color-scheme" content="light dark">
  <meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
  <meta name="theme-color" content="#0a1510" media="(prefers-color-scheme: dark)">
  <link rel="icon" href="{root}assets/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="{root}assets/style.css?v={version}">
  <script>
    /* Set the stored colour theme before the first paint, so that the page does not flash. */
    document.documentElement.classList.add("js");
    try {{
      var t = localStorage.getItem("theme");
      if (t === "light" || t === "dark") document.documentElement.setAttribute("data-theme", t);
    }} catch (e) {{}}
  </script>
{head}</head>

<body>
<a class="skip" href="#main">Skip to content</a>

{top_bar}

<main id="main">

{body}

</main>

<footer class="footer">
  <div class="wrap footer-inner">
    <p>© {year} {owner}</p>
    <p>Last updated in {month}. This site sets no cookies and loads nothing from other servers.</p>
  </div>
</footer>

<a class="to-top" id="to-top" href="#top" aria-label="Back to the top">
  {arrow}
</a>

{scripts}
</body>
</html>
""".format(title=esc(title), description=esc(description), owner=OWNER, site=SITE, path=path,
           og_type="profile" if path == "" else "article" if path.startswith("papers/") and path != "papers/" else "website",
           root=root, version=version, head=head, image=image, top_bar=top_bar(current, root, pubs), body=body.strip("\n"),
           year=today.year, month=today.strftime("%B %Y"), arrow=ARROW_UP, scripts=script_tags)


# ---------------------------------------------------------------- the pages

def read_content(name):
    """A file of content/: lines 'key: value' up to the first empty line, then the HTML of the page."""
    text = (CONTENT / name).read_text(encoding="utf-8")
    top, _, body = text.partition("\n\n")
    meta = {}
    for line in top.splitlines():
        key, colon, value = line.partition(":")
        if not colon:
            fail("%s: the line '%s' at the top is not 'key: value'" % (name, line))
        meta[key.strip()] = value.strip()
    for key in ("path", "title", "description", "nav"):
        if key not in meta:
            fail("%s lacks '%s' at the top" % (name, key))
    return meta, body


def content_page(name, pubs, news, version):
    meta, body = read_content(name)
    path = meta["path"].strip("/")
    path = path + "/" if path else ""
    root = "../" * path.count("/")
    body = body.replace("{{selected}}", selected_list(pubs, root))
    body = body.replace("{{news}}", news_list(news[:NEWS_ON_START_PAGE], root)).replace("{{root}}", root)
    head = ""
    if meta.get("person"):
        person = json.loads((CONTENT / meta["person"]).read_text(encoding="utf-8"))
        head = '\n  <script type="application/ld+json">\n%s\n  </script>\n' % json.dumps(person, ensure_ascii=False, indent=2)
    scripts = tuple(meta.get("scripts", "site.js").split())
    return path, frame(path=path, title=meta["title"], description=meta["description"], body=body,
                       current=meta["nav"], pubs=pubs, version=version, scripts=scripts, head=head)


def news_page(news, pubs, version):
    body = """<section class="hero hero-page" id="top">
  <div class="wrap">
    <h1>News</h1>
  </div>
</section>

<section class="section section-list" id="list">
  <div class="wrap">
{news}
  </div>
</section>""".format(news=news_list(news, "../"))
    return "news/", frame(
        path="news/", title="News | " + OWNER, current="news", pubs=pubs, version=version, body=body,
        description="News of %s: publications, talks and teaching." % OWNER)


def publications_page(pubs, version):
    root = "../"
    years = sorted({pub["year"] for pub in pubs}, reverse=True)
    groups = []
    for year in years:
        entries = "\n".join(entry(pub, root) for pub in pubs if pub["year"] == year)
        groups.append('<div class="year-group">\n<h2 class="year">%d</h2>\n<ol class="pubs">\n%s\n</ol>\n</div>' % (year, entries))
    body = """<section class="hero hero-page" id="top">
  <div class="wrap">
    <h1>Publications</h1>
    <p class="lead">
      {count} publications from {first} to {last}: peer-reviewed articles, conference and workshop papers,
      and preprints, newest first.
      Citation counts are on
      <a href="https://scholar.google.com/citations?user=FKQdHQkAAAAJ" rel="noopener">Google Scholar</a>.
    </p>
    <div class="pub-tools" id="pub-tools" hidden>
      <label class="vh" for="pub-search">Search the publications</label>
      <input type="search" id="pub-search" placeholder="Search by title, author, venue or year" autocomplete="off" spellcheck="false">
      <p class="pub-count" id="pub-count" aria-live="polite"></p>
    </div>
  </div>
</section>

<section class="section section-list" id="list">
  <div class="wrap">
{groups}
    <p class="pub-none" id="pub-none" hidden>No publication matches the search.</p>
  </div>
</section>""".format(count=len(pubs), first=years[-1], last=years[0], groups="\n".join(groups))
    return "publications/", frame(
        path="publications/", title="Publications | " + OWNER, current="publications", pubs=pubs, version=version, body=body,
        description="Publications of %s on explainable robot navigation and explainable AI, with abstracts, links, code and BibTeX entries." % OWNER)


def papers_page(pubs, version):
    cards = []
    for pub in pubs:
        if thumb(pub):
            picture = '\n  <span class="card-img">%s</span>' % thumb_tag(pub, "../")
        else:
            picture = '\n  <span class="card-img card-img-none" aria-hidden="true"><span>%s</span></span>' % esc(pub["venue"])
        cards.append("""<li><a class="card" href="{slug}/">{picture}
  <span class="card-top"><span class="venue">{venue}</span><span class="card-year">{year}</span></span>
  <span class="card-title">{title}</span>
  <span class="card-authors">{authors}</span>
</a></li>""".format(picture=picture, slug=pub["slug"], venue=esc(pub["venue"]), year=pub["year"], title=esc(pub["title"]),
                    authors=esc(", ".join(pub["authors"]))))
    body = """<section class="hero hero-page" id="top">
  <div class="wrap">
    <h1>Papers</h1>
    <p class="lead">
      Each paper has a page of its own, with the abstract, the figures, the links to the publication, the PDF
      and the code where they exist, and the BibTeX entry.
    </p>
  </div>
</section>

<section class="section section-list">
  <div class="wrap">
    <ul class="cards">
{cards}
    </ul>
  </div>
</section>""".format(cards="\n".join(cards))
    return "papers/", frame(
        path="papers/", title="Papers | " + OWNER, current="papers", pubs=pubs, version=version, body=body,
        description="The papers of %s, each with a page of its own: abstract, figures, links to publication, PDF and code, and BibTeX entry." % OWNER)


def paper_page(pubs, index, version):
    pub = pubs[index]
    root = "../../"
    slug = pub["slug"]
    buttons = []
    for position, (label, address) in enumerate(link_items(pub, long_labels=True)):
        kind = "btn btn-primary" if position == 0 else "btn"
        buttons.append('<li><a class="%s" href="%s">%s</a></li>' % (kind, esc(address), esc(label)))
    figures = pub.get("figure", [])
    if figures:
        buttons.append('<li><a class="btn" href="#figures">Figures</a></li>')
    buttons.append('<li><a class="btn" href="#cite">BibTeX</a></li>')
    teaser = ""
    if thumb(pub):
        teaser = '\n    <a class="teaser" href="%s" aria-label="To the figures of the paper">%s</a>' % (
            "#figures" if figures else "#cite", thumb_tag(pub, root).replace(' loading="lazy"', ""))
    status = '<span class="status">%s</span>' % esc(pub["status"]) if pub.get("status") else ""

    parts = ["""<section class="hero hero-page hero-paper" id="top">
  <div class="wrap hero-paper-grid{with_teaser}">
    <div class="hero-paper-text">
      <p class="crumbs"><a href="{root}papers/">Papers</a><span aria-hidden="true">/</span><a href="{root}publications/#{slug}">Publications {year}</a></p>
      <p class="badges"><span class="venue">{venue}</span>{status}</p>
      <h1>{title}</h1>
      <p class="paper-authors">{authors}</p>
      <p class="paper-where">{where}</p>
      <ul class="links" aria-label="Links of the paper">
        {buttons}
      </ul>
    </div>{teaser}
  </div>
</section>""".format(teaser=teaser, with_teaser=" has-teaser" if teaser else "", root=root, slug=slug, year=pub["year"], venue=esc(pub["venue"]), status=status, title=esc(pub["title"]),
                     authors=author_line(pub, link_owner=root), where=esc(pub["where"]), buttons="\n        ".join(buttons))]

    if pub.get("abstract"):
        keywords = ""
        if pub.get("keywords"):
            keywords = '\n<div class="keywords"><span class="label">Keywords</span><ul class="chips">%s</ul></div>' % "".join(
                "<li>%s</li>" % esc(word) for word in pub["keywords"])
        parts.append("""<section class="section" id="abstract">
  <div class="wrap">
    <h2>Abstract</h2>
    <div class="body abstract">
{abstract}{keywords}
    </div>
  </div>
</section>""".format(abstract=paragraphs(pub["abstract"]), keywords=keywords))

    if figures:
        parts.append("""<section class="section" id="figures">
  <div class="wrap">
    <h2>Figures</h2>
    <div class="body body-wide figs">
{figures}
    </div>
  </div>
</section>""".format(figures="\n".join(figure_html(pub, figure, root) for figure in figures)))

    parts.append("""<section class="section" id="cite">
  <div class="wrap">
    <h2>Citation</h2>
    <div class="body">
      <div class="bib-box">
        <button type="button" class="copy" data-copy-from="bibtex" hidden>Copy</button>
        <pre class="bib" id="bibtex">{bibtex}</pre>
      </div>
    </div>
  </div>
</section>""".format(bibtex=esc(bibtex(pub))))

    around = []
    if index > 0:
        newer = pubs[index - 1]
        around.append('<a class="newer" href="../%s/"><span class="dir">Newer paper</span><span class="t">%s</span></a>' % (newer["slug"], esc(newer["title"])))
    if index < len(pubs) - 1:
        older = pubs[index + 1]
        around.append('<a class="older" href="../%s/"><span class="dir">Older paper</span><span class="t">%s</span></a>' % (older["slug"], esc(older["title"])))
    parts.append('<nav class="wrap" aria-label="Other papers">\n  <div class="paper-nav">\n    %s\n  </div>\n</nav>' % "\n    ".join(around))

    if pub.get("abstract"):
        description = " ".join(pub["abstract"].split())
        if len(description) > 200:
            description = description[:200].rsplit(" ", 1)[0] + " …"
    else:
        description = "%s. %s" % (", ".join(pub["authors"]), pub["where"])
    path = "papers/%s/" % slug
    return path, frame(path=path, title="%s | %s" % (pub["title"], OWNER), description=description,
                       body="\n\n".join(parts), current="papers", pubs=pubs, version=version,
                       image=thumb(pub) or "assets/portrait.jpg")


def main():
    pubs = load_publications()
    news = load_news()
    version = asset_version()
    pages = [content_page(path.name, pubs, news, version) for path in sorted(CONTENT.glob("*.html"))]
    pages.append(news_page(news, pubs, version))
    pages.append(publications_page(pubs, version))
    pages.append(papers_page(pubs, version))
    pages += [paper_page(pubs, index, version) for index in range(len(pubs))]

    written = 0
    for path, text in pages:
        target = ROOT / path / "index.html"
        target.parent.mkdir(parents=True, exist_ok=True)
        if not target.exists() or target.read_text(encoding="utf-8") != text:
            target.write_text(text, encoding="utf-8")
            written += 1
    print("%d pages, %d written anew, version mark %s" % (len(pages), written, version))

    # A folder in papers/ without a publication is left where it is and named, since it may hold files.
    known = {pub["slug"] for pub in pubs}
    for folder in sorted((ROOT / "papers").iterdir()):
        if folder.is_dir() and folder.name not in known:
            print("note: papers/%s/ belongs to no publication in content/publications.toml" % folder.name)


if __name__ == "__main__":
    main()

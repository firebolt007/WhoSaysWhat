#!/usr/bin/env python3
"""Download Jimaku SRT files whose link names contain "[cc]"."""

from __future__ import annotations

import argparse
import html.parser
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path


DEFAULT_URL = "https://jimaku.cc/entry/5744"
USER_AGENT = "jimaku-cc-downloader/1.0 (+personal subtitle downloader)"


class LinkParser(html.parser.HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.links: list[tuple[str, str]] = []
        self._href: str | None = None
        self._text: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() == "a":
            self._href = dict(attrs).get("href")
            self._text = []

    def handle_data(self, data: str) -> None:
        if self._href is not None:
            self._text.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "a" and self._href is not None:
            self.links.append((self._href, "".join(self._text).strip()))
            self._href = None
            self._text = []


def request(url: str) -> urllib.request.Request:
    return urllib.request.Request(url, headers={"User-Agent": USER_AGENT})


def find_cc_srt_links(page_url: str, page: str) -> list[tuple[str, str]]:
    parser = LinkParser()
    parser.feed(page)
    found: dict[str, str] = {}

    for href, link_name in parser.links:
        decoded_path = urllib.parse.unquote(urllib.parse.urlparse(href).path)
        filename = link_name or Path(decoded_path).name
        if "[cc]" not in filename.lower() or not filename.lower().endswith(".srt"):
            continue
        url = urllib.parse.urljoin(page_url, href)
        if urllib.parse.urlparse(url).netloc != urllib.parse.urlparse(page_url).netloc:
            continue
        found[url] = filename

    return sorted(found.items(), key=lambda item: item[1])


def safe_filename(name: str) -> str:
    # Keep Unicode titles, but prevent directory traversal and NUL/control issues.
    name = name.replace("/", "_").replace("\\", "_").replace("\0", "")
    name = "".join(char for char in name if char >= " " and char != "\x7f")
    if name in {"", ".", ".."}:
        raise ValueError("server supplied an unsafe empty filename")
    return name


def download(url: str, destination: Path, overwrite: bool) -> bool:
    if destination.exists() and not overwrite:
        print(f"skip: {destination.name}")
        return False

    temporary = destination.with_name(destination.name + ".part")
    try:
        with urllib.request.urlopen(request(url), timeout=60) as response, temporary.open("wb") as output:
            while chunk := response.read(128 * 1024):
                output.write(chunk)
        os.replace(temporary, destination)
    except Exception:
        temporary.unlink(missing_ok=True)
        raise

    print(f"saved: {destination.name}")
    return True


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path, help="directory in which to save subtitles")
    parser.add_argument("--url", default=DEFAULT_URL, help=f"Jimaku entry URL (default: {DEFAULT_URL})")
    parser.add_argument("--delay", type=float, default=0.25, help="seconds between downloads (default: 0.25)")
    parser.add_argument("--overwrite", action="store_true", help="replace files that already exist")
    parser.add_argument("--dry-run", action="store_true", help="list matches without downloading")
    args = parser.parse_args()
    if args.delay < 0:
        parser.error("--delay cannot be negative")
    return args


def main() -> int:
    args = parse_args()
    try:
        with urllib.request.urlopen(request(args.url), timeout=30) as response:
            encoding = response.headers.get_content_charset() or "utf-8"
            page = response.read().decode(encoding, errors="replace")
        links = find_cc_srt_links(args.url, page)
        if not links:
            print("No .srt links containing '[cc]' were found.", file=sys.stderr)
            return 1

        print(f"Found {len(links)} matching files.")
        if args.dry_run:
            for _, filename in links:
                print(filename)
            return 0

        args.destination.mkdir(parents=True, exist_ok=True)
        downloaded = 0
        for index, (url, filename) in enumerate(links):
            downloaded += download(url, args.destination / safe_filename(filename), args.overwrite)
            if index + 1 < len(links) and args.delay:
                time.sleep(args.delay)
        print(f"Done: downloaded {downloaded}, skipped {len(links) - downloaded}.")
        return 0
    except (OSError, ValueError, urllib.error.URLError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())

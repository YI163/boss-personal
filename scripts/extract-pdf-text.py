"""Extract text from BOSS PDF resumes.

BOSS PDFs use Identity-H fonts without ToUnicode, so `page.get_text()` returns
garbage. PyMuPDF's texttrace still exposes the original Unicode codepoint for
each glyph, which lets us reconstruct the text without OCR.
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

import pymupdf as fitz


def _char_value(ch) -> str:
    value = ch[0]
    if isinstance(value, int):
        if 0 < value <= 0x10FFFF:
            return chr(value)
        return ""
    return str(value)


KEEP_SHORT = {"GTM", "KOL", "KOC", "PR", "SEO", "SEM", "TVC", "O2O", "DTC", "UGC", "IG", "FB", "YT", "IP"}


def _is_art_span(span) -> bool:
    """BOSS PDFs contain a decorative glyph layer at the right edge."""
    chars = "".join(_char_value(ch) for ch in span.get("chars", []))
    if not chars or any(ord(c) >= 128 for c in chars):
        return False
    bbox = span.get("bbox") or (0, 0, 0, 0)
    if len(chars) >= 18 and all(ch.isalnum() or ch in "_-" for ch in chars):
        return True
    if bbox[0] < 430:
        return False
    if len(chars) >= 18:
        return True
    return len(chars) <= 4 and chars.strip() not in KEEP_SHORT


def _collapse_paired_chars(text: str) -> str:
    """Some DOCX-to-PDF conversions repeat every glyph at high density."""
    chars = list(text)
    if len(chars) < 4:
        return text
    slots = len(chars) // 2
    pairs = sum(1 for i in range(0, len(chars) - 1, 2) if chars[i] == chars[i + 1])
    if slots < 3 or pairs / slots < 0.6:
        return text
    kept = chars[::2]
    if len(chars) % 2:
        kept.append(chars[-1])
    return "".join(kept)


def _clean_line(text: str) -> str:
    value = _collapse_paired_chars(text.strip())
    pairs = re.findall(r"([\u4e00-\u9fff])\1", value)
    if len(pairs) >= 3:
        value = re.sub(r"([\u4e00-\u9fff])\1", r"\1", value)
    value = re.sub(r"^[a-z](?=\d)", "", value)
    value = re.sub(r"^[a-z](?=[\u4e00-\u9fff])", "", value)
    value = re.sub(r"(?<=\d)[a-z](?=\d)", "", value)
    value = re.sub(r"(?<=[\u4e00-\u9fff])[a-z](?=[\u4e00-\u9fff])", "", value)
    value = re.sub(r"(?<=[\u4e00-\u9fff。！？])[a-z]$", "", value)
    return value.strip()


def _is_noise_line(text: str) -> bool:
    value = text.strip()
    if not value:
        return False
    if len(value) >= 18 and value.isascii() and all(ch.isalnum() or ch in "_-" for ch in value):
        return True
    if len(value) <= 4 and value.isascii() and value not in KEEP_SHORT:
        return True
    return False


def _collect(page):
    chars = []
    spans = []
    for span in page.get_texttrace():
        if _is_art_span(span):
            continue
        span_chars = []
        for ch in span.get("chars", []):
            text = _char_value(ch)
            if not text:
                continue
            origin = ch[2]
            x, y = float(origin[0]), float(origin[1])
            item = (x, y, text)
            chars.append(item)
            span_chars.append(item)
        if span_chars:
            spans.append((span.get("bbox") or (0, 0, 0, 0), len(span_chars)))
    return chars, spans


def _render_lines(chars) -> list[str]:
    lines: dict[float, list[tuple[float, str]]] = {}
    for x, y, text in chars:
        key = round(y * 2.0) / 2.0
        lines.setdefault(key, []).append((x, text))
    result: list[str] = []
    last_y: float | None = None
    for y in sorted(lines):
        pieces = sorted(lines[y], key=lambda item: item[0])
        text = _clean_line("".join(piece[1] for piece in pieces))
        if not text or _is_noise_line(text):
            continue
        if last_y is not None and y - last_y > 4.0:
            result.append("")
        result.append(text)
        last_y = y
    return result


def extract_page(page) -> str:
    chars, spans = _collect(page)
    if not chars:
        return ""
    width = float(page.rect.width)
    mid = width * 0.28
    crossing = 0
    left_spans = 0
    right_spans = 0
    for bbox, count in spans:
        x0, _, x1, _ = bbox
        if x0 < mid < x1:
            crossing += 1
        elif x1 <= mid:
            left_spans += count
        else:
            right_spans += count
    total = len(chars)
    two_columns = (
        crossing == 0
        and left_spans >= max(8, int(total * 0.12))
        and right_spans >= max(8, int(total * 0.12))
    )
    if not two_columns:
        return "\n".join(_render_lines(chars))
    main = [item for item in chars if item[0] >= mid]
    side = [item for item in chars if item[0] < mid]
    body = _render_lines(main)
    sidebar = _render_lines(side)
    if body and sidebar:
        return "\n".join(body + [""] + sidebar)
    return "\n".join(body or sidebar)


def extract(path: Path) -> str:
    doc = fitz.open(path)
    pages = []
    for index, page in enumerate(doc):
        body = extract_page(page).strip()
        pages.append(f"--- page {index + 1} ---\n{body}")
    return "\n\n".join(pages) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("pdf", type=Path)
    parser.add_argument("-o", "--output", type=Path)
    args = parser.parse_args()
    text = extract(args.pdf)
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(text, encoding="utf-8")
        print(f"wrote {args.output} ({len(text)} chars)")
    else:
        sys.stdout.reconfigure(encoding="utf-8")
        print(text)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

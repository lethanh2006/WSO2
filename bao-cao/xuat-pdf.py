#!/usr/bin/env python3
"""Xuất BAO-CAO-CAU-HINH-C.md ra PDF khổ A4: có bìa, mục lục kèm số trang, ảnh chụp, đánh số trang.

Cách làm: markdown -> HTML (markdown-it-py) -> PDF (Chrome không giao diện, giống bấm Ctrl+P).
In hai lượt: lượt 1 để biết mỗi mục rơi vào trang nào (đọc dấu trang của PDF bằng pdftohtml),
lượt 2 điền số trang đó vào mục lục.

Cần: python3 có markdown-it-py (gói python3-markdown-it), google-chrome hoặc chromium,
pdftohtml (gói poppler-utils).

Chạy từ thư mục lab:
    python3 bao-cao/xuat-pdf.py                       # ghi BAO-CAO-CAU-HINH-C.pdf
    python3 bao-cao/xuat-pdf.py --html /tmp/bao-cao.html   # ghi thêm HTML trung gian để soi lỗi
"""
from __future__ import annotations

import argparse
import html
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unicodedata
from pathlib import Path

from markdown_it import MarkdownIt
from markdown_it.common.utils import escapeHtml
from markdown_it.token import Token

LAB = Path(__file__).resolve().parent.parent
NGUON = LAB / "BAO-CAO-CAU-HINH-C.md"
DICH = LAB / "BAO-CAO-CAU-HINH-C.pdf"
CSS = Path(__file__).resolve().parent / "pdf.css"
ANH_BIA = "bao-cao/anh/16-admin-thay-hoan-tat.png"

# Bề rộng chữ trong khối code (pt): A4 210mm trừ lề 2 x 15mm = 180mm = 510pt, trừ đệm và viền của <pre>.
BE_RONG_CODE_PT = 486
CO_CHU_CODE_PT = 7.7  # khớp pre { font-size } trong pdf.css
TI_LE_KY_TU = 0.6  # bề rộng một ký tự Noto Sans Mono, tính theo cỡ chữ
KY_TU_SO_DO = re.compile(r"[\u2500-\u257f\u25b2-\u25bc]")  # nét khung, mũi tên tam giác => khối là sơ đồ
ANH_TRONG_REPO = re.compile(r"bao-cao/anh/(\d+)-[^/]*\.png$")
URL_HOAC_MUC = re.compile(
    r"(?P<url>https?://[^\s<>()\[\]{},;\"'`]+)"
    r"|(?<![\w/])(?P<muc>[Mm]ục (?P<so>\d+(?:\.\d+)?))"
)


def loi(thong_bao: str) -> None:
    sys.exit(f"LỖI: {thong_bao}")


# ---------------------------------------------------------------- markdown -> HTML

def bo_dau(s: str) -> str:
    s = s.replace("đ", "d").replace("Đ", "D")
    return "".join(c for c in unicodedata.normalize("NFKD", s) if not unicodedata.combining(c))


def chu_tron(children: list[Token] | None) -> str:
    """Chữ thuần của một dòng inline (bỏ định dạng)."""
    ra = []
    for c in children or []:
        if c.type in ("text", "code_inline"):
            ra.append(c.content)
        elif c.type in ("softbreak", "hardbreak"):
            ra.append(" ")
        elif c.children:
            ra.append(chu_tron(c.children))
    return "".join(ra)


def tao_id(chu: str, da_dung: set[str]) -> str:
    """Id ASCII cho tiêu đề: "3.6 Access token..." -> "muc-3-6"; không có số thì bỏ dấu, nối gạch."""
    m = re.match(r"(\d+(?:\.\d+)*)\.?\s", chu)
    goc = "muc-" + m.group(1).replace(".", "-") if m else (
        re.sub(r"[^a-z0-9]+", "-", bo_dau(chu).lower()).strip("-") or "muc")
    id_, n = goc, 2
    while id_ in da_dung:
        id_, n = f"{goc}-{n}", n + 1
    da_dung.add(id_)
    return id_


def token_chu(s: str) -> Token:
    return Token("text", "", 0, content=s)


def tach_lien_ket(s: str, muc: dict[str, str]) -> list[Token]:
    """Biến URL và chữ "mục 3.6" trong đoạn văn thành liên kết bấm được trong PDF."""
    ra, vi_tri = [], 0
    for m in URL_HOAC_MUC.finditer(s):
        if m.group("url"):
            chu = m.group("url").rstrip(".:!?")
            href, het = chu, m.start() + len(chu)
        elif m.group("so") in muc:
            chu, href, het = m.group("muc"), "#" + muc[m.group("so")], m.end()
        else:
            continue
        if m.start() > vi_tri:
            ra.append(token_chu(s[vi_tri:m.start()]))
        ra += [Token("link_open", "a", 1, attrs={"href": href}), token_chu(chu),
               Token("link_close", "a", -1)]
        vi_tri = het
    if vi_tri < len(s):
        ra.append(token_chu(s[vi_tri:]))
    return ra


def sua_inline(children: list[Token], muc: dict[str, str]) -> list[Token]:
    ra: list[Token] = []
    i = 0
    while i < len(children):
        c = children[i]
        if c.type == "link_open":
            href = str(c.attrGet("href") or "")
            m = ANH_TRONG_REPO.search(href)
            if m:  # "Ảnh [08](bao-cao/anh/08-...png)" -> nhảy tới ảnh 08 ngay trong PDF
                c.attrSet("href", f"#anh-{m.group(1)}")
            elif not re.match(r"(https?:|mailto:|#)", href):
                # đường dẫn tệp trong repo: PDF không mở được, in đường dẫn thay cho liên kết
                j = i
                while children[j].type != "link_close":
                    j += 1
                ra.append(Token("tep", "", 0, content=href))
                i = j + 1
                continue
            j = i  # chép nguyên cả liên kết, không xử lý chữ bên trong
            while children[j].type != "link_close":
                j += 1
            ra += children[i:j + 1]
            i = j + 1
            continue
        if c.type == "text":
            ra += tach_lien_ket(c.content, muc)
        else:
            ra.append(c)
        i += 1
    return ra


def to_mau_dong(s: str, ngon_ngu: str) -> str:
    if ngon_ngu in ("bash", "sh", "shell"):
        m = re.search(r"(^|\s)(#.*)$", s)
        if m:
            return escapeHtml(s[:m.start(2)]) + f'<span class="cmt">{escapeHtml(m.group(2))}</span>'
        return escapeHtml(s)
    if s.startswith("== "):
        return f'<span class="nhom">{escapeHtml(s)}</span>'
    if re.match(r"Tổng: \d+ đạt, 0 lỗi", s):
        return f'<span class="tong">{escapeHtml(s)}</span>'
    ra = escapeHtml(s)
    ra = ra.replace("[ĐẠT]", '<span class="dat">[ĐẠT]</span>').replace("[LỖI]", '<span class="loi">[LỖI]</span>')
    i = ra.find(" &lt;- ")
    if i >= 0:
        ra = ra[:i] + '<span class="ly-do">' + ra[i:] + "</span>"
    return ra


def ve_code(self, tokens, idx, options, env) -> str:
    t = tokens[idx]
    ngon_ngu = (t.info or "").split()[0] if (t.info or "").strip() else ""
    dong = t.content.rstrip("\n").split("\n")
    if any(KY_TU_SO_DO.search(d) for d in dong):
        cot = max(len(d.rstrip()) for d in dong)
        co = min(CO_CHU_CODE_PT, BE_RONG_CODE_PT / (cot * TI_LE_KY_TU))
        than = "\n".join(escapeHtml(d) for d in dong)
        return f'<pre class="so-do" style="font-size:{co:.2f}pt"><code>{than}</code></pre>\n'
    phan = []
    for d in dong:
        thut = len(d) - len(d.lstrip(" "))
        phan.append(f'<span class="dong" style="--t:{thut}">{to_mau_dong(d[thut:], ngon_ngu) or " "}</span>')
    lop = ' class="ngan"' if len(dong) <= 12 else ""  # khối ngắn: không cắt ngang sang trang sau
    return f'<pre{lop}><code>{"".join(phan)}</code></pre>\n'


def ve_anh(self, tokens, idx, options, env) -> str:
    t = tokens[idx]
    src, alt = str(t.attrGet("src")), t.content
    tep = (LAB / src).resolve()
    if not tep.is_file():
        loi(f"không thấy ảnh {src}")
    m = ANH_TRONG_REPO.search(src)
    so = m.group(1) if m else ""
    id_ = f' id="anh-{so}"' if so else ""
    chu_thich = (f"<b>Ảnh {so}.</b> " if so else "") + escapeHtml(alt)
    return (f'<figure{id_}><img src="{tep.as_uri()}" alt="{escapeHtml(alt)}">'
            f"<figcaption>{chu_thich}</figcaption></figure>")


def ve_link_open(self, tokens, idx, options, env) -> str:
    href = str(tokens[idx].attrGet("href"))
    dong = "</a>"
    if re.match(r"https?://", href):
        j, chu = idx + 1, []
        while tokens[j].type != "link_close":
            chu.append(tokens[j].content)
            j += 1
        if "".join(chu) != href:  # chữ hiện khác URL: in kèm URL cho bản giấy
            hien = re.sub(r"^https?://", "", href)
            dong = f'</a><span class="url"> ({escapeHtml(hien)})</span>'
    env.setdefault("dong_lien_ket", []).append(dong)
    return f'<a href="{escapeHtml(href)}">'


def ve_link_close(self, tokens, idx, options, env) -> str:
    return env["dong_lien_ket"].pop()


def ve_tep(self, tokens, idx, options, env) -> str:
    return f'<span class="tep">{escapeHtml(tokens[idx].content)}</span>'


def tao_md() -> MarkdownIt:
    md = MarkdownIt("commonmark", {"html": True}).enable(["table", "strikethrough"])
    md.add_render_rule("fence", ve_code)
    md.add_render_rule("code_block", ve_code)
    md.add_render_rule("image", ve_anh)
    md.add_render_rule("link_open", ve_link_open)
    md.add_render_rule("link_close", ve_link_close)
    md.add_render_rule("tep", ve_tep)
    return md


def chuyen(md: MarkdownIt, van_ban: str, da_dung: set[str]) -> tuple[str, list[tuple[int, str, str]]]:
    """markdown -> (HTML, danh sách tiêu đề (cấp, chữ, id) cho mục lục)."""
    tokens = md.parse(van_ban)
    tieu_de, muc = [], {}
    for i, t in enumerate(tokens):
        if t.type == "heading_open":
            chu = chu_tron(tokens[i + 1].children).strip()
            id_ = tao_id(chu, da_dung)
            t.attrSet("id", id_)
            tieu_de.append((int(t.tag[1]), chu, id_))
            m = re.match(r"(\d+(?:\.\d+)?)\.?\s", chu)
            if m:
                muc[m.group(1)] = id_
    for i, t in enumerate(tokens):
        if t.type != "inline" or tokens[i - 1].type == "heading_open":
            continue
        t.children = sua_inline(t.children or [], muc)
        # đoạn chỉ có ảnh: bỏ thẻ <p> bao ngoài để <figure> đứng riêng
        if (tokens[i - 1].type == "paragraph_open"
                and any(c.type == "image" for c in t.children)
                and all(c.type in ("image", "softbreak") or (c.type == "text" and not c.content.strip())
                        for c in t.children)):
            tokens[i - 1].hidden = tokens[i + 1].hidden = True
    return md.renderer.render(tokens, md.options, {}), tieu_de


# ---------------------------------------------------------------- dựng trang HTML

def dung_muc_luc(muc_luc: list[tuple[int, str, str]], trang: dict[str, int]) -> str:
    dong = []
    for cap, chu, id_ in muc_luc:
        so = trang.get(id_, "00")  # lượt 1 chưa biết số trang: giữ chỗ 2 chữ số
        dong.append(f'<li class="c{cap}"><a href="#{id_}"><span class="ten">{escapeHtml(chu)}</span>'
                    f'<span class="cham"></span><span class="trang">{so}</span></a></li>')
    return f'<nav class="muc-luc"><h2 id="muc-luc">Mục lục</h2><ol>{"".join(dong)}</ol></nav>'


def chuoi_css(s: str) -> str:
    return '"' + s.replace("\\", "\\\\").replace('"', '\\"') + '"'


def dung_html(phan: dict, trang: dict[str, int]) -> str:
    return f"""<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<title>{escapeHtml(phan["tieu_de"])}</title>
<style>
{phan["css"]}
@page {{ @bottom-left {{ content: {chuoi_css(phan["chan_trang"])}; font: 7.5pt "Noto Sans", sans-serif; color: #7b8794; }} }}
@page :first {{ @bottom-left {{ content: none; }} }}
</style>
</head>
<body>
{phan["bia"]}
{dung_muc_luc(phan["muc_luc"], trang)}
<main>
{phan["than"]}
</main>
{phan["phu_luc"]}
</body>
</html>
"""


def chuan_bi(van_ban: str) -> dict:
    md = tao_md()
    m = re.match(r"# (.+?)\n\n(.+?)\n\n", van_ban, re.S)
    if not m:
        loi("báo cáo phải mở đầu bằng '# Tiêu đề', một dòng trống, rồi đoạn giới thiệu")
    tieu_de, gioi_thieu_md = m.group(1).strip(), m.group(2)
    than_md = van_ban[m.end():]
    # Mục lục viết tay trong markdown dùng liên kết kiểu GitHub; PDF có mục lục riêng kèm số trang.
    than_md = re.sub(r"^Mục lục:\n(?:\d+\. \[.*\]\(#.*\)\n)+", "", than_md, flags=re.M)

    da_dung = {"muc-luc", "dap-an", "bia"}
    gioi_thieu, _ = chuyen(md, gioi_thieu_md, da_dung)
    than, muc_luc = chuyen(md, than_md, da_dung)

    # <details> (đáp án phần tự kiểm tra) không gập được trên giấy: chuyển hết xuống phụ lục cuối tài liệu,
    # mỗi khối thành một tiểu mục "Đáp án mục N" (N là mục chứa khối đó).
    ten_pl = "Phụ lục: Đáp án phần Tự kiểm tra"
    khoi, muc_pl, cat = [], [], []
    for m in re.finditer(r"<details>\s*<summary>(.*?)</summary>(.*?)</details>", than, re.S):
        h2 = list(re.finditer(r'<h2 id="([^"]+)">(\d+)\.', than[:m.start()]))
        if not h2:
            loi("khối <details> phải nằm trong một mục có đánh số")
        id_muc, so = h2[-1].group(1), h2[-1].group(2)
        id_da = f"dap-an-{so}"
        khoi.append(f'<h3 id="{id_da}">Đáp án mục {so}</h3>'
                    f'<p>Câu hỏi ở <a href="#{id_muc}">mục {so}</a>.</p>{m.group(2)}')
        muc_pl.append((3, f"Đáp án mục {so}", id_da))
        cat.append((m.start(), m.end(), id_da))
    for dau, cuoi, id_da in reversed(cat):
        than = (than[:dau] + f'<p class="ghi-chu">Đáp án nằm ở <a href="#{id_da}">phụ lục cuối tài liệu</a>.</p>'
                + than[cuoi:])
    phu_luc = ""
    if khoi:
        phu_luc = f'<section class="phu-luc"><h2 id="dap-an">{ten_pl}</h2>{"".join(khoi)}</section>'
        muc_luc += [(2, ten_pl, "dap-an")] + muc_pl

    # cấp 1 là các "Phần" (h1 trong thân báo cáo), cấp 2 là mục, cấp 3 là tiểu mục
    muc_luc = [x for x in muc_luc if x[0] in (1, 2, 3)]
    co_phan_ii = any(cap == 1 and chu.startswith("Phần II") for cap, chu, _ in muc_luc)
    tong = re.search(r"Tổng: (\d+) đạt, (\d+) lỗi", van_ban)
    o_kiem_thu = (f"<div><b>{tong.group(1)}/{int(tong.group(1)) + int(tong.group(2))}</b>"
                  f"<span>phép thử tự động đạt<br>scripts/test-luong-c.sh</span></div>") if tong else ""
    o_phan_ii = ("<div><b>Phần II</b><span>WSO2 cho DevOps:<br>triển khai và vận hành</span></div>"
                 if co_phan_ii else "")
    chinh, _, phu = tieu_de.partition(":")
    anh_bia = LAB / ANH_BIA
    if not anh_bia.is_file():
        loi(f"không thấy ảnh bìa {ANH_BIA}")
    bia = f"""<section class="bia">
<div class="nhan">wso2-lab · báo cáo kỹ thuật</div>
<h1 id="bia">{escapeHtml(chinh.strip())}</h1>
<p class="phu-de">{escapeHtml(phu.strip())}</p>
<div class="gioi-thieu">{gioi_thieu}</div>
<div class="o-so">
{o_kiem_thu}
<div><b>1 lệnh</b><span>bật cả lab chạy nền<br>scripts/lab-up.sh</span></div>
<div><b>2 web</b><span>cổng nhân viên :3002<br>cổng quản trị :3003</span></div>
{o_phan_ii}
</div>
<figure><img src="{anh_bia.as_uri()}" alt="Cổng quản trị thấy việc đã hoàn tất">
<figcaption>Cổng quản trị sau khi nhân viên bấm "Hoàn thành": việc đã "Hoàn tất", tiến độ 100%
(ảnh 16, mục 5.3).</figcaption></figure>
</section>"""
    return {
        "tieu_de": tieu_de,
        "chan_trang": chinh.strip() + " · " + re.split(r",", phu.strip())[0],
        "css": CSS.read_text(encoding="utf-8"),
        "bia": bia,
        "than": than,
        "phu_luc": phu_luc,
        "muc_luc": muc_luc,
    }


# ---------------------------------------------------------------- in PDF

def tim_chrome() -> str:
    for ten in (os.environ.get("CHROME"), "google-chrome", "google-chrome-stable", "chromium", "chromium-browser"):
        if ten and shutil.which(ten):
            return shutil.which(ten)
    loi("không thấy Chrome/Chromium. Cài google-chrome hoặc đặt biến CHROME=/đường/dẫn/tới/chrome")


def in_pdf(chrome: str, tep_html: Path, tep_pdf: Path, ho_so: Path) -> None:
    tep_pdf.unlink(missing_ok=True)
    lenh = [chrome, "--headless", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
            f"--user-data-dir={ho_so}",            # hồ sơ riêng, không đụng Chrome bạn đang mở
            "--no-pdf-header-footer",              # bỏ đầu/chân trang mặc định (ngày giờ, URL)
            "--generate-pdf-document-outline",     # dấu trang (bookmark) theo tiêu đề
            f"--print-to-pdf={tep_pdf}", tep_html.as_uri()]
    kq = subprocess.run(lenh, capture_output=True, text=True, timeout=300)
    if not tep_pdf.is_file() or tep_pdf.stat().st_size == 0:
        loi("Chrome không in ra PDF:\n" + kq.stderr[-2000:])


def chuan_hoa(s: str) -> str:
    return re.sub(r"\s+", "", unicodedata.normalize("NFC", html.unescape(s))).lower()


def trang_cua_tieu_de(tep_pdf: Path, muc_luc: list[tuple[int, str, str]]) -> dict[str, int]:
    """Đọc dấu trang của PDF (Chrome sinh từ các thẻ h1..h6) để biết mỗi mục ở trang nào."""
    xml = subprocess.run(["pdftohtml", "-xml", "-i", "-q", "-stdout", str(tep_pdf)],
                         capture_output=True, text=True, check=True).stdout
    dau_trang = [(chuan_hoa(chu), int(so)) for so, chu in re.findall(r'<item page="(\d+)">(.*?)</item>', xml, re.S)]
    trang, vi_tri = {}, 0
    for _, chu, id_ in muc_luc:
        khoa = chuan_hoa(chu)
        for k in range(vi_tri, len(dau_trang)):
            if dau_trang[k][0] == khoa:
                trang[id_], vi_tri = dau_trang[k][1], k + 1
                break
        else:
            loi(f"không tìm thấy mục '{chu}' trong dấu trang của PDF. Nếu dấu trang có tên mục lặp đôi, "
                "xem ghi chú padding-top của h2, h3 trong bao-cao/pdf.css")
    return trang


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--html", type=Path, help="ghi thêm HTML trung gian ra đường dẫn này")
    args = p.parse_args()
    if not shutil.which("pdftohtml"):
        loi("thiếu pdftohtml (gói poppler-utils)")
    chrome = tim_chrome()
    phan = chuan_bi(NGUON.read_text(encoding="utf-8"))

    with tempfile.TemporaryDirectory(prefix="xuat-pdf-") as tam:
        tam = Path(tam)
        tep_html, tep_pdf = tam / "bao-cao.html", tam / "bao-cao.pdf"
        trang: dict[str, int] = {}
        for luot in range(1, 4):
            tep_html.write_text(dung_html(phan, trang), encoding="utf-8")
            print(f"Lượt {luot}: in PDF bằng {Path(chrome).name}...")
            in_pdf(chrome, tep_html, tep_pdf, tam / "ho-so-chrome")
            moi = trang_cua_tieu_de(tep_pdf, phan["muc_luc"])
            if moi == trang:
                break  # số trang trong mục lục đã khớp với PDF vừa in
            trang = moi
        else:
            loi("số trang trong mục lục vẫn chưa ổn định sau 3 lượt in")
        if args.html:
            shutil.copy(tep_html, args.html)
            print(f"Đã ghi HTML trung gian: {args.html}")
        shutil.copy(tep_pdf, DICH)

    so_trang = re.search(r"Pages:\s+(\d+)", subprocess.run(["pdfinfo", str(DICH)], capture_output=True,
                                                            text=True).stdout or "")
    print(f"Đã ghi {DICH.relative_to(LAB)}: {so_trang.group(1) if so_trang else '?'} trang, "
          f"{DICH.stat().st_size / 1e6:.1f} MB, mục lục có {len(phan['muc_luc'])} mục")


if __name__ == "__main__":
    main()

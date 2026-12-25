"""Build docs/slides/diem-dau-nguoi-dung.pptx: the Design Thinking deck, 31 slides.

    python docs/slides/tools/build_deck.py

Template, cover and closing come from bao-cao-tien-do.pptx; every number comes from
docs/research/pain-points.md; pictures come from docs/slides/anh-man-hinh/ and videos from docs/slides/video/.
With a local tools/bia.json ({"sinh_vien": ..., "gvhd": ...}) it also writes a copy with that cover; git ignores both.
"""
import json
import re
import subprocess
import sys
import tempfile
from collections import defaultdict
from pathlib import Path

from PIL import Image
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Emu, Inches, Pt

sys.stdout.reconfigure(encoding='utf-8')
REPO = Path(__file__).resolve().parents[3]
SLIDES = REPO / 'docs/slides'
SHOTS = SLIDES / 'anh-man-hinh'
VIDEOS = SLIDES / 'video'
OUT = SLIDES / 'diem-dau-nguoi-dung.pptx'
DOC = (REPO / 'docs/research/pain-points.md').read_text(encoding='utf-8')

RED, GOLD, DARK, GRAY = 'C02034', 'E8AC32', '333333', '5F5F5F'
PINK, LIGHT, WHITE = 'FBECEE', 'F6F3F3', 'FFFFFF'
MIN_PT = 12
rgb = RGBColor.from_string
CENTER, RIGHT, LEFT = PP_ALIGN.CENTER, PP_ALIGN.RIGHT, PP_ALIGN.LEFT
MID, TOP = MSO_ANCHOR.MIDDLE, MSO_ANCHOR.TOP
RECT, OVAL, ROUND = MSO_SHAPE.RECTANGLE, MSO_SHAPE.OVAL, MSO_SHAPE.ROUNDED_RECTANGLE

# ---------------------------------------------------------------- data from the document
GROUPS = ['SV', 'NN', 'DP', 'ĐĐ', 'CT', 'KT', 'LĐ', 'VK', 'DL', 'BN', 'HD', 'LT']


def table_rows(text):
    for line in text.splitlines():
        if line.startswith('|'):
            yield [c.strip() for c in line.strip().strip('|').split('|')]


def section(n):
    return re.search(rf'^## {n}\. .*?(?=^## \d+\. |\Z)', DOC, flags=re.M | re.S).group(0)


pains = {}
for c in table_rows(section(4)):
    if re.fullmatch(r'[A-IK]\d{2}', c[0]):
        reach = 12 if c[2].startswith('Tất cả') else len([g for g in GROUPS if re.search(rf'(?<!\w){g}(?!\w)', c[2])])
        pains[c[0]] = dict(text=c[1], stages=re.findall(r'S\d', c[3]), S=int(c[7]), reach=max(reach, 1), level=c[4][0])
feats = {c[0]: dict(status=c[2], pains=re.findall(r'\b[A-IK]\d{2}\b', c[3])) for c in table_rows(section(6)) if re.fullmatch(r'[TL]\d{2}', c[0])}
backlog = {c[0]: re.findall(r'\b[A-IK]\d{2}\b', c[3] if len(c) == 7 else c[2]) for c in table_rows(section(7)) if re.fullmatch(r'N\d{2}', c[0])}
score = lambda p: pains[p]['S'] * pains[p]['reach']
top_rows = [r for r in table_rows(re.search(r'<!--TOP10-->(.*?)<!--/TOP10-->', DOC, flags=re.S).group(1)) if r[0].isdigit()]
cov = {k: int(v) for k, v in re.findall(r'<!--(COV_\w+)-->\+?(\d+)', DOC)}
levels = re.search(r'Mức bằng chứng A / B / C \| (\d+) / (\d+) / (\d+)', DOC).groups()
NP = len(pains)
assert sum(cov.values()) == NP and cov['COV_PR'] == 0, cov  # a waiting PR needs its own colour on the coverage slide

SHORT = {
    'H01': 'Chậm tàu không được báo trước', 'B01': 'Không biết tàu đang ở đâu', 'F01': 'Biển báo chủ yếu tiếng Việt',
    'A03': 'Ga dọc đường không có giờ đến', 'C01': 'Quá nhiều kênh bán vé', 'C02': 'Trang giả, lừa đặt cọc vé',
    'H02': 'Thiên tai dừng tàu hàng loạt', 'A04': 'Thông tin rải rác, mâu thuẫn', 'B02': 'Tàu đêm: sợ lỡ ga xuống',
    'A01': 'Bảng giờ dài, khó dò', 'G02': 'Kỹ năng số thấp', 'A10': 'Thiếu thông tin tiện ích ga', 'A08': 'Tên ga không thống nhất',
    'G01': 'Nhiều bước, nhiều ô nhập', 'F03': 'Gõ không dấu, sai chính tả', 'E01': 'Khó so sánh các tàu', 'A02': 'Nhầm ngày với tàu chạy qua đêm',
    'B09': 'Lên giữa đường: nhầm ngày tàu', 'F07': 'Không hiểu ký hiệu trên bảng giờ', 'A11': 'Ga nhỏ: khó biết tàu nào dừng',
    'A07': 'Không hỏi được bằng lời thường', 'A12': 'Lo AI "bịa" giờ tàu', 'H04': 'Người đón chờ hàng giờ ở ga',
    'A09': 'Không rõ dữ liệu cũ hay mới', 'H07': 'Không biết khi nào thông tuyến', 'H08': 'Trật bánh, sạt lở làm tắc tuyến',
    'B03': 'Khó hình dung tuyến đường', 'B10': 'Tuyến nhánh khó tra', 'D03': 'Tàu du lịch, tuyến khác khó tìm', 'H09': 'Đến ga muộn, lỡ tàu',
    'B06': 'Mất sóng trong hầm, trên đèo', 'G06': 'Không dùng được khi mất mạng', 'H10': 'Người đón không nhận được tin', 'I04': 'Khó gửi chuyến cho gia đình',
    'I08': 'Cha mẹ không tự theo dõi được', 'C10': 'Đặt vé hộ người thân', 'F05': 'Khách nước ngoài cần tiếng Anh', 'G08': 'Màn hình chói ban đêm',
    'G03': 'Chữ nhỏ, khó tiếp cận', 'G09': 'Dùng một tay, vướng hành lý', 'G05': 'Máy cũ, mạng chậm', 'G12': 'Không biết app làm được gì',
    'G10': 'Lo bị thu thập dữ liệu', 'B04': 'Không biết vào cửa ga nào', 'B05': 'Ga xa điểm đến',
}
short = lambda p: SHORT.get(p) or re.split(r'[;:]| \(', pains[p]['text'])[0].strip()

# ---------------------------------------------------------------- drawing helpers (inches)
prs = Presentation(SLIDES / 'bao-cao-tien-do.pptx')
sld_ids = prs.slides._sldIdLst
for sid in list(sld_ids)[1:-1]:  # keep the cover and the closing slide
    prs.part.drop_rel(sid.rId)
    sld_ids.remove(sid)
prs.part.rename_slide_parts([sid.rId for sid in sld_ids])  # else a new slide takes the closing slide's file name
LAYOUT = next(l for l in prs.slide_layouts if l.name == '1_Section Header')
X0, W0, Y0, Y1 = 0.3, 9.4, 1.0, 6.68  # content area: under the gold line, above the footer
E = lambda v: Emu(int(v * 914400))


def new_slide(title, notes):
    s = prs.slides.add_slide(LAYOUT)
    for ph in list(s.placeholders):
        if ph.placeholder_format.idx != 0:
            ph._element.getparent().remove(ph._element)
    s.shapes.title.text = title
    s.notes_slide.notes_text_frame.text = notes
    text(s, 9.1, 7.1, 0.62, 0.3, str(len(prs.slides) - 1), size=12, bold=True, color=RED, align=RIGHT)
    return s


def box(s, x, y, w, h, fill, shape=ROUND, radius=0.08):
    b = s.shapes.add_shape(shape, E(x), E(y), E(w), E(h))
    b.fill.solid()
    b.fill.fore_color.rgb = rgb(fill)
    b.line.fill.background()
    b.shadow.inherit = False
    if shape == ROUND:
        b.adjustments[0] = radius
    return b


def text(s, x, y, w, h, parts, size=14, color=DARK, bold=False, align=LEFT, anchor=TOP, margin=0.05):
    """parts: a string, or a list of paragraphs; a paragraph is a string or a list of (text, options)."""
    tb = s.shapes.add_textbox(E(x), E(y), E(w), E(h))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = anchor
    tf.margin_left = tf.margin_right = Inches(margin)
    tf.margin_top = tf.margin_bottom = Inches(0.02)
    for i, para in enumerate(parts if isinstance(parts, list) else [parts]):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        runs = para if isinstance(para, list) else [(para, {})]
        for t, o in runs:
            r = p.add_run()
            r.text = t
            pt = o.get('size', size)
            assert pt >= MIN_PT, f'{pt} pt: {t}'
            r.font.size = Pt(pt)
            r.font.bold = o.get('bold', bold)
            r.font.color.rgb = rgb(o.get('color', color))
        if runs[0][1].get('space'):
            p.space_before = Pt(runs[0][1]['space'])
    return tb


def badge(s, x, y, label, fill=RED, d=0.28, size=12):
    box(s, x, y, d, d, fill, OVAL)
    text(s, x, y, d, d, label, size=size, bold=True, color=WHITE, align=CENTER, anchor=MID, margin=0)


def tag(s, label, waiting):
    w = 0.3 + 0.092 * len(label)
    box(s, 9.72 - w, 0.17, w, 0.34, GOLD if waiting else WHITE, radius=0.5)
    text(s, 9.72 - w, 0.17, w, 0.34, label, size=12, bold=True, color=DARK if waiting else RED, align=CENTER, anchor=MID, margin=0)


def table(s, y, widths, head, rows, row_h, size=12):
    t = s.shapes.add_table(len(rows) + 1, len(head), E(X0), E(y), E(sum(widths)), E(row_h * (len(rows) + 1))).table
    for j, w in enumerate(widths):
        t.columns[j].width = E(w)
    for i, r in enumerate([head] + rows):
        t.rows[i].height = E(row_h)
        for j, v in enumerate(r):
            c = t.cell(i, j)
            v, color = v if isinstance(v, tuple) else (v, None)
            c.text = v
            c.fill.solid()
            c.fill.fore_color.rgb = rgb(RED if i == 0 else PINK if i % 2 else WHITE)
            c.margin_left = c.margin_right = Inches(0.06)
            c.margin_top = c.margin_bottom = Inches(0.02)
            c.vertical_anchor = MID
            for p in c.text_frame.paragraphs:
                for run in p.runs:
                    run.font.size = Pt(size)
                    run.font.bold = i == 0 or j == 0 or color is not None
                    run.font.color.rgb = rgb(WHITE if i == 0 else color or (RED if j == 0 else DARK))


def picture(s, file, x, y, w, marks=()):
    path = SHOTS / file
    im = Image.open(path)
    h = w * im.height / im.width
    pic = s.shapes.add_picture(str(path), E(x), E(y), E(w), E(h))
    pic.line.color.rgb = rgb('BDBDBD')
    pic.line.width = Pt(0.75)
    row = re.search(rf'\| \[{re.escape(file)}\]\(.+?\) \| (.+?) \| (.+?) \|', SHOT_LIST)
    assert row, f'{file} is not in danh-sach.md'
    pic._element.nvPicPr.cNvPr.set('descr', row.group(1))
    for n, fy in marks:
        badge(s, x - 0.24, y + h * fy - 0.14, str(n))
    return h


CLIP_AT = {'android': 1, 'ios': 1, 'web-app': 55, 'admin': 12}  # seconds: the still a video shows before it plays
SHOT_LIST = (SHOTS / 'danh-sach.md').read_text(encoding='utf-8')

# ================================================================ 1 cover
cover = prs.slides[0]
for sh in cover.shapes:
    if sh.has_text_frame and sh.text_frame.text.startswith('Báo cáo tiến độ'):
        runs = sh.text_frame.paragraphs[0].runs
        runs[0].text = 'Design Thinking: từ điểm đau đến tính năng'
        for r in runs[1:]:
            r.text = ''
cover.notes_slide.notes_text_frame.text = (
    'Phần này đi trọn năm bước Design Thinking: từ vấn đề thật của hành khách đến từng tính năng đã làm, kèm ảnh chụp ứng dụng. '
    'Tài liệu đầy đủ ở docs/research/pain-points.md trong kho mã.')

# ================================================================ 2 scope
s = new_slide('Phạm vi: ứng dụng chỉ để tra cứu',
    'Em nói rõ phạm vi trước. Ứng dụng giúp tra cứu: tìm tàu, xem giờ, xem ga, hỏi Bol, theo dõi tàu và sự cố. '
    'Khi hành khách muốn mua vé, ứng dụng dẫn sang dsvn.vn, trang chính thức của Đường sắt Việt Nam, và dừng ở đó. '
    'Ứng dụng không bán vé, không giữ chỗ, không thu tiền, không hiện giá vé và không hỏi giấy tờ của hành khách. '
    'Vị trí tàu và sự cố là số liệu ước tính từ nguồn mô phỏng, vì đường sắt chưa công bố dữ liệu này.')
cols = [('ỨNG DỤNG LÀM', RED, PINK, ['Tìm tàu theo ga đi, ga đến, ngày', 'So sánh giờ đi, giờ đến', 'Xem từng ga trên đường', 'Hỏi Bol bằng lời thường', 'Theo dõi tàu, xem sự cố', 'Xem tàu trên bản đồ']),
        ('ỨNG DỤNG DẪN ĐẾN', GOLD, LIGHT, ['dsvn.vn, trang bán vé chính thức', 'Nói trước cần chọn chặng nào, ngày nào, tàu nào', 'Việc mua vé diễn ra trên dsvn.vn, ngoài ứng dụng']),
        ('ỨNG DỤNG KHÔNG LÀM', GRAY, LIGHT, ['Không bán vé, không giữ chỗ', 'Không thu tiền', 'Không có giá vé và chỗ trống', 'Không hỏi giấy tờ hành khách'])]
for i, (head, col, fill, items) in enumerate(cols):
    x = X0 + i * 3.2
    box(s, x, 1.15, 3.0, 4.1, fill)
    box(s, x, 1.15, 3.0, 0.55, col, radius=0.2)
    text(s, x, 1.15, 3.0, 0.55, head, size=15, bold=True, color=WHITE if col != GOLD else DARK, align=CENTER, anchor=MID)
    text(s, x + 0.12, 1.82, 2.78, 3.4, [[('• ' + t, {'space': 9})] for t in items], size=16)
box(s, X0, 5.45, W0, 1.1, RED)
text(s, X0 + 0.2, 5.45, W0 - 0.4, 1.1, [[('Vì sao chỉ tra cứu?', {'bold': True, 'size': 16})],
     [('Kênh bán vé chính thức đã có. Điều còn thiếu là một nơi trả lời nhanh, nói rõ giờ nào là ước tính.', {'space': 3})]], size=15, color=WHITE, anchor=MID)

# ================================================================ 3 method
s = new_slide('Phương pháp: năm bước Design Thinking (ET3262)',
    'Em đi theo năm bước trong sách của Woolery mà học phần giới thiệu. Thấu cảm và Xác định dựa trên nguồn thứ cấp: báo chí, văn bản, dữ liệu chính thức. '
    'Bước Kiểm tra mới có kế hoạch, chưa làm với người dùng thật. Ứng dụng được xây trước rồi mới phân tích, nên có rủi ro thiên kiến xác nhận; '
    'để bớt rủi ro, em lập danh mục theo hành trình chứ không theo tính năng, và có hẳn một nhóm điểm đau do chính ứng dụng gây ra.')
stages = [('Thấu cảm', '12 nhóm người dùng, 9 giai đoạn'), ('Xác định', f'{NP} điểm đau, 8 câu hỏi'), ('Ý tưởng', '13 nhóm tính năng'),
          ('Mẫu thử', 'Ứng dụng chạy thật, có ảnh'), ('Kiểm tra', 'Mới có kế hoạch')]
for i, (name, desc) in enumerate(stages):
    x, done = X0 + i * 1.9, i < 4
    c = box(s, x, 1.2, 1.88, 0.62, RED if done else GRAY, MSO_SHAPE.CHEVRON if i else MSO_SHAPE.PENTAGON)
    text(s, x + 0.2, 1.2, 1.5, 0.62, name, size=15, bold=True, color=WHITE, align=CENTER, anchor=MID, margin=0)
    text(s, x + 0.02, 1.9, 1.75, 0.55, desc, size=13, align=CENTER)
    text(s, x + 0.02, 2.45, 1.75, 0.3, 'đã làm' if done else 'chưa làm', size=13, bold=True, color=RED if done else GRAY, align=CENTER)
box(s, X0, 3.05, 4.6, 3.5, LIGHT)
text(s, X0 + 0.15, 3.15, 4.3, 0.35, 'MỨC BẰNG CHỨNG CỦA ĐIỂM ĐAU', bold=True)
for j, (lvl, desc) in enumerate([('A', 'Dữ liệu chính thức, văn bản, báo chính thống'), ('B', 'Nguồn thứ cấp, có thể thiên lệch'), ('C', 'Giả thuyết, cần kiểm định')]):
    y, col = 3.7 + j * 0.92, [RED, 'B07A10', GRAY][j]
    badge(s, X0 + 0.2, y, lvl, col, d=0.55, size=17)
    text(s, X0 + 0.85, y - 0.05, 2.85, 0.65, desc, anchor=MID)
    text(s, X0 + 3.65, y - 0.05, 0.8, 0.65, levels[j], size=22, bold=True, color=col, align=RIGHT, anchor=MID)
box(s, 5.1, 3.05, 4.6, 3.5, PINK)
text(s, 5.25, 3.15, 4.3, 3.3, [[('MỨC NGHIÊM TRỌNG', {'bold': True, 'color': RED})],
     [('S = Tần suất × Tác động', {'bold': True, 'size': 18, 'space': 8})],
     [('Tần suất 1–3: hiếm gặp đến hầu như mỗi chuyến', {'space': 6})], [('Tác động 1–3: phiền đến lỡ tàu, mất tiền', {'space': 3})],
     [('Thứ tự ưu tiên = S × số nhóm bị ảnh hưởng', {'bold': True, 'space': 10})],
     [('Giới hạn: chưa có khảo sát hay phỏng vấn.', {'space': 10, 'color': GRAY})]])

# ================================================================ 4 users
s = new_slide('Thấu cảm: mười hai nhóm người dùng',
    'Ba nhóm chính là sinh viên, khách nước ngoài và người dân địa phương. Quan trọng nhất trong các nhóm bổ sung là người đón, tiễn: '
    'họ không đi tàu nhưng cần giờ đến thật, đúng là "hành khách ở ga" trong tình huống RailWatch của bài giảng. '
    'Người lần đầu đi tàu là lăng kính chung cho mọi nhóm. Nhóm bệnh nhân là giả thuyết mức C.')
groups = [('SV', 'Sinh viên', 'Về quê dịp lễ, Tết', 'p'), ('NN', 'Khách nước ngoài', 'Không đọc tiếng Việt', 'p'), ('DP', 'Người địa phương', 'Công tác, gia đình, ga nhỏ', 'p'),
          ('ĐĐ', 'Người đón, tiễn', 'Không đi tàu, cần giờ đến', 'a'), ('CT', 'Người cao tuổi', 'Chữ nhỏ khó đọc', 'a'), ('KT', 'Người khuyết tật', 'Cần trình đọc màn hình', 'a'),
          ('LĐ', 'Lao động về quê Tết', 'Đi lúc cao điểm', 'a'), ('VK', 'Việt kiều', 'Số điện thoại nước ngoài', 'a'), ('DL', 'Khách trải nghiệm', 'Thích cung đường đẹp', 'a'),
          ('BN', 'Bệnh nhân, người nhà', 'Người nhà theo dõi từ xa', 'a'), ('HD', 'Hướng dẫn viên', 'Điều phối cả đoàn', 's'), ('LT', 'Lần đầu đi tàu', 'Lăng kính cho mọi nhóm', 's')]
for i, (code, name, desc, kind) in enumerate(groups):
    r, c = divmod(i, 3)
    x, y = X0 + c * 3.2, 1.15 + r * 1.25
    fill, col = {'p': (PINK, RED), 'a': (LIGHT, 'B07A10'), 's': (LIGHT, GRAY)}[kind]
    box(s, x, y, 3.0, 1.12, fill)
    badge(s, x + 0.12, y + 0.22, code, col, d=0.68, size=16)
    text(s, x + 0.85, y, 2.12, 1.12, [[(name, {'bold': True, 'size': 14})], [(desc, {'size': 13, 'color': GRAY, 'space': 2})]], anchor=MID)
for j, (lab, col) in enumerate([('Nhóm chính', RED), ('Nhóm bổ sung', 'B07A10'), ('Thứ cấp, lăng kính', GRAY)]):
    box(s, X0 + j * 2.4, 6.33, 0.18, 0.18, col, OVAL)
    text(s, X0 + 0.22 + j * 2.4, 6.25, 2.1, 0.32, lab, size=13, color=GRAY)

# ================================================================ 5 journey
by = defaultdict(list)
for pid, v in pains.items():
    if not pid.startswith('K'):  # K = pains the app itself causes, not part of the journey
        for st in set(v['stages']):
            by[int(st[1])].append(pid)
tot = {k: sum(pains[p]['S'] for p in v) for k, v in by.items()}
SN = ['Khám phá', 'Tra cứu', 'So sánh', 'Đặt vé', 'Trước đi', 'Tại ga', 'Trên tàu', 'Đến nơi', 'Sự cố']
heavy = sorted(tot, key=lambda k: -tot[k])[:3]
s = new_slide('Thấu cảm: bản đồ hành trình',
    'Hành trình có tám giai đoạn và một giai đoạn xuyên suốt là sự cố. Màu càng đậm thì tổng mức nghiêm trọng của các điểm đau càng lớn. '
    f'Ba giai đoạn nặng nhất là {", ".join(SN[k - 1].lower() for k in heavy)}. '
    'Riêng giai đoạn đặt vé diễn ra ngoài ứng dụng: ở đó ứng dụng chỉ dẫn hành khách đến đúng trang chính thức. '
    'Ứng dụng tập trung vào tra cứu, lúc trên tàu và khi có sự cố; tại ga và lúc đến nơi phần lớn còn nằm trong backlog. Tổng điểm không tính nhóm K, là điểm đau do chính ứng dụng gây ra, và các điểm đau có ở mọi giai đoạn.')
text(s, X0, 0.98, W0, 0.32, 'Màu càng đậm, tổng mức nghiêm trọng S của giai đoạn càng lớn', size=14, bold=True)
mx, mn = max(tot.values()), min(tot.values())
for i in range(9):
    k, x = i + 1, X0 + i * 1.05
    t = (tot[k] - mn) / (mx - mn)
    a, b = rgb(PINK), rgb(RED)
    fill = '%02X%02X%02X' % tuple(round(a[n] + (b[n] - a[n]) * t) for n in range(3))
    fg = WHITE if t > 0.45 else DARK
    text(s, x, 1.36, 1.0, 0.55, [[(f'S{k}', {'bold': True, 'color': RED})], SN[i]], size=13, align=CENTER, margin=0)
    box(s, x, 1.95, 1.0, 1.15, fill, RECT)
    text(s, x, 1.95, 1.0, 1.15, [[(str(tot[k]), {'bold': True, 'size': 22})], f'{len(by[k])} mục'], size=13, color=fg, align=CENTER, anchor=MID, margin=0)
    text(s, x, 3.15, 1.0, 0.75, [[(p, {})] for p in sorted(by[k], key=lambda p: (-score(p), p))[:3]], size=13, bold=True, align=CENTER, margin=0)
box(s, X0 + 3 * 1.05 - 0.03, 3.95, 1.06, 0.36, GRAY, radius=0.3)
text(s, X0 + 3 * 1.05 - 0.03, 3.95, 1.06, 0.36, 'ngoài app', size=13, bold=True, color=WHITE, align=CENTER, anchor=MID, margin=0)
text(s, X0 + 4.4, 3.95, 5.0, 0.36, 'Ba mã dưới mỗi cột: điểm đau ưu tiên cao nhất', size=13, color=GRAY, anchor=MID)
box(s, X0, 4.45, W0, 2.1, LIGHT, radius=0.05)
legend = []
for k in sorted(tot, key=lambda k: -tot[k]):
    legend += [p for p in sorted(by[k], key=lambda p: (-score(p), p))[:3] if p not in legend]
legend = sorted(legend[:14], key=lambda p: -score(p))
for col in range(2):
    text(s, X0 + 0.15 + col * 4.65, 4.55, 4.5, 1.95, [[(p + '  ', {'bold': True, 'color': RED}), (short(p), {})] for p in legend[col * 7:col * 7 + 7]], size=14)

# ================================================================ 6 top ten
s = new_slide('Xác định: mười điểm đau hàng đầu',
    'Mười điểm đau xếp theo mức nghiêm trọng nhân số nhóm bị ảnh hưởng. Đứng đầu là chậm tàu không được báo trước và không biết tàu đang ở đâu. '
    'Ba con số bên phải có nguồn, kiểm tra ngày 18/12/2026: năm 2025 thiên tai làm dừng 121 đoàn tàu khách, theo Bộ Xây dựng; trang vé nhái đội giá 8 đến 10 phần trăm, theo VOH; '
    'và trong dữ liệu chính thức em lấy về, cả 229 điểm dừng dọc đường của SE1 đến SE10 chỉ có giờ đi.')
text(s, X0, 0.98, W0, 0.32, 'Thứ tự = mức nghiêm trọng S × số nhóm bị ảnh hưởng', size=14, bold=True)
for i, (_, pid, _, S, reach, lvl, _) in enumerate(top_rows):
    y = 1.38 + i * 0.52
    box(s, X0, y, 5.9, 0.46, PINK if i < 3 else LIGHT)
    text(s, X0, y, 0.45, 0.46, str(i + 1), size=15, bold=True, color=RED, align=CENTER, anchor=MID, margin=0)
    text(s, X0 + 0.42, y, 4.2, 0.46, [[(pid + '  ', {'bold': True, 'color': RED}), (short(pid), {})]], anchor=MID)
    text(s, X0 + 4.45, y, 1.4, 0.46, [[(f'{S}×{reach}', {'bold': True}), (f'  mức {lvl}', {'size': 12, 'color': GRAY})]], align=RIGHT, anchor=MID)
for j, (big, desc, src) in enumerate([('121', 'đoàn tàu khách dừng vì thiên tai năm 2025', 'Bộ Xây dựng, 12/2025'), ('+8–10%', 'giá vé trên trang nhái', 'VOH, 11/2024'),
                                      ('229/229', 'điểm dừng dọc đường của SE1–SE10 chỉ có giờ đi', 'giotaugiave, 11/2026')]):
    y, first = 1.38 + j * 1.75, j == 0
    box(s, 6.4, y, 3.3, 1.63, RED if first else LIGHT)
    text(s, 6.5, y, 3.1, 1.63, [[(big, {'bold': True, 'size': 28, 'color': WHITE if first else RED})], [(desc, {})], [('Nguồn: ' + src, {'size': 12, 'space': 3})]],
         color=WHITE if first else DARK, anchor=MID)

# ================================================================ 7 needs -> questions
s = new_slide('Xác định: từ nhu cầu đến câu hỏi',
    'Từ các điểm đau, em viết tám câu nhu cầu, rồi đổi thành câu hỏi "Làm thế nào để". Slide này chọn sáu câu dẫn thẳng đến tính năng; đủ tám câu ở mục 5 của tài liệu. '
    'Câu hỏi về mua vé có câu trả lời là dẫn đường, không phải bán vé.')
needs = [('Người đón tàu', 'cần giờ đến thật, vì giờ trên vé không tính chậm tàu', 'người không đi tàu vẫn biết tàu ở đâu, khi nào đến?'),
         ('Khách lên giữa đường', 'cần đúng ngày, vì bảng giờ tính từ ga đầu', 'ngày và giờ luôn theo góc nhìn của người lên tàu?'),
         ('Người mua vé lần đầu', 'cần biết kênh chính thức, vì sợ trang giả', 'đường đến kênh chính thức ngắn hơn đến trang giả?'),
         ('Khách khi có sự cố', 'cần biết chuyện gì đang xảy ra, bao giờ thông tuyến', 'sự cố được kể theo từng giai đoạn?'),
         ('Mọi người dùng', 'cần tin số liệu là thật, vì các nguồn mâu thuẫn', 'mỗi con số cho biết nó cũ hay mới, thật hay ước tính?'),
         ('Người cao tuổi', 'cần tự dùng được, vì chữ nhỏ và nhiều bước', 'việc quan trọng nhất chỉ cần một câu hỏi, một chạm?')]
text(s, X0, 0.98, 4.4, 0.34, 'Ai cần gì, vì sao', size=15, bold=True)
text(s, 5.1, 0.98, 4.6, 0.34, 'Làm thế nào để…', size=15, bold=True, color=RED)
for i, (who, need, q) in enumerate(needs):
    y = 1.38 + i * 0.88
    box(s, X0, y, 4.35, 0.8, LIGHT)
    text(s, X0 + 0.08, y, 4.2, 0.8, [[(who + ' ', {'bold': True}), (need, {})]], anchor=MID)
    box(s, 4.7, y + 0.26, 0.32, 0.28, GOLD, MSO_SHAPE.RIGHT_ARROW)
    box(s, 5.1, y, 4.6, 0.8, PINK)
    text(s, 5.18, y, 4.45, 0.8, '…' + q, anchor=MID)

# ================================================================ features (slides 8 to 21)
# marks: (number, vertical position in the picture 0..1); layout: phone width, or a custom function
FEATURES = [
    dict(title='Tìm chuyến tàu', prs=[], q='tìm được chuyến tàu chỉ với vài chạm?', brief='tìm được tàu chỉ với vài chạm?', pains=['A01', 'G01', 'F03', 'A08'],
         does=['Chọn ga đi, ga đến; đổi chiều một chạm', 'Dải 14 ngày, tính theo ngày lên tàu', 'Chặng vừa tìm nằm sẵn ở trang chủ', 'Gõ "danang" vẫn ra ga Đà Nẵng'],
         limit='72 tàu trên 7 tuyến. Chưa tìm được hành trình phải đổi tàu giữa hai tuyến (N13).', shots=[('01-tim-chuyen/trang-chu.png', [(1, .165), (2, .27), (3, .61)]), ('01-tim-chuyen/chon-ga-khong-dau.png', [(4, .10)])],
         notes='Đây là màn đầu tiên. Hành khách chọn ga đi, ga đến, ngày rồi bấm Tìm tàu. Ô tìm ga chấp nhận gõ không dấu và tên gọi khác như Saigon hay TP.HCM, nên khách nước ngoài cũng tìm được. Danh sách chỉ hiện tàu đi qua cả hai ga theo đúng chiều.'),
    dict(title='So sánh các chuyến', prs=[], q='chọn được chuyến phù hợp trong vài giây?', brief='chọn được chuyến phù hợp trong vài giây?', pains=['A01', 'A03', 'E01', 'H01'],
         does=['Giờ đi, giờ đến, thời gian chạy trên một thẻ', 'Nhãn "Nhanh nhất" và "Tàu đêm"', 'Dấu "~" báo giờ đến là ước tính', 'Tàu đang chậm có nhãn ngay ở danh sách'],
         limit='Không có giá vé và chỗ trống. Tàu chậm trong ảnh là kịch bản mô phỏng.', shots=[('02-so-sanh/ket-qua-cuoi.png', [(1, .355), (3, .96)]), ('02-so-sanh/tau-cham.png', [(2, .388), (4, .446)])],
         notes='Mỗi chuyến là một thẻ. Với SE1 đến SE10, đường sắt chỉ công bố giờ đi ở ga dọc đường, nên giờ đến là ước tính và luôn có dấu ngã; các tàu khác có giờ đến chính thức thì không có dấu này. Ứng dụng có dòng giải thích ở cuối danh sách. Ảnh bên phải dùng kịch bản Hải Vân: SE1 chậm 68 phút và người dùng thấy ngay khi tìm.'),
    dict(title='Dòng thời gian chuyến tàu', prs=[], q='biết mình đến ga nào, ngày nào, giờ nào?', brief='biết đến ga nào, ngày nào, giờ nào?', pains=['A02', 'A03', 'B09', 'F07'],
         does=['Mọi ga dừng kèm giờ và số km', 'Vạch ngăn khi tàu sang ngày mới', 'Chú thích ký hiệu "~" và "—"', 'Chọn đúng chuyến theo ngày khởi hành'],
         limit='SE1–SE10 được giả định chạy hằng ngày, chưa kiểm với nhà ga.', shots=[('03-dong-thoi-gian/cac-ga-dung.png', [(1, .35), (2, .407), (3, .195)]), ('03-dong-thoi-gian/chi-tiet-tau.png', [(4, .37)])],
         notes='SE1 rời Hà Nội tối 25/12 và đến Huế sáng hôm sau. Vạch "Thứ Bảy, 26/12" cho thấy đúng lúc sang ngày mới, nên khách lên giữa đường không nhầm ngày. Chặng của hành khách được tô đậm, các ga sau thu gọn lại.'),
    dict(title='Trang ga', prs=[], q='người ở ga nhỏ biết ngay tàu nào dừng?', brief='người ở ga nhỏ biết tàu nào dừng?', pains=['A11'],
         does=['Ga nằm ở đâu trên tuyến Hà Nội – Sài Gòn', 'Lấy ga này làm ga đi hoặc ga đến', 'Tàu xếp theo giờ, chia hai hướng', 'Cùng một cách xem cho ga lớn'],
         limit='Chưa có cổng vào, chỗ gửi đồ, lối xe lăn (N07).', shots=[('04-trang-ga/ga-nho.png', [(1, .2), (2, .295), (3, .42)]), ('04-trang-ga/ga-hue.png', [(4, .107)])],
         notes='Ở ga nhỏ như Đồng Lê, mỗi ngày chỉ có vài tàu dừng theo mỗi hướng. Trước đây người dân phải dò cả bảng giờ mới biết. Trang ga trả lời thẳng câu hỏi "tàu nào dừng ở ga tôi, lúc mấy giờ".'),
    dict(title='Hỏi Bol', prs=[], q='hỏi giờ tàu như hỏi một người quen?', brief='hỏi giờ tàu như hỏi người quen?', pains=['A07', 'A12', 'A04', 'G02'],
         does=['Hỏi bằng lời thường, tiếng Việt hoặc Anh', 'Mã tàu trong câu trả lời bấm được', 'Biết tàu đang ở đâu, vì sao dừng'],
         limit='Ảnh phải: tàu dừng theo kịch bản mô phỏng. Cần mạng và hạn mức Gemini miễn phí. Chưa nói ga đi thì Bol có thể tự lấy Hà Nội.', shots=[('05-hoi-bol/toi-thu-sau.png', [(1, .127), (2, .314)]), ('05-hoi-bol/se1-dang-o-dau.png', [(3, .2)])],
         notes='Hai câu trả lời này do Bol tự sinh ra, chụp ngày 25/12/2026; giờ tàu là dữ liệu thật, còn việc SE1 đang dừng ở ảnh phải là kịch bản mô phỏng. Bol chỉ trả lời từ bảy công cụ tra dữ liệu của ứng dụng, không tự nghĩ ra giờ tàu, và ghi "dự kiến" khi giờ là ước tính.'),
    dict(title='Theo dõi và trạng thái trực tiếp', prs=[], q='người đi và người đón biết tàu đang ở đâu?', brief='người đi, người đón biết tàu ở đâu?', pains=['H01', 'B01', 'H04', 'A09'],
         does=['Thông báo khi tàu dừng hoặc chậm thêm', 'Các chuyến đang theo dõi ở một chỗ', 'Vị trí ước tính theo km, giữa hai ga nào', 'Giờ đến dự kiến so với giờ theo lịch'],
         limit='Nguồn vận hành là mô phỏng.', shots=[('06-theo-doi/thong-bao.png', [(1, .06), (2, .574)]), ('06-theo-doi/the-truc-tiep.png', [(3, .57), (4, .70)])],
         notes='Đây là câu trả lời cho hai điểm đau đứng đầu. Thông báo đến khi tàu dừng, chạy lại, hoặc giờ đổi từ mười phút trở lên, để không làm phiền. Mọi vị trí đều ghi "ước tính" và giờ cập nhật. Trên điện thoại còn có thông báo hệ thống, nhưng bản web không chụp được.'),
    dict(title='Khi có sự cố', prs=[], q='sự cố được kể theo từng giai đoạn?', brief='sự cố được kể theo từng giai đoạn?', pains=['H02', 'H07', 'H08'],
         does=['Bốn giai đoạn xử lý, đang ở bước nào', 'Vị trí và giờ thông tuyến dự kiến', 'Các chuyến bị ảnh hưởng', 'Diễn biến theo giờ'],
         limit='Sự cố là kịch bản mô phỏng. Chưa có hướng dẫn chuyển tải (N09).', shots=[('07-su-co/cac-giai-doan.png', [(1, .335), (2, .66)]), ('07-su-co/tau-bi-anh-huong.png', [(3, .244), (4, .577)])],
         notes='Kịch bản: cây đổ ở đèo Hải Vân lúc 12:54. Trang sự cố kể theo bốn giai đoạn, từ ghi nhận đến chạy bình thường, kèm giờ thông tuyến dự kiến và cập nhật khi giờ đó thay đổi. Người dùng thấy ngay chuyến của mình có bị ảnh hưởng không.'),
    dict(title='Bản đồ tàu chạy', prs=[], q='hình dung cả mạng lưới và tàu đang chạy ở đâu?', brief='hình dung mạng lưới và tàu đang chạy?', pains=['B01', 'B03', 'B10', 'D03'], w=1.85,
         does=['Bảy tuyến, các tàu đang chạy trên một bản đồ', 'Bám theo một tàu', 'Ga tiếp theo, tốc độ ước tính', 'Kéo thanh giờ để xem giờ khác'],
         limit='Vị trí tính theo giờ tàu, không phải GPS. Nền: OpenFreeMap © OpenMapTiles © OpenStreetMap (ODbL).', shots=[('08-ban-do/toan-mang-luoi.png', [(1, .4)]), ('08-ban-do/bam-theo-tau.png', [(2, .177), (3, .755)]), ('08-ban-do/gio-khac.png', [(4, .753)])],
         notes='Bản đồ có 72 tàu trên bảy tuyến, chọn được từng tuyến, bám theo một tàu và xem giờ khác trong vòng mười hai tiếng trước hoặc sau. Vị trí được tính từ giờ tàu nên luôn ghi là ước tính.'),
    dict(title='Nhắc ra ga trước 45 phút', prs=[], q='không ai lỡ tàu vì đến ga muộn?', brief='không ai lỡ tàu vì đến ga muộn?', pains=['H09'],
         does=['Chỉ cần theo dõi chuyến, không phải đặt giờ', 'Nhắc một lần, 45 phút trước giờ tàu rời ga', 'Ứng dụng đang mở: tàu chậm thì nhắc lùi theo'],
         limit='Ứng dụng đóng thì lời nhắc giữ giờ đã biết, không theo được phần chậm mới; Android có thể báo muộn cho đến bản cài mới. Chưa có báo thức xuống ga (N01). Tàu chậm trong ảnh là kịch bản mô phỏng.', shots=[('09-nhac-ra-ga/chuyen-theo-doi.png', [(1, .817)]), ('09-nhac-ra-ga/loi-nhac.png', [(2, .06), (3, .574)])],
         notes='Hành khách theo dõi SE1 và lên tàu ở Đà Nẵng, giờ theo lịch là 13:29. Trong kịch bản mô phỏng, tàu chậm 68 phút, nên lời nhắc báo giờ rời ga là 14:37. Nhờ vậy khách không ra ga quá sớm. Lời nhắc chỉ dời theo khi ứng dụng đang mở; nếu đóng, nó giữ giờ đã biết lần cuối. Ảnh là thông báo trong ứng dụng; thông báo hệ thống của Android không chụp được từ bản web.'),
    dict(title='Mất mạng vẫn xem; gửi chuyến', prs=[], q='xem được khi mất sóng, và để người nhà cùng theo dõi?', brief='xem khi mất sóng, người nhà cùng theo dõi?', pains=['B06', 'G06', 'H10', 'I04', 'I08'],
         does=['Mất mạng vẫn xem lại được, ghi rõ giờ của dữ liệu', 'Gửi chuyến qua Zalo, Messenger…', 'Người nhận xem trên web, không cần cài'],
         limit='Chỉ xem lại được những gì đã mở, trên ứng dụng điện thoại. Gửi chuyến cần máy chủ công khai. Tàu chậm trong ảnh là mô phỏng.', w=1.85, shots=[('10-mat-mang-gui-chuyen/ket-qua-mat-mang.png', [(1, .17)]), ('10-mat-mang-gui-chuyen/nut-gui.png', [(2, .555)]), ('10-mat-mang-gui-chuyen/trang-nguoi-nhan.png', [(3, .18)])],
         notes='Hai tính năng cho lúc trên tàu. Khi mất sóng ở hầm hay đèo, ứng dụng hiện dữ liệu đã tải và ghi rõ dữ liệu lúc mấy giờ. Nút Gửi chuyến tàu gửi một liên kết; người đón mở trên trình duyệt là thấy tàu chậm bao nhiêu, không cần cài ứng dụng hay có tài khoản. Khi chụp ảnh mất mạng trên bản web, em chỉ chặn dữ liệu tàu và vẫn cho kiểm tra đăng nhập, vì bản web cần máy chủ để biết ai đang đăng nhập; điện thoại lưu phiên trên máy. Vì vậy nên demo phần này trên điện thoại.'),
    dict(title='Ai cũng dùng được', prs=[], q='ai cũng dùng được, trong mọi hoàn cảnh?', brief='ai cũng dùng được, mọi hoàn cảnh?', pains=['F05', 'G08', 'G03', 'G09', 'G05'],
         does=['Tiếng Anh, cả tên ga', 'Giao diện tối cho tàu đêm', 'Chữ to theo cài đặt của máy', 'Dùng trên máy tính, không cần cài'],
         limit='Chưa thử với người khuyết tật. Ảnh chữ to là mô phỏng trên web; ở cỡ này, thời gian chạy trong danh sách chuyến bị cắt.', grid=True,
         shots=[('11-ai-cung-dung/tieng-anh.png', [(1, .5)]), ('11-ai-cung-dung/giao-dien-toi.png', [(2, .5)]), ('11-ai-cung-dung/chu-phong-to.png', [(3, .5)]), ('11-ai-cung-dung/may-tinh.png', [(4, .5)])],
         notes='Ứng dụng theo hướng dẫn WCAG 2.2: câu cho trình đọc màn hình, vùng chạm từ 48 điểm, tương phản đủ. Ảnh chữ to là mô phỏng phóng chữ 1,3 lần trên bản web. Khi chụp ảnh em phát hiện một lỗi: ở cỡ chữ này, nhãn thời gian chạy trong danh sách chuyến bị cắt; lỗi này cần sửa.'),
    dict(title='Mở đầu và tài khoản', prs=[], q='người mới hiểu app làm gì và lưu gì về mình?', brief='người mới hiểu app làm gì, lưu gì?', pains=['G12', 'G10'],
         does=['Bol giới thiệu trong một màn, nói rõ không bán vé', 'Đăng nhập bằng Google hoặc email', 'Tự xóa tài khoản bất cứ lúc nào'],
         limit='Bắt buộc đăng nhập mới tra cứu được. Đề xuất bỏ yêu cầu này: mục N18.', w=1.85, shots=[('12-mo-dau/gioi-thieu-bol.png', [(1, .64)]), ('12-mo-dau/dang-nhap.png', [(2, .375)]), ('12-mo-dau/tai-khoan.png', [(3, .405)])],
         notes='Lần đầu mở, Bol nói ba điều: hỏi bằng lời, dấu ngã là ước tính, và mua vé ở dsvn.vn. Trang Quyền riêng tư kể rõ những gì được lưu để đăng nhập: tên, email hoặc số điện thoại, mã băm mật khẩu, đường dẫn ảnh Google, phiên đăng nhập kèm địa chỉ IP và loại thiết bị. Ứng dụng không xin vị trí. Câu hỏi cho Bol được gửi đến Gemini; ở gói miễn phí, Google có thể dùng để huấn luyện, nên không nhập thông tin cá nhân. Trang Quyền riêng tư chưa nói điều này, cần bổ sung. Hạn chế lớn nhất là phải đăng nhập mới dùng được, trong khi ứng dụng chỉ tra cứu; em đề xuất cho tra cứu không cần đăng nhập. Tài khoản trong ảnh là tài khoản giả.'),
    dict(title='Hết phần tra cứu: dẫn về dsvn.vn', prs=[], q='đường đến kênh chính thức ngắn hơn đến trang giả?', brief='đến kênh chính thức nhanh hơn trang giả?', pains=['C01', 'C02'],
         does=['Nói trước cần chọn chặng, ngày, tàu nào', 'Một nút mở thẳng dsvn.vn', 'Bol nói rõ ứng dụng không bán vé'],
         limit='dsvn.vn chỉ mở ở trang chủ, khách phải tự nhập lại chuyến.', shots=[('13-dan-ve-dsvn/bang-huong-dan.png', [(1, .79), (2, .875)]), ('13-dan-ve-dsvn/bol-mua-ve.png', [(3, .27)])],
         notes='Đây là điểm kết thúc của ứng dụng. Khi khách muốn mua vé, ứng dụng nói cần chọn gì rồi mở trang chính thức. Hỏi Bol thì Bol cũng trả lời như vậy. Không có bước chọn chỗ hay trả tiền nào trong ứng dụng.'),
]
assert len(FEATURES) == 13
for f in FEATURES:  # a slide may only claim what the document claims
    for n in f['prs']:
        assert any(v['status'].startswith('PR') and f'#{n}' in v['status'] for v in feats.values()), (f['title'], n)
    for p in f['pains']:
        on_main = any(p in v['pains'] and v['status'] == 'main' for v in feats.values())
        in_pr = any(p in v['pains'] and v['status'].startswith('PR') for v in feats.values())
        assert on_main or (f['prs'] and in_pr), (f['title'], p)

status = lambda f: ('Đã làm, chờ gộp: ' if f['prs'] else 'Đã có trên main') + ', '.join(f'PR #{n}' for n in f['prs'])
waiting = [f for f in FEATURES if f['prs']]
s = new_slide('Ý tưởng: mười ba nhóm tính năng',
    'Mỗi câu hỏi dẫn đến một nhóm tính năng. Cả mười ba nhóm đã có trên nhánh chính. Xem khi mất mạng, gửi chuyến và nhắc ra ga còn chờ thử trên điện thoại thật. '
    'Ngoài mười ba nhóm này, máy chủ còn có phần đọc tin sự cố từ báo bằng AI. Phần đó đang tắt, vì khi đo chỉ tìm được 4 trên 11 sự cố ở bài chưa từng thấy, chưa đạt mục tiêu. '
    'Mười ba slide tiếp theo trình bày từng nhóm, kèm ảnh chụp ứng dụng thật.')
table(s, 1.0, [4.0, 3.3, 2.1], ['Làm thế nào để…', 'Tính năng', 'Tình trạng'],
      [[('…' + f['brief'], DARK), f['title'].replace(': dẫn về', ', dẫn về'), (('Chờ gộp ' + ', '.join(f'#{n}' for n in f['prs']), '8A5A00') if f['prs'] else 'Đã có trên main')] for f in FEATURES], 0.4, size=13)

for f in FEATURES:
    s = new_slide(f['title'], f['notes'])
    tag(s, status(f), bool(f['prs']))
    text(s, X0, 0.98, W0, 0.36, [[('Làm thế nào để ', {}), (f['q'], {})]], size=16, bold=True, color=RED, anchor=MID)
    top, w, gap = 1.47, f.get('w', 2.37), 0.28
    n = len(f['shots'])
    if f.get('grid'):
        w = 1.48
        left = 9.7 - 3 * w - 2 * gap
        for i, (file, marks) in enumerate(f['shots'][:3]):
            h = picture(s, file, left + i * (w + gap), top, w, marks)
        picture(s, f['shots'][3][0], 9.7 - 2.75, top + h + 0.1, 2.75, f['shots'][3][1])
    else:
        left = 9.7 - n * w - (n - 1) * gap
        for i, (file, marks) in enumerate(f['shots']):
            picture(s, file, left + i * (w + gap), top, w, marks)
    lw = left - 0.2 - X0
    many = len(f['pains']) > 4 or n == 3
    parts = [[('ĐIỂM ĐAU', {'bold': True, 'color': RED})]]
    parts += [[(p + '  ', {'bold': True, 'size': 13 if many else 14}), (short(p), {'size': 13 if many else 14})] for p in f['pains']]
    parts += [[('TÍNH NĂNG', {'bold': True, 'color': RED, 'space': 9})]]
    parts += [[('①②③④⑤'[i] + ' ', {'bold': True, 'color': RED, 'space': 2}), (t, {})] for i, t in enumerate(f['does'])]
    parts += [[('GIỚI HẠN', {'bold': True, 'color': GRAY, 'space': 9})], [(f['limit'], {'size': 13, 'color': GRAY})]]
    text(s, X0, top - 0.03, lw, 5.2, parts, size=14)

# ================================================================ 22-26 the four versions, with a film each
def clip(s, name, x, y, w=None, h=None, at=1.0):
    """Embeds ../video/<name>.mp4, so it plays offline; the frame at `at` seconds is the still shown before it plays."""
    path = VIDEOS / f'{name}.mp4'
    info = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', str(path)],
                                     capture_output=True, check=True, text=True).stdout)
    ratio = info['streams'][0]['height'] / info['streams'][0]['width']
    w, h = (w, w * ratio) if w else (h / ratio, h)
    poster = Path(tempfile.mkdtemp()) / f'{name}.png'
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-ss', str(at), '-i', str(path), '-frames:v', '1', str(poster)], check=True)
    movie = s.shapes.add_movie(str(path), E(x), E(y), E(w), E(h), poster_frame_image=str(poster), mime_type='video/mp4')
    movie._element.nvPicPr.cNvPr.set('descr', f'Video thao tác: {name}. Bấm để chạy.')
    return w, h, float(info['format']['duration'])


def lines(does, limit):
    return ([[('TRONG VIDEO', {'bold': True, 'color': RED})]] + [[(t, {'space': 4})] for t in does]
            + [[('GIỚI HẠN', {'bold': True, 'color': GRAY, 'space': 10})], [(limit, {'size': 13, 'color': GRAY})]])


s = new_slide('Bốn phiên bản của sản phẩm',
    'Hành khách dùng cùng một ứng dụng trên Android, iPhone và trình duyệt; ba bản này dựng từ một mã nguồn Expo. Trang quản trị là trang web riêng cho người vận hành. '
    'Cả bốn dùng chung một máy chủ và một cơ sở dữ liệu. Bốn slide sau có video quay thao tác lần lượt qua các chức năng chính.')
versions = [('Android', 'Hành khách', '14-android/trang-chu.png', 'Quay trên máy ảo'), ('iPhone', 'Hành khách', '15-ios/trang-chu.png', 'Quay trên máy ảo'),
            ('Web', 'Hành khách, không cần cài', '16-web-app/ban-do.png', 'Quay trên trình duyệt'), ('Quản trị', 'Người vận hành', '17-admin/tong-quan.png', 'Quay trên trình duyệt')]
text(s, X0, 0.98, W0, 0.36, 'Một mã nguồn cho ba nền tảng, thêm một trang quản trị', size=16, bold=True, color=RED, anchor=MID)
x = X0
for (name, who, file, how), w in zip(versions, [1.6, 1.6, 2.86, 2.86]):
    text(s, x, 1.45, w, 0.75, [[(name, {'bold': True, 'size': 17, 'color': RED})], who], size=13)
    picture(s, file, x, 2.3, w)
    text(s, x, 5.95, w, 0.3, how, size=12, color=GRAY)
    x += w + 0.16
box(s, 3.82, 4.5, 5.88, 1.1, PINK)
text(s, 3.92, 4.5, 5.68, 1.1, [[('Dùng chung', {'bold': True, 'color': RED})], 'Một máy chủ (Hono), một cơ sở dữ liệu (PostgreSQL); trợ lý Bol dùng Gemini'], anchor=MID)

PHONE = ['1. Mở lần đầu, Bol giới thiệu', '2. Đăng nhập bằng email', '3. Tìm tàu, gõ tên ga không dấu', '4. So sánh các chuyến', '5. Xem chi tiết, theo dõi SE1', '6. Nhận thông báo sự cố', '7. Xem tàu trên bản đồ', '8. Dẫn sang dsvn.vn']
for name, title, folder, device, shots, limit, extra in [
    ('android', 'Bản Android', '14-android', 'máy ảo Android 14', ['thong-bao-he-thong', 'ban-do'], 'Quay trên máy ảo, chưa phải điện thoại thật. Sự cố là mô phỏng.',
     'Ảnh cạnh video là thông báo thật của hệ thống Android, do ứng dụng gửi khi SE1 dừng.'),
    ('ios', 'Bản iPhone', '15-ios', 'máy ảo iPhone 17, iOS 26', ['chi-tiet-tau', 'ban-do'], 'Quay trên máy ảo, chưa cài thử lên iPhone thật và chưa có trên App Store. Sự cố là mô phỏng.',
     'Đây là lần đầu bản iPhone được dựng và chạy; mã nguồn giống hệt bản Android.')]:
    s = new_slide(title, f'Bấm vào video để chạy; video nằm sẵn trong slide nên không cần mạng. Các bước do kịch bản tự động bấm trên {device}, trên ứng dụng thật. {extra} '
                  'Việc SE1 bị dừng là kịch bản mô phỏng ở đèo Hải Vân. Video không có phần hỏi Bol, vì máy quay không được giữ khóa Gemini; phần đó có trong video bản web.')
    tag(s, device[0].upper() + device[1:], False)
    w, h, sec = clip(s, name, 7.38, 1.05, h=5.35, at=CLIP_AT[name])
    text(s, 7.2, 6.4, 2.6, 0.28, f'Bấm để chạy · {sec:.0f} giây', size=12, color=GRAY, align=CENTER)
    for i, f in enumerate(shots):
        picture(s, f'{folder}/{f}.png', 3.62 + i * 1.87, 1.5, 1.72)
    text(s, X0, 1.0, 3.2, 5.6, lines(PHONE, limit), size=14)

for name, title, file, does, limit, notes in [
    ('web-app', 'Bản web', ['ket-qua', 'chi-tiet-tau', 'hoi-bol'], ['1–2. Mở lần đầu, đăng nhập', '3–4. Tìm tàu, so sánh', '5–6. Theo dõi SE1, sự cố', '7. Bản đồ, bám theo SE3', '8. Hỏi Bol', '9. Dẫn sang dsvn.vn'],
     'Con trỏ chuột do kịch bản vẽ. Sự cố là mô phỏng.',
     'Bản web chạy trên máy tính, không cần cài. Video đi hết các chức năng chính, gồm một câu hỏi thật cho Bol: "SE1 đang ở đâu, bao giờ tới Đà Nẵng?".'),
    ('admin', 'Trang quản trị', ['tong-quan', 'tai-khoan', 'nhat-ky'], ['1. Đăng nhập', '2. Tổng quan', '3. Tìm tài khoản', '4. Khóa, phải ghi lý do', '5. Mở khóa', '6. Nhật ký thao tác'],
     'Mới chạy trên máy của nhóm, chưa đưa lên mạng.',
     'Trang này cho người vận hành, không phải hành khách. Tổng quan cho biết việc cần xử lý và số tàu đang chạy. Khóa tài khoản phải ghi lý do, và mọi thao tác được ghi vào nhật ký. Mọi tài khoản trong video là tài khoản giả.')]:
    folder = {'web-app': '16-web-app', 'admin': '17-admin'}[name]
    s = new_slide(title, 'Bấm vào video để chạy; video nằm sẵn trong slide nên không cần mạng. ' + notes)
    tag(s, 'Trên trình duyệt', False)
    w, h, sec = clip(s, name, 3.3, 1.05, w=6.4, at=CLIP_AT[name])
    text(s, 0.3, 6.3, 2.9, 0.28, f'Bấm vào video để chạy · {sec:.0f} giây', size=12, color=GRAY)
    for i, f in enumerate(file):
        picture(s, f'{folder}/{f}.png', 3.3 + i * 2.16, 1.05 + h + 0.12, 2.08)
    text(s, X0, 1.0, 2.9, 5.2, lines(does, limit), size=14)

# ================================================================ 27 traceability
s = new_slide('Tổng kết: truy vết và độ phủ',
    f'Cả {NP} điểm đau đều có tính năng, mục backlog hoặc lý do để ngoài phạm vi; một script kiểm tra không sót mục nào. Nhánh chính giải quyết {cov["COV_MAIN"]} điểm đau, toàn phần hoặc một phần. '
    f'{cov["COV_BL"]} điểm nằm trong backlog, {cov["COV_OUT"]} điểm ở ngoài phạm vi, ví dụ bán vé. Bảng dưới lấy mười điểm đau hàng đầu.')
x = X0
for lab, n, col, fg in [('trên main', cov['COV_MAIN'], RED, WHITE), ('backlog', cov['COV_BL'], GRAY, WHITE), ('ngoài', cov['COV_OUT'], 'D0D0D0', DARK)]:
    w = W0 * n / NP
    box(s, x, 1.05, w, 0.55, col, RECT)
    text(s, x, 1.05, w, 0.55, f'{n} {lab}' if n > 20 else str(n), size=15, bold=True, color=fg, align=CENTER, anchor=MID, margin=0)
    x += w
NAMES = {'T01': 'tìm chuyến', 'T04': 'kết quả', 'T06': 'dòng thời gian', 'T09': 'Bol', 'T10': 'dẫn về dsvn.vn', 'T17': 'hỏi Bol', 'L01': 'tab Theo dõi', 'L02': 'thẻ trực tiếp', 'L03': 'nhãn chậm',
         'L04': 'trang sự cố', 'L05': 'thông báo', 'L06': 'tàu trên bản đồ', 'L08': 'nhắc ra ga', 'L09': 'bản đồ 7 tuyến', 'T18': 'xem khi mất mạng', 'T19': 'gửi chuyến', 'N01': 'báo thức xuống ga', 'N04': 'cẩm nang', 'N05': 'mang chuyến sang dsvn.vn', 'N06': 'thẻ song ngữ', 'N09': 'hướng dẫn chuyển tải'}
cell = lambda ids, k=2: ', '.join(NAMES[i] for i in ids[:k]) or '—'
rows = []
for r in top_rows:
    p = r[1]
    rows.append([f'{p} {short(p)}', cell([k for k, v in feats.items() if p in v['pains'] and v['status'] == 'main'], 3),
                 cell([k for k, v in backlog.items() if p in v], 1)])
text(s, X0, 1.63, W0, 0.3, f'Xám nhạt: {cov["COV_OUT"]} ngoài phạm vi. Tính cả điểm đau mới giải quyết một phần.', size=13, color=GRAY)
table(s, 2.0, [3.4, 3.4, 2.6], ['Điểm đau', 'Đã có trên main', 'Backlog'], rows, 0.41, size=12.5)

# ================================================================ 28 demo
s = new_slide('Tổng kết: ba kịch bản demo',
    'Ba luồng demo, mỗi bước gắn với một điểm đau. Cả ba dùng tính năng đã có trên nhánh chính và cần đăng nhập. Luồng của anh Hùng dùng kịch bản Hải Vân với đồng hồ demo. '
    'Luồng của Minh kết thúc khi ứng dụng dẫn sang dsvn.vn; việc mua vé không nằm trong demo.')
flows = [('Minh, sinh viên', 'Tối thứ Sáu đi Huế', RED, WHITE, [('Hỏi Bol bằng lời thường', 'A07'), ('Bol trả lời từ dữ liệu', 'A12'), ('Mở tàu, xem dòng thời gian', 'A02, A03'), ('"~" là giờ ước tính', 'A03'), ('Hết tra cứu: dẫn về dsvn.vn', 'C01, C02')]),
         ('Emma, khách nước ngoài', 'Tìm tàu đêm', GOLD, DARK, [('Mở bằng tiếng Anh', 'F05'), ('Gõ "Danang" không dấu', 'F03'), ('Thấy nhãn "Overnight"', 'E01'), ('Xem sơ đồ tuyến', 'B03'), ('Bật giao diện tối', 'G08')]),
         ('Anh Hùng, người đón', 'Sự cố ở đèo Hải Vân', GRAY, WHITE, [('Theo dõi chuyến của mẹ', 'H04'), ('Xem vị trí ước tính', 'B01, A09'), ('Nhận thông báo tàu dừng', 'H01'), ('Xem giai đoạn xử lý', 'H07'), ('Thấy giờ đến mới', 'H04')])]
for i, (who, what, col, fg, steps) in enumerate(flows):
    x = X0 + i * 3.2
    box(s, x, 1.1, 3.0, 0.85, col)
    text(s, x + 0.08, 1.1, 2.84, 0.85, [[(who, {'bold': True, 'size': 16})], what], color=fg, anchor=MID)
    for j, (step, ids) in enumerate(steps):
        y = 2.08 + j * 0.91
        box(s, x, y, 3.0, 0.82, LIGHT)
        badge(s, x + 0.1, y + 0.23, str(j + 1), col if col != GOLD else 'B07A10', d=0.36, size=14)
        text(s, x + 0.52, y, 2.45, 0.82, [[(step, {'bold': True})], [(ids, {'size': 13, 'color': RED})]], anchor=MID)

# ================================================================ 29 gaps
s = new_slide('Tổng kết: phần còn thiếu',
    'Những gì chưa làm được xếp theo MoSCoW; slide chọn các mục chính, danh sách đủ ở mục 7 của tài liệu. Quan trọng nhất là báo thức xuống ga cho tàu đêm và cẩm nang đi tàu có nguồn. '
    'Em cũng đề xuất cho tra cứu không cần đăng nhập, vì lý do ban đầu của tài khoản là đặt vé, nay không còn. Bán vé và sơ đồ chỗ nằm ngoài phạm vi.')
gaps = [('NÊN LÀM TRƯỚC', RED, WHITE, [('N01', 'Báo thức xuống ga'), ('N04', 'Cẩm nang đi tàu, dấu hiệu trang giả')]),
        ('NÊN CÓ', GOLD, DARK, [('N18', 'Tra cứu không cần đăng nhập'), ('N05', 'Mang sẵn chuyến sang dsvn.vn'), ('N06', 'Thẻ song ngữ đưa nhân viên'), ('N07', 'Thông tin 6 ga lớn'), ('N09', 'Hướng dẫn chuyển tải')]),
        ('CÓ THỂ LÀM', GRAY, WHITE, [('N11', 'Tiếng Trung, Hàn, Nhật'), ('N12', 'Hỏi bằng giọng nói'), ('N13', 'Nối chuyến giữa các tuyến'), ('N17', 'Lưu cuộc trò chuyện')]),
        ('NGOÀI PHẠM VI', '8C8C8C', WHITE, [('W1', 'Bán vé, thanh toán'), ('W2', 'Sơ đồ chỗ trống'), ('W4', 'Khách tự báo sự cố'), ('W5', 'So với xe khách, máy bay')])]
for i, (head, col, fg, items) in enumerate(gaps):
    x = X0 + i * 2.38
    box(s, x, 1.1, 2.26, 0.5, col)
    text(s, x, 1.1, 2.26, 0.5, head, size=14, bold=True, color=fg, align=CENTER, anchor=MID, margin=0)
    for j, (iid, lab) in enumerate(items):
        assert iid in backlog or iid.startswith('W')
        y = 1.72 + j * 0.76
        box(s, x, y, 2.26, 0.68, PINK if i == 0 else LIGHT)
        text(s, x + 0.03, y, 2.2, 0.68, [[(iid + ' ', {'bold': True, 'color': RED}), (lab, {})]], anchor=MID)
box(s, X0, 5.6, W0, 0.98, PINK)
text(s, X0 + 0.15, 5.6, W0 - 0.3, 0.98, [[('Giới hạn chung', {'bold': True, 'color': RED})], 'Vị trí tàu và sự cố đến từ nguồn mô phỏng. Đường sắt Việt Nam chưa công bố dữ liệu trực tiếp; khi có, chỉ cần thay nguồn.'], anchor=MID)

# ================================================================ 30 validation plan
s = new_slide('Kiểm tra: kế hoạch kiểm định với người dùng',
    f'Đây là bước còn thiếu. {levels[2]} điểm đau mức C mới là giả thuyết. Em dự định dùng ba công cụ: khảo sát, phỏng vấn theo kỹ thuật sự cố then chốt, và kiểm thử khả dụng với năm người mỗi nhóm, đo bằng thang SUS, mục tiêu từ 68 trở lên. '
    'Mục nào được xác nhận thì lên mức A, mục nào bị bác bỏ thì loại, rồi sắp lại thứ tự ưu tiên.')
text(s, X0, 0.98, W0, 0.34, f'Chưa làm. Mục tiêu: xác nhận hoặc loại bỏ {levels[2]} giả thuyết mức C', size=15, bold=True)
plans = [('KHẢO SÁT', 'Google Forms, khoảng 15 câu', ['Chấm 1–5 cho 20 điểm đau', 'Chọn 3 tính năng muốn nhất', 'Ít nhất 30 sinh viên, 10 khách nước ngoài, 10 người địa phương hoặc đón tàu']),
         ('PHỎNG VẤN', 'Kỹ thuật sự cố then chốt', ['5–6 người mỗi nhóm chính, 3 người đón tàu', 'Kể lần khó khăn gần nhất', 'Đi qua 9 giai đoạn hành trình']),
         ('KIỂM THỬ', '5 người mỗi nhóm', ['5 nhiệm vụ theo kịch bản demo', 'Vừa làm vừa nói suy nghĩ', 'Đo tỷ lệ hoàn thành, thời gian, số lỗi', 'Thang SUS đạt từ 68'])]
for i, (head, sub, pts) in enumerate(plans):
    x = X0 + i * 3.2
    box(s, x, 1.45, 3.0, 3.85, LIGHT)
    text(s, x + 0.12, 1.55, 2.78, 3.7, [[(head, {'bold': True, 'size': 16, 'color': RED})], [(sub, {'color': GRAY})]] + [[('• ' + p, {'space': 9, 'size': 17})] for p in pts])
box(s, X0, 5.5, W0, 1.08, RED)
text(s, X0 + 0.2, 5.5, W0 - 0.4, 1.08, [[('Sau kiểm định', {'bold': True, 'size': 16})], [('Xác nhận được thì lên mức A, bị bác bỏ thì loại; tính lại S bằng dữ liệu thật và sắp lại backlog.', {'space': 3})]], size=14, color=WHITE, anchor=MID)

# ================================================================ 31 closing
closing = list(sld_ids)[1]
sld_ids.remove(closing)
sld_ids.append(closing)
prs.slides[-1].notes_slide.notes_text_frame.text = 'Em xin cảm ơn hội đồng và sẵn sàng trả lời câu hỏi. Tài liệu đầy đủ, ma trận truy vết và nguồn tham khảo ở docs/research/pain-points.md; toàn bộ ảnh ở docs/slides/anh-man-hinh, video ở docs/slides/video.'
for sh in prs.slides[-1].shapes:
    if sh.is_placeholder and sh.placeholder_format.idx == 12:
        sh.text_frame.text = str(len(prs.slides))
assert len(prs.slides) == 31
prs.core_properties.author = prs.core_properties.last_modified_by = ''  # the template carries other people's names
prs.save(OUT)
print('saved', OUT.name, len(prs.slides), 'slides')

COVER = SLIDES / 'tools/bia.json'
if COVER.exists():
    names = json.loads(COVER.read_text(encoding='utf-8'))
    for sh in cover.shapes:
        if sh.has_text_frame:
            for p in sh.text_frame.paragraphs:
                for start, key in [('Sinh viên:', 'sinh_vien'), ('GVHD:', 'gvhd')]:
                    if p.text.startswith(start):
                        p.runs[0].text = names[key]
                        for run in p.runs[1:]:
                            run.text = ''
    named = SLIDES / 'diem-dau-nguoi-dung.31-slide.co-ten.pptx'
    prs.save(named)
    print('saved', named.name, '(local only)')

"""Check docs/slides/diem-dau-nguoi-dung.pptx: slide count, notes, text size, overflow of the page, stale claims.

    python docs/slides/tools/check_deck.py
"""
import re
import sys
from pathlib import Path

from pptx import Presentation

sys.stdout.reconfigure(encoding='utf-8')
prs = Presentation(Path(__file__).resolve().parents[1] / 'diem-dau-nguoi-dung.pptx')
STALE = r'chưa hợp nhất|không tài khoản|PR #8\b|sẽ bán vé|đặt vé trong (app|ứng dụng)|thanh toán trong|qua đêm"'
SELLING = r'bán vé|đặt vé|mua vé|thanh toán|giá vé|giữ chỗ'  # every hit is printed, to be read by a person
errors, selling = [], []
if len(prs.slides) != 26:
    errors.append(f'{len(prs.slides)} slides')
for n, s in enumerate(prs.slides, 1):
    notes = s.notes_slide.notes_text_frame.text if s.has_notes_slide else ''
    if not notes.strip():
        errors.append(f'{n}: no notes')
    paras = [('notes', p) for p in notes.split('\n')]
    for sh in s.shapes:
        if sh.left is not None and (sh.left < 0 or sh.top < 0 or sh.left + sh.width > prs.slide_width or sh.top + sh.height > prs.slide_height):
            if 1 < n < 26:  # the cover and closing art bleeds off the page on purpose
                errors.append(f'{n}: {sh.name} leaves the page')
        frames = [sh.text_frame] if sh.has_text_frame else [c.text_frame for r in sh.table.rows for c in r.cells] if sh.has_table else []
        for tf in frames:
            for p in tf.paragraphs:
                paras.append(('slide', p.text))
                for r in p.runs:
                    if r.font.size and r.font.size.pt < 12 and r.text.strip():
                        errors.append(f'{n}: {r.font.size.pt} pt "{r.text}"')
    for where, t in paras:
        if re.search(STALE, t, flags=re.I):
            errors.append(f'{n} {where}: stale "{t}"')
        if re.search(SELLING, t, flags=re.I):
            selling.append(f'{n} {where}: {t}')
print('Sentences about buying tickets, read each one:', *selling, sep='\n  ')
print('ERRORS' if errors else 'OK: no errors', *errors, sep='\n  ')
sys.exit(bool(errors))

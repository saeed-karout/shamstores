# scripts/make-og-image.py
#
# يبني صورة المشاركة frontend/public/images/og-shamstores.jpg بمقاس 1200×630.
# التشغيل من frontend/public:
#   python3 ../../scripts/make-og-image.py . /tmp/og.png
# ثم حوّل الناتج إلى JPG (جودة 88). يحتاج Pillow مع دعم raqm للنص العربي.

import sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter
root = sys.argv[1]
W, H = 1200, 630
im = Image.new('RGBA', (W, H), (8, 46, 36, 255))
d = ImageDraw.Draw(im)
# soft glow
glow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
gd = ImageDraw.Draw(glow)
gd.ellipse((-200, 300, 500, 900), fill=(205, 239, 124, 40))
im.alpha_composite(glow.filter(ImageFilter.GaussianBlur(90)))
# dashboard screenshot on the left (RTL: text on the right)
shot = Image.open(f'{root}/images/showcase/desk-dashboard-800.webp').convert('RGBA').resize((560, 350))
mask = Image.new('L', shot.size, 0)
ImageDraw.Draw(mask).rounded_rectangle((0, 0, *shot.size), 18, fill=255)
frame = Image.new('RGBA', (shot.width + 12, shot.height + 12), (205, 239, 124, 255))
fm = Image.new('L', frame.size, 0)
ImageDraw.Draw(fm).rounded_rectangle((0, 0, *frame.size), 22, fill=255)
im.paste(frame, (54, 170), fm)
im.paste(shot, (60, 176), mask)
# logo top-right
logo = Image.open(f'{root}/images/logo-width1.png').convert('RGBA')
lw = 400; logo = logo.resize((lw, int(logo.height * lw / logo.width)))
im.alpha_composite(logo, (W - lw - 56, 60))
font = f'{root}/Fonts/Al-Jazeera-Arabic Regular.ttf'
big = ImageFont.truetype(font, 54, layout_engine=ImageFont.Layout.RAQM)
mid = ImageFont.truetype(font, 30, layout_engine=ImageFont.Layout.RAQM)
def rtext(y, text, f, fill):
    d.text((W - 56, y), text, font=f, fill=fill, anchor='ra', direction='rtl', language='ar')
rtext(200, 'متجرك الإلكتروني', big, (232, 245, 233))
rtext(272, 'ومنيو رقمي لمطعمك', big, (205, 239, 124))
rtext(370, 'شام كاش ودفع عند الاستلام', mid, (157, 196, 172))
rtext(418, 'شحن لكل المحافظات', mid, (157, 196, 172))
rtext(466, 'ابدأ مجاناً بلا عمولة على المبيعات', mid, (157, 196, 172))
d.text((W - 56, 560), 'shamstores.com', font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 28), fill=(205, 239, 124), anchor='ra')
im.convert('RGB').save(sys.argv[2], 'PNG', optimize=True)

# -*- coding: utf-8 -*-
# Akbayrak Savunma e-posta imzası üretici. Bilgiler değişince P sözlüğünü düzenleyip yeniden çalıştırın.
import sys, os
P = {
    'ad': 'Haydar ALBAYRAK',
    'unvan': 'Kurucu &amp; Yönetim Kurulu Başkanı',
    'telefon': '',
    'mobil': '+90 (532) 169 87 71',
    'eposta': 'haydaralbayrak@akbayraksavunma.com.tr',
    'linkedin_kisi': 'https://www.linkedin.com/in/haydar-albayrak-262945453/',
    'facebook_kisi': 'https://www.facebook.com/haydaralbyrk',
}
if len(sys.argv) > 1:
    import json; P.update(json.load(open(sys.argv[1], encoding='utf-8')))
IMG = 'https://akbayraksavunma.com.tr/assets/images/imza/'
WEB = 'https://akbayraksavunma.com.tr'
ADRES = 'Konutkent Mah. Diyap Ağa Cad. No:68 Hayran Kule Rezidans Kat:7 No:34, 06810 Çankaya / Ankara – TÜRKİYE'
F = "font-family:Arial,Helvetica,sans-serif;"
RED = '#c8102e'

def row(label, value, href=None):
    v = f'<a href="{href}" style="color:#ffffff;text-decoration:underline;">{value}</a>' if href else value
    return (f'<tr><td style="{F}font-size:13px;color:#ffffff;padding:1px 0;white-space:nowrap;"><b>{label}:</b>&nbsp;</td>'
            f'<td style="{F}font-size:13px;color:#ffffff;padding:1px 0;">{v}</td></tr>')

def tel(s):
    return 'tel:' + ''.join(c for c in s if c.isdigit() or c == '+')

def social(href, img, alt):
    return (f'<a href="{href}" style="text-decoration:none;"><img src="{IMG}{img}" width="28" height="28" alt="{alt}" '
            f'style="display:inline-block;border:0;width:28px;height:28px;margin-right:6px;"></a>')

html_sig = f'''<table cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;width:620px;max-width:620px;">
<tr>
<td style="padding:0 0 12px 12px;vertical-align:middle;">
<div style="{F}font-size:20px;font-weight:bold;color:#111111;line-height:24px;">{P['ad']}</div>
{f'<div style="{F}font-size:14px;font-style:italic;font-weight:bold;color:#333333;line-height:20px;">{P["unvan"]}</div>' if P['unvan'] else ''}
</td>
<td style="padding:0 12px 12px 0;vertical-align:middle;text-align:right;">
<a href="{WEB}" style="text-decoration:none;"><img src="{IMG}akbayrak-imza-logo.png" width="220" height="66" alt="Akbayrak Savunma Sanayi A.Ş." style="display:block;border:0;width:220px;height:66px;margin-left:auto;"></a>
</td>
</tr>
<tr>
<td colspan="2" style="background:#1f2328;border-left:4px solid {RED};padding:10px 12px;">
<table cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;">
{row('Telefon', P['telefon'], tel(P['telefon'])) if P['telefon'] else ''}
{row('Mobil', P['mobil'], tel(P['mobil'])) if P['mobil'] else ''}
{row('E-Posta', P['eposta'], 'mailto:' + P['eposta'])}
{row('Website', 'www.akbayraksavunma.com.tr', WEB)}
{row('Adres', ADRES)}
</table>
<div style="padding-top:8px;line-height:28px;">
{social(P['facebook_kisi'], 'facebook.png', 'Facebook') if P.get('facebook_kisi') else ''}{social(P['linkedin_kisi'], 'linkedin.png', 'LinkedIn')}{social('https://x.com/akbayraksavunma', 'x.png', 'X')}{social('https://www.youtube.com/@akbayraksavunma', 'youtube.png', 'YouTube')}{social(WEB, 'web.png', 'Web')}
</div>
</td>
</tr>
<tr>
<td colspan="2" style="{F}font-size:10px;color:#555555;line-height:14px;padding:8px 12px 0 12px;">
Bu e-posta iletisi, yalnızca alıcısının kullanımı içindir ve gizli, ayrıcalıklı ya da açıklanmaması gereken bilgiler içerebilir. Yetkisiz kişilerce incelenmesi, kullanılması, açıklanması veya dağıtılması yasaktır. Bu e-postanın size yanlışlıkla gönderildiğini düşünüyorsanız lütfen gönderene bildirin ve iletinin tüm kopyalarını silin.<br>
<span style="color:#777777;">This e-mail is intended only for its addressee and may contain confidential or privileged information. If you received it in error, please notify the sender and delete all copies.</span>
</td>
</tr>
</table>'''

page = f'''<!DOCTYPE html><html lang="tr"><head><meta charset="UTF-8"><title>E-posta imzası – {P['ad']}</title></head>
<body style="margin:24px;background:#ffffff;">
<!-- İMZA BAŞLANGIÇ -->
{html_sig}
<!-- İMZA BİTİŞ -->
</body></html>'''
out = sys.argv[2] if len(sys.argv) > 2 else 'imza.html'
open(out, 'w', encoding='utf-8').write(page)
print(out)

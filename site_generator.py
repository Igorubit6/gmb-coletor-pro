# ============================================================
# Gerador automático de protótipo de site (uma página)
# a partir dos dados de uma empresa coletada no GMB Coletor Pro.
#
# Reaproveita o design system da skill "criar-site-construcao"
# (paleta amarelo/vermelho/preto, Bebas Neue + Source Sans 3,
# Phosphor Icons, zero emojis) mas com conteúdo genérico e
# adaptável a qualquer segmento — sem depender de fotos/logo/
# depoimentos do cliente (que só existem depois do fechamento).
# ============================================================

import os
import re
import html
import unicodedata
import urllib.parse
import datetime

import palette

TEMPLATE_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'site_template.html')

DEFAULT_BASE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'Venda Site - GMB')


def esc(v):
    return html.escape(str(v or ''), quote=True)


def icon(ic_class, style='ph-bold'):
    return f'<i class="{style} {ic_class}"></i>'


def slugify_folder_name(name):
    name = (name or 'Empresa').strip()
    name = unicodedata.normalize('NFKD', name).encode('ascii', 'ignore').decode('ascii')
    name = re.sub(r'[<>:"/\\|?*]', '', name)
    name = re.sub(r'\s+', ' ', name).strip(' .')
    return name or 'Empresa'


def only_digits(s):
    return re.sub(r'\D', '', s or '')


def whatsapp_intl(whatsapp, phone):
    digits = only_digits(whatsapp) or only_digits(phone)
    if not digits:
        return ''
    if len(digits) in (10, 11):
        digits = '55' + digits
    return digits


def maps_query(name, address, city, lat, lng):
    if lat and lng:
        return urllib.parse.quote(f"{lat},{lng}")
    q = ' '.join(filter(None, [name, address or city]))
    return urllib.parse.quote(q.strip() or 'Brasil')


def google_listing_url(name, address, city, place_id, google_maps_url):
    if google_maps_url:
        return google_maps_url
    q = urllib.parse.quote(f"{name} {address or city}".strip())
    if place_id:
        return f"https://www.google.com/maps/search/?api=1&query={q}&query_place_id={urllib.parse.quote(place_id)}"
    return f"https://www.google.com/maps/search/?api=1&query={q}"


def stars_html(rating):
    try:
        r = int(round(float(rating or 0)))
    except (TypeError, ValueError):
        r = 0
    r = max(0, min(5, r))
    parts = []
    for i in range(5):
        opacity = '1' if i < r else '.25'
        parts.append(f'<i class="ph-fill ph-star" style="opacity:{opacity}"></i>')
    return ''.join(parts)


def service_card(icon_class, title, text):
    return f'''<div class="serv-card">
        <div class="ico">{icon(icon_class)}</div>
        <h3>{esc(title)}</h3>
        <p>{esc(text)}</p>
      </div>'''


def feature_item(icon_class, title, text):
    return f'''<div class="feat-item">
        <span class="ic-box">{icon(icon_class, 'ph-fill')}</span>
        <div><b>{esc(title)}</b><span>{esc(text)}</span></div>
      </div>'''


def faq_item(question, answer):
    return f'''<div class="faq-item">
        <div class="faq-q">{esc(question)} <i class="ph-bold ph-caret-down"></i></div>
        <div class="faq-a"><p>{esc(answer)}</p></div>
      </div>'''


def hex_to_rgb_str(hex_color):
    h = hex_color.lstrip('#')
    r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    return f'{r}, {g}, {b}'


def gallery_photo(url, alt):
    return f'<a href="{esc(url)}" target="_blank" rel="noopener"><img src="{esc(url)}" alt="{esc(alt)}" loading="lazy"></a>'


def render_site(data):
    name = (data.get('name') or 'Minha Empresa').strip()
    category = (data.get('category') or data.get('niche') or '').strip()
    city = (data.get('city') or '').strip()
    address = (data.get('address') or '').strip()
    phone = (data.get('phone') or '').strip()
    whatsapp_raw = (data.get('whatsapp') or '').strip()
    rating = data.get('rating') or 0
    reviews = int(data.get('reviews') or 0)
    claimed = bool(data.get('claimed'))
    hours = (data.get('hours') or '').strip()
    social = data.get('social') or {}
    instagram = (social.get('instagram') or '').strip()
    place_id = (data.get('placeId') or '').strip()
    google_maps_url = (data.get('googleMapsUrl') or '').strip()
    lat = data.get('lat')
    lng = data.get('lng')
    photos = [p for p in (data.get('photos') or []) if p][:8]

    pal = palette.resolve_palette(category, data.get('niche'), photos)

    try:
        rating_f = float(rating)
    except (TypeError, ValueError):
        rating_f = 0.0
    has_rating = rating_f > 0

    wa_digits = whatsapp_intl(whatsapp_raw, phone)
    has_whatsapp = bool(wa_digits)
    google_url = google_listing_url(name, address, city, place_id, google_maps_url)

    # ---------- CTA principal (WhatsApp se houver telefone, senão ficha do Google) ----------
    if has_whatsapp:
        wa_msg = urllib.parse.quote(f"Olá! Vi a {name} no Google e gostaria de mais informações.")
        cta_href = f"https://wa.me/{wa_digits}?text={wa_msg}"
        cta_icon = 'ph-whatsapp-logo'
        cta_label = 'Falar no WhatsApp'
        float_class = ''
    else:
        cta_href = google_url
        cta_icon = 'ph-google-logo'
        cta_label = 'Ver no Google'
        float_class = 'alt'

    # ---------- Badges ----------
    if has_rating:
        hero_badge_icon = 'ph-star'
        hero_badge_text = f"{rating_f:.1f} no Google · {reviews} avaliações"
    else:
        hero_badge_icon = 'ph-map-pin'
        hero_badge_text = 'Presente no Google Maps'

    # ---------- Stats do hero ----------
    stats = []
    if has_rating:
        stats.append(f'<div class="s"><strong>{rating_f:.1f}</strong><span>Nota Google</span></div>')
        stats.append(f'<div class="s"><strong>{reviews}+</strong><span>Avaliações</span></div>')
    if category:
        stats.append(f'<div class="s"><strong>{esc(category[:14])}</strong><span>Segmento</span></div>')
    if not stats:
        stats.append(f'<div class="s"><strong>{esc(city or "Local")}</strong><span>Atendimento</span></div>')
    hero_stats = ''.join(stats)

    # ---------- Barra de recursos (4 itens) ----------
    features_bar = ''.join([
        feature_item('ph-lightning', 'Atendimento Rápido', 'Resposta rápida pelo WhatsApp'),
        feature_item('ph-map-pin', city or 'Localização', 'Atendimento local'),
        feature_item('ph-star', f'Nota {rating_f:.1f}' if has_rating else 'No Google Maps', f'{reviews} avaliações' if has_rating else 'Confira no Google'),
        feature_item('ph-whatsapp-logo' if has_whatsapp else 'ph-google-logo', 'Fale Agora', 'Atendimento direto'),
    ])

    # ---------- Sobre ----------
    about_text = (f'A {name} atende em {city or "nossa região"} com foco em entregar mais que um serviço: '
                  f'uma boa experiência para quem chega até a gente. Atendimento atencioso e o cuidado que '
                  f'cada cliente merece.')
    if has_rating:
        about3_title = 'Atendimento Nota Alta'
        about3_text = f'Reconhecido por {reviews} avaliações no Google.'
    else:
        about3_title = 'Presença no Google Maps'
        about3_text = 'Encontre a gente facilmente quando pesquisar no Google.'

    # ---------- Serviços (4 cards genéricos, adaptados à categoria) ----------
    service_cards = ''.join([
        service_card('ph-star', category or 'Nosso Serviço Principal', f'Conheça o que a {name} oferece em {city or "nossa região"}.'),
        service_card('ph-crown', 'Diferencial', 'Aquele algo a mais que destaca a gente da concorrência.'),
        service_card('ph-check-circle', 'Atendimento Dedicado', 'Atenção personalizada do início ao fim, do jeito que você merece.'),
        service_card('ph-whatsapp-logo' if has_whatsapp else 'ph-calendar', 'Fale Direto Conosco', 'Tire suas dúvidas e feche negócio rapidinho, sem burocracia.'),
    ])

    # ---------- Horário ----------
    if hours:
        hours_text = esc(hours)
    elif has_whatsapp:
        hours_text = 'Consulte o horário de funcionamento pelo WhatsApp.'
    else:
        hours_text = 'Consulte o horário de funcionamento pelo Google.'

    # ---------- Endereço ----------
    if address:
        address_line_1 = esc(address)
        address_line_2 = f'<br>{esc(city)}' if city and city.lower() not in address.lower() else ''
    else:
        address_line_1 = esc(city) if city else 'Endereço sob consulta'
        address_line_2 = ''

    # ---------- Telefone (bloco de localização + rodapé) ----------
    if has_whatsapp:
        phone_href = f"https://wa.me/{wa_digits}"
    elif phone:
        phone_href = f"tel:+55{only_digits(phone)}"
    else:
        phone_href = ''

    phone_display = esc(phone or whatsapp_raw)
    if phone_href:
        phone_item = (f'<div class="loc-item"><span class="ic-box">{icon("ph-whatsapp-logo")}</span>'
                       f'<div><b>Telefone / WhatsApp</b><a href="{phone_href}" target="_blank">{phone_display}</a></div></div>')
        phone_footer_icon = f'<a href="{phone_href}" target="_blank" title="WhatsApp">{icon("ph-whatsapp-logo")}</a>'
        phone_display_line = phone_display
    else:
        phone_item = ''
        phone_footer_icon = ''
        phone_display_line = 'Consulte pelo Google'

    # ---------- Instagram (opcional) ----------
    if instagram:
        handle = instagram.rstrip('/').split('/')[-1]
        handle_display = esc('@' + handle if not handle.startswith('@') else handle)
        insta_url = esc(instagram)
        instagram_item = (f'<div class="loc-item"><span class="ic-box">{icon("ph-instagram-logo")}</span>'
                           f'<div><b>Instagram</b><a href="{insta_url}" target="_blank">{handle_display}</a></div></div>')
        instagram_footer_icon = f'<a href="{insta_url}" target="_blank" title="Instagram">{icon("ph-instagram-logo")}</a>'
    else:
        instagram_item = ''
        instagram_footer_icon = ''

    google_footer_icon = f'<a href="{esc(google_url)}" target="_blank" title="Google Maps">{icon("ph-google-logo")}</a>'

    # ---------- Avaliações ----------
    if has_rating:
        reviews_line = f'{reviews} avaliação(ões) reais de clientes no Google Meu Negócio.'
    else:
        reviews_line = 'Ainda sem avaliações públicas no Google — seja um dos primeiros a avaliar.'
    google_reviews_link = f'<a class="btn btn-out" style="color:var(--black);border-color:var(--black)" href="{esc(google_url)}" target="_blank" rel="noopener">Ver no Google</a>'

    # ---------- FAQ ----------
    faq_items = [faq_item('Como funciona o atendimento?', 'É simples: fale direto pelo WhatsApp e a gente te ajuda na hora.')]
    if city:
        faq_items.append(faq_item(f'Vocês atendem em {city}?', f'Sim! A {name} atende em {city} e região.'))
    faq_items.append(faq_item('Qual o horário de funcionamento?', re.sub('<[^<]+?>', '', hours_text) or 'Consulte pelo WhatsApp.'))
    faq_items.append(faq_item('Como faço para tirar dúvidas ou pedir um orçamento?', 'Clique em qualquer botão do WhatsApp no site e fale direto com a gente.'))
    faq_html = ''.join(faq_items)

    business_name_upper = esc(name.upper())
    category_upper = esc((category or 'NEGÓCIO LOCAL').upper())

    # ---------- Fotos reais do perfil do Google (hero, sobre, galeria) ----------
    if photos:
        hero_bg_inline = (
            f"background-image:linear-gradient(135deg, rgba(var(--primary-rgb),.15), rgba(0,0,0,.78)), "
            f"url('{esc(photos[0])}');"
        )
    else:
        hero_bg_inline = ''

    if len(photos) >= 2:
        about_panel_content = f'<img src="{esc(photos[1])}" alt="{esc(name)}">'
    elif len(photos) == 1:
        about_panel_content = f'<img src="{esc(photos[0])}" alt="{esc(name)}">'
    else:
        about_panel_content = '<i class="ph-fill ph-storefront"></i>'

    if len(photos) >= 3:
        gallery_photos = ''.join(gallery_photo(p, f'{name} — foto do perfil no Google') for p in photos[2:8])
        gallery_section = f'''<section class="gallery" id="galeria">
  <div class="container center">
    <span class="sec-tag">Nosso Espaço</span>
    <h2 class="sec-title">Conheça a {esc(name)}</h2>
    <div class="gal-grid">{gallery_photos}</div>
  </div>
</section>'''
    else:
        gallery_section = ''

    tokens = {
        'PAGE_TITLE': f"{esc(name)} | {esc(category) or 'Site Oficial'}",
        'META_DESCRIPTION': f"{esc(name)} em {esc(city)}. Fale com a gente e tire suas dúvidas pelo WhatsApp.",
        'BUSINESS_NAME': esc(name),
        'BUSINESS_NAME_UPPER': business_name_upper,
        'CATEGORY': esc(category) or 'Negócio Local',
        'CATEGORY_UPPER': category_upper,
        'CITY': esc(city) or 'Brasil',
        'PRIMARY': pal['primary'],
        'PRIMARY_RGB': hex_to_rgb_str(pal['primary']),
        'PRIMARY_DARK': pal['primary_dark'],
        'ACCENT': pal['accent'],
        'ACCENT_RGB': hex_to_rgb_str(pal['accent']),
        'ACCENT_DARK': pal['accent_dark'],
        'ON_PRIMARY': pal['on_primary'],
        'HERO_BG_INLINE': hero_bg_inline,
        'ABOUT_PANEL_CONTENT': about_panel_content,
        'GALLERY_SECTION': gallery_section,
        'CTA_HREF': esc(cta_href),
        'CTA_ICON': cta_icon,
        'CTA_LABEL': cta_label,
        'HERO_BADGE_ICON': hero_badge_icon,
        'HERO_BADGE_TEXT': hero_badge_text,
        'HERO_HEADLINE': 'Excelência em',
        'HERO_SUBHEAD': f'{esc(category)}.' if category else 'cada detalhe.',
        'HERO_PARAGRAPH': (f'Atendimento de qualidade e tudo o que você procura, aqui em {esc(city) or "nossa região"}. '
                            f'Fale com a gente agora {"pelo WhatsApp" if has_whatsapp else ""}.'),
        'HERO_STATS': hero_stats,
        'FEATURES_BAR': features_bar,
        'SERVICE_CARDS': service_cards,
        'ABOUT_TEXT': esc(about_text),
        'ABOUT_ITEM_3_TITLE': about3_title,
        'ABOUT_ITEM_3_TEXT': about3_text,
        'HOURS_TEXT': hours_text,
        'RATING': f'{rating_f:.1f}' if has_rating else '—',
        'REVIEW_STARS': stars_html(rating_f),
        'REVIEWS_LINE': reviews_line,
        'GOOGLE_REVIEWS_LINK': google_reviews_link,
        'FAQ_ITEMS': faq_html,
        'ADDRESS_LINE_1': address_line_1,
        'ADDRESS_LINE_2': address_line_2,
        'PHONE_ITEM': phone_item,
        'PHONE_DISPLAY_LINE': esc(phone_display_line),
        'INSTAGRAM_ITEM': instagram_item,
        'MAPS_QUERY': maps_query(name, address, city, lat, lng),
        'PHONE_FOOTER_ICON': phone_footer_icon,
        'INSTAGRAM_FOOTER_ICON': instagram_footer_icon,
        'GOOGLE_FOOTER_ICON': google_footer_icon,
        'FLOAT_CLASS': float_class,
        'YEAR': str(datetime.date.today().year),
    }

    with open(TEMPLATE_PATH, 'r', encoding='utf-8') as f:
        out = f.read()

    for key, value in tokens.items():
        out = out.replace('{{' + key + '}}', value)

    return out


def _reserve_folder(name, base_dir=None):
    """Cria (e reserva) uma pasta unica para o negocio dentro de base_dir,
    nunca sobrescrevendo uma pasta ja existente (incrementa '(2)', '(3)'...)."""
    base_dir = base_dir or DEFAULT_BASE_DIR
    os.makedirs(base_dir, exist_ok=True)

    folder_base = slugify_folder_name(name)
    folder_name = folder_base
    target_dir = os.path.join(base_dir, folder_name)
    n = 2
    while os.path.exists(target_dir):
        folder_name = f"{folder_base} ({n})"
        target_dir = os.path.join(base_dir, folder_name)
        n += 1

    os.makedirs(target_dir)
    return folder_name, target_dir


def save_site_html(name, html, base_dir=None):
    """Salva um HTML ja pronto (tipicamente gerado por uma IA) na pasta
    da empresa. Usado pelo fluxo atual do botao 'Criar Site'."""
    folder_name, target_dir = _reserve_folder(name, base_dir)
    file_path = os.path.join(target_dir, 'index.html')
    with open(file_path, 'w', encoding='utf-8') as f:
        f.write(html)
    return {'folder': folder_name, 'dir': target_dir, 'path': file_path}


def save_logo_image(target_dir, filename, data_url):
    """Salva a logo enviada em <target_dir>/img/. Preserva transparencia:
    SVG salvo cru; PNG/JPG/WEBP normalizados para PNG (mantendo canal alpha
    quando existir). Aceita apenas 'logo.png' ou 'logo.svg'. Retorna o
    caminho relativo salvo ou None."""
    import base64
    from io import BytesIO
    if filename not in ('logo.png', 'logo.svg'):
        print("  [logo] nome recusado: %r" % filename)
        return None
    try:
        b64 = data_url.split(',', 1)[1] if ',' in data_url else data_url
        raw = base64.b64decode(b64)
    except Exception as e:
        print("  [logo] base64 invalido: %s" % e)
        return None

    img_dir = os.path.join(target_dir, 'img')
    os.makedirs(img_dir, exist_ok=True)
    dest = os.path.join(img_dir, filename)
    try:
        if filename.endswith('.svg'):
            with open(dest, 'wb') as f:
                f.write(raw)
        else:
            from PIL import Image
            im = Image.open(BytesIO(raw))
            im = im.convert('RGBA') if ('A' in im.getbands()) else im.convert('RGB')
            max_w = 600
            if im.width > max_w:
                im = im.resize((max_w, int(im.height * max_w / im.width)), Image.LANCZOS)
            im.save(dest, 'PNG')
        return 'img/' + filename
    except Exception as e:
        print("  [logo] falha ao salvar: %s" % e)
        return None


def save_extra_pages(target_dir, files):
    """Salva paginas extras (blog.html + artigos com slug) na mesma pasta do
    site. So aceita nomes de arquivo seguros: <slug>.html (letras minusculas,
    numeros e hifen) — nunca subpastas nem '..' (evita path traversal).
    Retorna a lista de nomes salvos."""
    saved = []
    for fname, content in (files or {}).items():
        if not isinstance(fname, str) or not isinstance(content, str):
            continue
        if not re.match(r'^[a-z0-9][a-z0-9-]*\.html$', fname):
            print("  [blog] nome de arquivo recusado: %r" % fname)
            continue
        with open(os.path.join(target_dir, fname), 'w', encoding='utf-8') as f:
            f.write(content)
        saved.append(fname)
    return saved


def _download_image_bytes(url, timeout=20):
    import urllib.request
    req = urllib.request.Request(url, headers={
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                      "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    })
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def save_gallery_images(target_dir, source, images, max_width=1400):
    """Salva as imagens da secao de Projetos em <target_dir>/img/ como
    projeto-1.jpg, projeto-2.jpg ...  Tudo normalizado para JPEG (<= max_width
    de largura) via Pillow, pra o site funcionar OFFLINE, sem depender de
    URL do Google (que expira).

    - source 'upload': cada item e um data URL base64 (data:image/...;base64,...)
    - source 'google': cada item e uma URL (lh3) que sera baixada.

    Retorna (saved_paths, failed_count).
    """
    import base64
    from io import BytesIO
    from PIL import Image

    img_dir = os.path.join(target_dir, 'img')
    os.makedirs(img_dir, exist_ok=True)

    saved = []
    failed = 0
    for i, item in enumerate(images or []):
        try:
            if source == 'upload':
                b64 = item.split(',', 1)[1] if ',' in item else item
                raw = base64.b64decode(b64)
            else:
                raw = _download_image_bytes(item)

            im = Image.open(BytesIO(raw)).convert('RGB')
            if im.width > max_width:
                new_h = int(im.height * max_width / im.width)
                im = im.resize((max_width, new_h), Image.LANCZOS)

            fname = 'projeto-%d.jpg' % (i + 1)
            im.save(os.path.join(img_dir, fname), 'JPEG', quality=85)
            saved.append('img/' + fname)
        except Exception as e:
            failed += 1
            print("  [galeria] falha na imagem %d: %s" % (i + 1, e))

    return saved, failed


DEFAULT_FORMS_BASE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'Formularios - GMB')


def save_form_html(name, html, base_dir=None):
    """Salva o HTML de um formulario de coleta de requisitos (pos-venda)
    numa pasta propria, separada dos sites gerados."""
    folder_name, target_dir = _reserve_folder(name, base_dir or DEFAULT_FORMS_BASE_DIR)
    file_path = os.path.join(target_dir, 'index.html')
    with open(file_path, 'w', encoding='utf-8') as f:
        f.write(html)
    return {'folder': folder_name, 'dir': target_dir, 'path': file_path}


def render_html_to_pdf(html_path, pdf_path):
    """Converte um HTML ja salvo em PDF usando o Chromium do Playwright
    (mesma dependencia ja usada pelo coletor local — nada novo a instalar).
    Links <a href> continuam clicaveis dentro do PDF gerado."""
    from playwright.sync_api import sync_playwright
    file_url = 'file:///' + html_path.replace('\\', '/')
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page()
        # networkidle: espera fontes/icones de CDN carregarem antes de imprimir
        page.goto(file_url, wait_until='networkidle', timeout=30000)
        page.pdf(
            path=pdf_path,
            format='A4',
            print_background=True,
            margin={'top': '10mm', 'bottom': '10mm', 'left': '8mm', 'right': '8mm'},
        )
        browser.close()
    return pdf_path


def generate_site(data, base_dir=None):
    """Gerador mecanico (template fixo) mantido para uso futuro/fallback.
    O botao 'Criar Site' hoje usa save_site_html() com HTML gerado por IA."""
    folder_name, target_dir = _reserve_folder(data.get('name'), base_dir)
    html_out = render_site(data)
    file_path = os.path.join(target_dir, 'index.html')
    with open(file_path, 'w', encoding='utf-8') as f:
        f.write(html_out)

    return {'folder': folder_name, 'dir': target_dir, 'path': file_path}


if __name__ == '__main__':
    # Teste rápido via terminal
    sample = {
        'name': 'Padaria Pão Quente',
        'category': 'Padaria',
        'city': 'Sorocaba',
        'address': 'R. das Flores, 123 - Centro, Sorocaba - SP, 18010-000',
        'phone': '(15) 99876-5432',
        'whatsapp': '(15) 99876-5432',
        'rating': 4.7,
        'reviews': 152,
        'claimed': True,
        'hours': 'Seg a Sáb: 06h às 20h',
        'social': {'instagram': 'https://instagram.com/padariapaoquente'},
        'googleMapsUrl': '',
        'placeId': '',
    }
    result = generate_site(sample, base_dir=os.path.join(os.path.dirname(os.path.abspath(__file__)), '_test_output'))
    print('Gerado em:', result['path'])

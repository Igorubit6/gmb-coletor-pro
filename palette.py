# ============================================================
# Paleta de cores do protótipo: tenta extrair a cor real do
# negócio a partir das fotos do perfil do Google; se não
# conseguir (sem fotos, download falhou, cor sem graça/neutra
# demais), cai num padrão comercial curado por nicho.
#
# Estrutura de cada paleta:
#   primary       — clara/vibrante, usada como texto sobre fundos escuros
#   primary_dark  — variação mais escura do primary (hover, gradientes)
#   accent        — escura/saturada, usada como texto sobre fundos claros
#   accent_dark   — variação mais escura do accent (faixas de CTA)
#   on_primary    — cor do texto sobre um fundo `primary` (header)
# ============================================================

import colorsys
import io
import re
import unicodedata
import urllib.request

try:
    from PIL import Image
    _HAS_PIL = True
except ImportError:
    _HAS_PIL = False


DEFAULT_PALETTE = {
    'primary': '#7FA8E0', 'primary_dark': '#4E7EC0',
    'accent': '#12345F', 'accent_dark': '#0A1F3D',
    'on_primary': '#0B1220',
}

# (palavras-chave, paleta) — a primeira que bater com a categoria/nicho vence.
NICHE_PALETTES = [
    (['odont', 'dentist', 'ortodont'], {
        'primary': '#4FD1C5', 'primary_dark': '#2FA89D',
        'accent': '#0E6B64', 'accent_dark': '#084842', 'on_primary': '#0B2B28',
    }),
    (['clinica', 'clínica', 'medic', 'saude', 'saúde', 'fisioterap', 'farmacia', 'farmácia', 'laborator'], {
        'primary': '#5AC8E8', 'primary_dark': '#2F9DBF',
        'accent': '#0E4E6B', 'accent_dark': '#083A50', 'on_primary': '#0B1E2B',
    }),
    (['oficina', 'mecanic', 'mecânic', 'auto pec', 'auto peç', 'borracharia', 'funilaria', 'auto center', 'car wash'], {
        'primary': '#F4A340', 'primary_dark': '#C97D22',
        'accent': '#B3141F', 'accent_dark': '#7A0E15', 'on_primary': '#1A1A1A',
    }),
    (['material de construcao', 'material de construção', 'deposito', 'depósito', 'construtora', 'materiais'], {
        'primary': '#F5B800', 'primary_dark': '#C99400',
        'accent': '#C41E2A', 'accent_dark': '#8F1620', 'on_primary': '#1A1A1A',
    }),
    (['barbearia', 'barber'], {
        'primary': '#D9C6A0', 'primary_dark': '#B9A272',
        'accent': '#1A555F', 'accent_dark': '#0E3339', 'on_primary': '#1A1A1A',
    }),
    (['salao', 'salão', 'estetic', 'estétic', 'cabeleir', 'manicure', 'spa', 'depilac', 'depilaç'], {
        'primary': '#F2A6C1', 'primary_dark': '#D4789F',
        'accent': '#7A3B58', 'accent_dark': '#4F2438', 'on_primary': '#1A1A1A',
    }),
    (['academia', 'fitness', 'personal', 'crossfit', 'pilates', 'muay thai', 'jiu-jitsu', 'jiu jitsu'], {
        'primary': '#FF8A3D', 'primary_dark': '#E0631A',
        'accent': '#1A1A1A', 'accent_dark': '#0A0A0A', 'on_primary': '#1A1A1A',
    }),
    (['restaurante', 'pizzaria', 'hamburgueria', 'lanchonete', 'churrascaria', 'delivery', 'comida'], {
        'primary': '#FFB84D', 'primary_dark': '#E09425',
        'accent': '#7A1F1F', 'accent_dark': '#4F1414', 'on_primary': '#1A1A1A',
    }),
    (['padaria', 'confeitaria', 'doceria', 'cafeteria', 'cafe', 'café', 'doces', 'bolos'], {
        'primary': '#E8C07D', 'primary_dark': '#C79A52',
        'accent': '#6B4226', 'accent_dark': '#472B18', 'on_primary': '#1A1A1A',
    }),
    (['advoc', 'juridic', 'jurídic', 'advogad'], {
        'primary': '#7FA8D9', 'primary_dark': '#4E7BB0',
        'accent': '#0B2E52', 'accent_dark': '#06192E', 'on_primary': '#0B1220',
    }),
    (['contab', 'consultoria', 'financeir', 'investimento'], {
        'primary': '#6FCF97', 'primary_dark': '#3FA968',
        'accent': '#1B4D3E', 'accent_dark': '#0F3327', 'on_primary': '#0B1E17',
    }),
    (['pet shop', 'petshop', 'veterinari', 'veterinári'], {
        'primary': '#6FD6C4', 'primary_dark': '#3FAE9A',
        'accent': '#E07A3F', 'accent_dark': '#B85B27', 'on_primary': '#1A1A1A',
    }),
    (['imobiliaria', 'imobiliária', 'corretor de imov', 'corretor de imóv'], {
        'primary': '#8FBF8A', 'primary_dark': '#5E9459',
        'accent': '#14532D', 'accent_dark': '#0B331B', 'on_primary': '#0B1A0F',
    }),
    (['moda', 'boutique', 'loja de roupa', 'vestuario', 'vestuário', 'confeccao', 'confecção'], {
        'primary': '#D9C79E', 'primary_dark': '#B39F6E',
        'accent': '#1A1A1A', 'accent_dark': '#000000', 'on_primary': '#1A1A1A',
    }),
    (['tatuagem', 'tattoo', 'piercing', 'estudio de tatu', 'estúdio de tatu'], {
        'primary': '#E0B84D', 'primary_dark': '#B8933A',
        'accent': '#8C1C24', 'accent_dark': '#5C1218', 'on_primary': '#1A1A1A',
    }),
    (['escola', 'educacao', 'educação', 'curso', 'idiomas', 'reforco', 'reforço'], {
        'primary': '#7FB8E8', 'primary_dark': '#4E8DC4',
        'accent': '#1E3A5F', 'accent_dark': '#142A45', 'on_primary': '#0B1526',
    }),
    (['hotel', 'pousada', 'turismo', 'viagens', 'hostel'], {
        'primary': '#6FC1C9', 'primary_dark': '#3F9AA3',
        'accent': '#0B4F52', 'accent_dark': '#073638', 'on_primary': '#0B1E1F',
    }),
    (['eletronic', 'eletrônic', 'assistencia tecnica', 'assistência técnica', 'informatica', 'informática', 'celular'], {
        'primary': '#7FC8E8', 'primary_dark': '#4E9FC4',
        'accent': '#123A5E', 'accent_dark': '#0A2740', 'on_primary': '#0B1826',
    }),
    (['moveis', 'móveis', 'decoracao', 'decoração', 'marcenaria', 'design de interior'], {
        'primary': '#D8B48A', 'primary_dark': '#B08D5E',
        'accent': '#5A3A22', 'accent_dark': '#3A2515', 'on_primary': '#1A1A1A',
    }),
    (['lavanderia', 'limpeza', 'faxina', 'higienizacao', 'higienização'], {
        'primary': '#8FD1E8', 'primary_dark': '#5AAAC4',
        'accent': '#0E5C73', 'accent_dark': '#093F4F', 'on_primary': '#0B1B21',
    }),
]


def _normalize(text):
    text = unicodedata.normalize('NFKD', str(text or '')).encode('ascii', 'ignore').decode('ascii')
    return text.lower()


def niche_palette(category, niche):
    text = _normalize(f'{category or ""} {niche or ""}')
    for keywords, palette in NICHE_PALETTES:
        for kw in keywords:
            if _normalize(kw) in text:
                return palette
    return DEFAULT_PALETTE


def _hex(r, g, b):
    return '#{:02X}{:02X}{:02X}'.format(max(0, min(255, r)), max(0, min(255, g)), max(0, min(255, b)))


def _hls_to_hex(h, l, s):
    r, g, b = colorsys.hls_to_rgb(h, l, s)
    return _hex(round(r * 255), round(g * 255), round(b * 255))


def _dominant_hue(image_bytes):
    """Extrai a matiz (hue) dominante 'com personalidade' de uma imagem —
    ignora tons quase brancos/pretos/cinzas, que não fazem uma cor de marca."""
    img = Image.open(io.BytesIO(image_bytes)).convert('RGB')
    img.thumbnail((150, 150))
    small = img.quantize(colors=10, method=Image.MEDIANCUT)
    pal = small.getpalette()
    counts = sorted(small.getcolors(), reverse=True)
    for count, idx in counts:
        r, g, b = pal[idx * 3], pal[idx * 3 + 1], pal[idx * 3 + 2]
        h, l, s = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
        if s > 0.18 and 0.15 < l < 0.85:
            return h
    return None


def palette_from_hue(h):
    """Monta uma paleta harmônica (mesma matiz) a partir de uma matiz 0..1:
    primary claro/vibrante (pro fundo escuro), accent escuro/saturado (pro fundo claro)."""
    return {
        'primary': _hls_to_hex(h, 0.60, 0.75),
        'primary_dark': _hls_to_hex(h, 0.42, 0.70),
        'accent': _hls_to_hex(h, 0.30, 0.65),
        'accent_dark': _hls_to_hex(h, 0.20, 0.60),
        'on_primary': '#1A1A1A',
    }


def palette_from_photos(photo_urls, timeout=4):
    """Tenta baixar as 1-2 primeiras fotos e extrair uma cor de marca real.
    Retorna None se não houver Pillow, fotos, ou nenhuma cor com personalidade."""
    if not _HAS_PIL or not photo_urls:
        return None
    for url in photo_urls[:2]:
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                data = resp.read()
            hue = _dominant_hue(data)
            if hue is not None:
                return palette_from_hue(hue)
        except Exception:
            continue
    return None


def resolve_palette(category, niche, photo_urls):
    return palette_from_photos(photo_urls) or niche_palette(category, niche)

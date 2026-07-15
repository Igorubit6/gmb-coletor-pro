# -*- coding: utf-8 -*-
import sys
import re
import json
import urllib.parse
import urllib.request
import time
from playwright.sync_api import sync_playwright

# Garante codificacao UTF-8 para evitar erros de console no Windows
if sys.platform.startswith('win'):
    try:
        sys.stdout.reconfigure(encoding='utf-8')
        sys.stderr.reconfigure(encoding='utf-8')
    except AttributeError:
        pass

def clean_text(val):
    if not val:
        return ""
    # Remove caracteres da Area de Uso Privado (como \ue0b0, \ue0c8, etc.)
    cleaned = re.sub(r'[\uE000-\uF8FF]', '', val)
    # Substitui quebras de linha e espacos múltiplos por espaco simples
    cleaned = re.sub(r'\s+', ' ', cleaned)
    return cleaned.strip()

def log(msg, level="info"):
    timestamp = time.strftime("%H:%M:%S")
    sys.stderr.write(f"[{timestamp}] [{level.upper()}] {msg}\n")
    sys.stderr.flush()

def scrape_website_for_details(url):
    email = ""
    social = {"instagram": "", "facebook": "", "linkedin": ""}
    
    if not url:
        return email, social
        
    # Limpa e formata a URL
    url = url.strip()
    if not url.startswith("http://") and not url.startswith("https://"):
        url = "https://" + url
        
    log(f"Enriquecendo dados visitando o site: {url}", "info")
    try:
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
            }
        )
        # Timeout curto para nao atrasar muito a coleta
        with urllib.request.urlopen(req, timeout=5) as response:
            html = response.read().decode("utf-8", errors="ignore")
            
            # Regex para e-mails válidos (evita extensoes de imagem/estilo)
            emails = re.findall(r'[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}', html)
            valid_emails = []
            for e in emails:
                ext = e.split('.')[-1].lower()
                if ext not in ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'css', 'js', 'html', 'ico']:
                    # Evita Whatsapp/Make/Zapier patterns no email
                    if "whatsapp" not in e.lower() and "wix" not in e.lower():
                        valid_emails.append(e)
            if valid_emails:
                email = valid_emails[0]
                log(f"  ↳ E-mail encontrado: {email}", "success")
                
            # Regex para Instagram
            insta_match = re.search(r'https?://(?:www\.)?instagram\.com/([a-zA-Z0-9_\.]+)/?', html)
            if insta_match:
                username = insta_match.group(1).split('?')[0].split('#')[0]
                social["instagram"] = f"https://instagram.com/{username}"
                log(f"  ↳ Instagram encontrado: {social['instagram']}", "success")
                
            # Regex para Facebook
            fb_match = re.search(r'https?://(?:www\.)?facebook\.com/([a-zA-Z0-9_\.]+)/?', html)
            if fb_match:
                username = fb_match.group(1).split('?')[0].split('#')[0]
                social["facebook"] = f"https://facebook.com/{username}"
                log(f"  ↳ Facebook encontrado: {social['facebook']}", "success")
                
            # Regex para LinkedIn
            li_match = re.search(r'https?://(?:www\.)?linkedin\.com/(?:in|company)/([a-zA-Z0-9_\-]+)/?', html)
            if li_match:
                username = li_match.group(1).split('?')[0].split('#')[0]
                social["linkedin"] = f"https://linkedin.com/company/{username}"
                log(f"  ↳ LinkedIn encontrado: {social['linkedin']}", "success")
    except Exception as e:
        log(f"Não foi possível enriquecer dados pelo site {url}: {e}", "warn")
        
    return email, social

def extract_reviews(page, max_reviews=5):
    """Extrai avaliacoes reais (autor, estrelas, texto) da aba 'Avaliacoes'
    da ficha do Google Maps. Usadas como depoimentos reais no site gerado."""
    testimonials = []
    try:
        tabs = page.locator('button[role="tab"]').all()
        reviews_tab = None
        for t in tabs:
            label = (t.get_attribute("aria-label") or "") + " " + (t.inner_text() or "")
            if re.search(r"avalia", label, re.I):
                reviews_tab = t
                break
        if not reviews_tab:
            return testimonials

        reviews_tab.click()
        page.wait_for_timeout(1800)
        page.mouse.wheel(0, 2500)
        page.wait_for_timeout(1200)

        candidates = []
        seen_ids = set()
        for card in page.locator('div[data-review-id]').all():
            review_id = card.get_attribute('data-review-id')
            if not review_id or review_id in seen_ids:
                continue
            seen_ids.add(review_id)

            author = ""
            try:
                author_el = card.locator('.d4r55').first
                if author_el.count() > 0:
                    author = clean_text(author_el.inner_text()).split(' - ')[0].strip()
            except Exception:
                pass

            stars = 0
            try:
                star_el = card.locator('span[role="img"][aria-label*="estrela"]').first
                if star_el.count() > 0:
                    m = re.search(r'(\d+)', star_el.get_attribute('aria-label') or '')
                    if m:
                        stars = int(m.group(1))
            except Exception:
                pass

            text = ""
            try:
                text_el = card.locator('.wiI7pd').first
                if text_el.count() > 0:
                    text = clean_text(text_el.inner_text())
            except Exception:
                pass

            if author and text:
                candidates.append({"author": author, "rating": stars, "text": text})

        # Prioriza as avaliacoes mais positivas pra servirem de depoimento/prova social
        candidates.sort(key=lambda r: r["rating"], reverse=True)
        testimonials = candidates[:max_reviews]
    except Exception as e:
        log(f"Não foi possível extrair avaliações com texto: {e}", "warn")
    return testimonials

def extract_place_details(page, url):
    try:
        # Extrai Place ID da URL
        place_id = ""
        place_id_match = re.search(r'!1s(0x[a-fA-F0-9]+:[0-9a-fA-F]+)', url)
        if place_id_match:
            place_id = place_id_match.group(1)
            
        # Extrai coordenadas da URL
        lat, lng = None, None
        coord_match = re.search(r'@(-?\d+\.\d+),(-?\d+\.\d+)', url)
        if coord_match:
            lat = float(coord_match.group(1))
            lng = float(coord_match.group(2))
            
        # Nome do estabelecimento
        name = ""
        try:
            h1_element = page.locator('h1')
            if h1_element.count() > 0:
                name = clean_text(h1_element.first.inner_text())
        except Exception:
            pass
            
        if not name:
            log("Erro: Nome do estabelecimento não encontrado na ficha.", "warn")
            return None
            
        # Categoria
        category = ""
        try:
            category_element = page.locator('button[jsaction*="category"]').first
            if category_element.count() > 0:
                category = clean_text(category_element.inner_text())
            else:
                category_element = page.locator('span[class*="fontBodyMedium"] button').first
                if category_element.count() > 0:
                    category = clean_text(category_element.inner_text())
        except Exception:
            pass
            
        # Nota (Rating) e quantidade de avaliações (Reviews)
        rating = 0.0
        reviews = 0
        try:
            rating_element = page.locator('div[class*="F7nice"] span[aria-hidden="true"]').first
            if rating_element.count() > 0:
                rating_str = rating_element.inner_text().replace(',', '.').strip()
                rating = float(rating_str)
                
            reviews_element = page.locator('div[class*="F7nice"] button[aria-label*="avalia"]').first
            if reviews_element.count() > 0:
                reviews_text = reviews_element.get_attribute("aria-label")
                rev_match = re.search(r'(\d+)', reviews_text.replace('.', '').replace(',', ''))
                if rev_match:
                    reviews = int(rev_match.group(1))
        except Exception:
            pass
            
        # Endereço
        address = ""
        try:
            address_btn = page.locator('button[data-item-id="address"]')
            if address_btn.count() > 0:
                address = clean_text(address_btn.first.inner_text())
        except Exception:
            pass
            
        # Telefone
        phone = ""
        try:
            phone_btn = page.locator('button[data-item-id^="phone:tel:"]')
            if phone_btn.count() > 0:
                phone = clean_text(phone_btn.first.inner_text())
        except Exception:
            pass
            
        # Website
        website = ""
        try:
            website_btn = page.locator('a[data-item-id="authority"]')
            if website_btn.count() > 0:
                website = website_btn.first.get_attribute("href")
                if website and "google.com/url?" in website:
                    parsed = urllib.parse.urlparse(website)
                    qs = urllib.parse.parse_qs(parsed.query)
                    website = (qs.get("q") or [website])[0]
        except Exception:
            pass
            
        # Status de Reivindicação (Claimed)
        # Se contiver os textos de reivindicar ficha, ela está NÃO reivindicada
        claimed = True
        try:
            page_html = page.content().lower()
            if "reivindicar esta empresa" in page_html or "claim this business" in page_html or "reivindicar este empresa" in page_html:
                claimed = False
        except Exception:
            pass
            
        # Horários de funcionamento (opening hours)
        hours = ""
        try:
            hours_element = page.locator('div[data-item-id="oh"]')
            if hours_element.count() > 0:
                raw_hours = hours_element.first.get_attribute("aria-label") or hours_element.first.inner_text()
                hours = clean_text(raw_hours)
        except Exception:
            pass
            
        # Status (Aberto agora, Fechado, etc.)
        status = ""
        try:
            page_text = page.inner_text("body").lower()
            if "aberto agora" in page_text or "open now" in page_text:
                status = "Aberto agora"
            elif "fechado" in page_text or "closed" in page_text:
                status = "Fechado"
        except Exception:
            pass
            
        # Fotos do perfil (usadas para identidade visual do site: cor de marca + galeria)
        photos = []
        try:
            imgs = page.locator('img[src*="googleusercontent.com"]').all()
            seen = set()
            for img_el in imgs:
                src = img_el.get_attribute("src")
                if not src or src in seen:
                    continue
                size_match = re.search(r'=w(\d+)-h(\d+)', src)
                if size_match and int(size_match.group(1)) < 200:
                    continue  # ignora avatares pequenos (foto de quem avaliou, icones, etc.)
                seen.add(src)
                photos.append(src)
                if len(photos) >= 6:
                    break
        except Exception:
            pass

        # Avaliacoes reais com texto (para depoimentos no site gerado)
        testimonials = extract_reviews(page)

        # Enriquecimento com e-mails e redes sociais
        email = ""
        social = {"instagram": "", "facebook": "", "linkedin": ""}
        if website:
            email, social = scrape_website_for_details(website)
            
        # Descobrir a Cidade com base no endereço
        city = ""
        if address:
            # Padrão brasileiro: ... - Bairro, Cidade - Estado, CEP
            # Vamos tentar inferir a cidade
            parts = [p.strip() for p in address.split(',')]
            if len(parts) >= 2:
                city_part = parts[-2]
                if " - " in city_part:
                    city = city_part.split(' - ')[0].strip()
                else:
                    city = city_part
                    
        return {
            "name": name,
            "category": category,
            "phone": phone,
            "whatsapp": phone if any(x in phone for x in ["9", "9-", " 9"]) else "",
            "address": address,
            "website": website,
            "email": email,
            "rating": rating,
            "reviews": reviews,
            "claimed": claimed,
            "priceLevel": "",
            "status": status,
            "hours": hours,
            "description": "",
            "social": social,
            "photos": photos,
            "testimonials": testimonials,
            "placeId": place_id,
            "googleMapsUrl": url,
            "lat": lat,
            "lng": lng,
            "city": city
        }
    except Exception as e:
        log(f"Erro no parseamento da ficha: {e}", "error")
        return None

def scrape_google_maps(query, limit=10, headless=True):
    log(f"Pesquisando: '{query}' (máx. {limit} empresas)", "system")
    results = []
    
    with sync_playwright() as p:
        browser = p.chromium.launch(
            headless=headless,
            args=["--no-sandbox", "--disable-setuid-sandbox", "--disable-gpu", "--disable-dev-shm-usage"]
        )
        
        # User-agent real para evitar blocos e Captchas
        user_agent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
        context = browser.new_context(user_agent=user_agent, viewport={"width": 1280, "height": 800})
        page = context.new_page()
        
        if query.startswith("http://") or query.startswith("https://") or "google.com/maps" in query:
            search_url = query
        else:
            search_url = f"https://www.google.com/maps/search/{urllib.parse.quote(query)}"
        log("Carregando o Google Maps...", "system")
        page.goto(search_url, wait_until="domcontentloaded")
        
        # Caso 1: Redirecionado direto para a ficha de um único local
        current_url = page.url
        if "/maps/place/" in current_url or "/maps/place/" in search_url:
            log("Fui redirecionado diretamente para a ficha do estabelecimento.", "info")
            page.wait_for_selector('h1', timeout=8000)
            lead = extract_place_details(page, current_url)
            if lead:
                results.append(lead)
            browser.close()
            return results
            
        # Caso 2: Lista de resultados (Feed)
        log("Aguardando lista de resultados...", "system")
        try:
            page.wait_for_selector('div[role="feed"]', timeout=8000)
        except Exception:
            # Fallback: verifica se há links de locais na página
            if page.locator('a[href*="/maps/place/"]').count() == 0:
                log("Nenhum resultado encontrado no Google Maps para esta busca.", "warn")
                browser.close()
                return results
                
        # Rola o feed para carregar as empresas
        feed = page.locator('div[role="feed"]')
        seen_urls = set()
        scroll_attempts = 0
        max_scroll_attempts = 25
        
        log("Carregando resultados adicionais na lista...", "info")
        while len(seen_urls) < limit and scroll_attempts < max_scroll_attempts:
            links = page.locator('a[href*="/maps/place/"]').all()
            new_added = False
            for link in links:
                href = link.get_attribute("href")
                if href:
                    clean_href = href.split('?')[0] # Remove query strings repetitivas
                    if clean_href not in seen_urls:
                        seen_urls.add(clean_href)
                        new_added = True
                        if len(seen_urls) >= limit:
                            break
            
            # Se já pegamos o limite necessário de URLs, interrompe o scroll
            if len(seen_urls) >= limit:
                break
                
            # Rola a lista
            if feed.count() > 0:
                page.evaluate('(el) => el.scrollTop = el.scrollHeight', feed.element_handle())
            else:
                page.mouse.wheel(0, 3000)
                
            page.wait_for_timeout(1000)
            scroll_attempts += 1
            
            # Se não encontrar novos links após rolar, pode ter chegado ao fim da lista
            if not new_added and scroll_attempts > 5:
                # Faz uma rolagem final de garantia
                page.wait_for_timeout(1000)
                
        urls_to_scrape = list(seen_urls)[:limit]
        log(f"Encontrados {len(urls_to_scrape)} links de estabelecimentos. Iniciando extração dos detalhes...", "success")
        
        # Visita cada URL para extrair detalhes completos
        for idx, url in enumerate(urls_to_scrape):
            log(f"Extraindo empresa {idx + 1}/{len(urls_to_scrape)}...", "info")
            try:
                page.goto(url, wait_until="domcontentloaded")
                page.wait_for_selector('h1', timeout=6000)
                lead = extract_place_details(page, url)
                if lead:
                    results.append(lead)
                    log(f"  ✓ Coletado: {lead['name']}", "success")
            except Exception as e:
                log(f"Erro ao acessar estabelecimento {url}: {e}", "warn")
                
        browser.close()
        
    return results

if __name__ == "__main__":
    # Suporte a execução direta no terminal: python scraper.py "Dentistas em Curitiba" 3
    if len(sys.argv) > 1:
        q = sys.argv[1]
        lim = int(sys.argv[2]) if len(sys.argv) > 2 else 5
        res = scrape_google_maps(q, lim, headless=True)
        print(json.dumps(res, indent=2, ensure_ascii=False))
    else:
        print("Uso: python scraper.py \"Nicho em Cidade\" [limite]")

# ============================================================
# GMB Coletor Pro - Servidor local com proxy de API embutido
#
# Serve os arquivos do app e oferece o endpoint /proxy?url=...
# que repassa requisicoes para as APIs (SerpAPI, Apify, Outscraper),
# eliminando o bloqueio de CORS do navegador sem depender de
# proxies publicos de terceiros.
#
# Como usar:
#   python server.py
#   Abra http://localhost:8765
#   Em Configuracoes > CORS Proxy, coloque:  /proxy?url=
# ============================================================

import json
import os
import shutil
import subprocess
import urllib.request
import urllib.parse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

PORT = 8765

# Somente estes dominios podem ser acessados via proxy (seguranca)
ALLOWED_HOSTS = {
    "serpapi.com",
    "api.apify.com",
    "api.app.outscraper.com",
    "api.outscraper.com",
    "api.anthropic.com",
    "generativelanguage.googleapis.com",
    "api.groq.com",
}


class AppHandler(SimpleHTTPRequestHandler):

    def end_headers(self):
        # Evita que o navegador sirva app.js/index.html/style.css antigos do
        # cache enquanto o app esta em desenvolvimento ativo.
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        super().end_headers()

    def do_GET(self):
        if self.path.startswith("/proxy"):
            self._handle_proxy("GET")
        elif self.path.startswith("/api/scrape"):
            self._handle_scrape()
        else:
            super().do_GET()

    def do_POST(self):
        if self.path.startswith("/proxy"):
            self._handle_proxy("POST")
        elif self.path.startswith("/api/create-site"):
            self._handle_create_site()
        elif self.path.startswith("/api/ai-claude-code"):
            self._handle_ai_claude_code()
        elif self.path.startswith("/api/create-form"):
            self._handle_create_form()
        else:
            self.send_error(405)

    def _handle_proxy(self, method):
        query = urllib.parse.urlparse(self.path).query
        params = urllib.parse.parse_qs(query)
        target = (params.get("url") or [""])[0]

        host = urllib.parse.urlparse(target).hostname or ""
        if not target.startswith("https://") or host not in ALLOWED_HOSTS:
            self._send_json(400, {"error": f"Destino nao permitido: {host or target}"})
            return

        body = None
        if method == "POST":
            length = int(self.headers.get("Content-Length") or 0)
            body = self.rfile.read(length) if length else None

        headers = {"User-Agent": "GMB-Coletor-Pro/1.0"}
        for h in ("Content-Type", "X-API-KEY", "Authorization",
                  "x-api-key", "anthropic-version", "anthropic-beta"):
            if self.headers.get(h):
                headers[h] = self.headers[h]

        try:
            req = urllib.request.Request(target, data=body, headers=headers, method=method)
            with urllib.request.urlopen(req, timeout=300) as resp:
                payload = resp.read()
                self.send_response(resp.status)
                self.send_header("Content-Type", resp.headers.get("Content-Type", "application/json"))
                self.send_header("Content-Length", str(len(payload)))
                self.end_headers()
                self.wfile.write(payload)
        except urllib.error.HTTPError as e:
            payload = e.read()
            self.send_response(e.code)
            self.send_header("Content-Type", e.headers.get("Content-Type", "application/json"))
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
        except Exception as e:
            self._send_json(502, {"error": f"Falha ao contatar a API: {e}"})

    def _handle_scrape(self):
        query_str = urllib.parse.urlparse(self.path).query
        params = urllib.parse.parse_qs(query_str)
        q = (params.get("q") or [""])[0]
        limit = int((params.get("limit") or ["10"])[0])

        if not q:
            self._send_json(400, {"error": "Parametro 'q' de pesquisa nao informado."})
            return

        try:
            log_msg = f"Iniciando coleta local: '{q}' com limite {limit}."
            print(log_msg)
            import importlib
            import scraper
            importlib.reload(scraper)
            results = scraper.scrape_google_maps(q, limit, headless=True)
            self._send_json(200, results)
        except ImportError as ie:
            print(f"Erro de importacao: {ie}")
            self._send_json(500, {
                "error": "Bibliotecas de raspagem local nao instaladas. Por favor, execute no seu terminal: pip install playwright && python -m playwright install chromium"
            })
        except Exception as e:
            print(f"Erro na raspagem: {e}")
            self._send_json(500, {"error": f"Erro na raspagem local: {str(e)}"})

    def _handle_create_site(self):
        length = int(self.headers.get("Content-Length") or 0)
        if not length:
            self._send_json(400, {"error": "Corpo da requisicao vazio."})
            return

        try:
            body = json.loads(self.rfile.read(length).decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            self._send_json(400, {"error": "JSON invalido."})
            return

        name = (body.get("name") or "").strip()
        html = body.get("html") or ""
        if not name:
            self._send_json(400, {"error": "Informe ao menos o nome da empresa."})
            return
        if not html.strip().lower().startswith(("<!doctype html", "<html")):
            self._send_json(400, {"error": "O conteudo recebido da IA nao parece ser um HTML valido."})
            return

        gallery = body.get("gallery") or None
        extra_files = body.get("extraFiles") or None  # blog.html + artigos (premium)
        logo = body.get("logo") or None

        try:
            import site_generator
            import importlib
            importlib.reload(site_generator)  # sempre pega a versao mais recente do gerador
            result = site_generator.save_site_html(name, html)
            print(f"Site gerado: {result['path']}")

            gallery_saved = 0
            gallery_failed = 0
            if gallery and gallery.get("images"):
                try:
                    saved, failed = site_generator.save_gallery_images(
                        result["dir"], gallery.get("source") or "upload", gallery.get("images") or []
                    )
                    gallery_saved, gallery_failed = len(saved), failed
                    print(f"Galeria: {gallery_saved} imagem(ns) salva(s) em img/, {gallery_failed} falha(s).")
                except Exception as ge:
                    print(f"Erro ao salvar galeria (site foi salvo normalmente): {ge}")

            extra_saved = []
            if extra_files:
                try:
                    extra_saved = site_generator.save_extra_pages(result["dir"], extra_files)
                    print(f"Blog: {len(extra_saved)} pagina(s) extra(s) salva(s): {extra_saved}")
                except Exception as be:
                    print(f"Erro ao salvar paginas do blog (site foi salvo normalmente): {be}")

            logo_saved = None
            if logo and logo.get("dataUrl"):
                try:
                    logo_saved = site_generator.save_logo_image(
                        result["dir"], logo.get("filename") or "logo.png", logo.get("dataUrl")
                    )
                    print(f"Logo salva: {logo_saved}")
                except Exception as le:
                    print(f"Erro ao salvar logo (site foi salvo normalmente): {le}")

            try:
                import webbrowser
                webbrowser.open("file:///" + result["path"].replace("\\", "/"))
            except Exception:
                pass
            self._send_json(200, {
                "ok": True, "folder": result["folder"], "path": result["path"],
                "gallerySaved": gallery_saved, "galleryFailed": gallery_failed,
                "extraSaved": extra_saved, "logoSaved": logo_saved
            })
        except Exception as e:
            print(f"Erro ao salvar site: {e}")
            self._send_json(500, {"error": f"Falha ao salvar o site: {e}"})

    def _handle_create_form(self):
        length = int(self.headers.get("Content-Length") or 0)
        if not length:
            self._send_json(400, {"error": "Corpo da requisicao vazio."})
            return

        try:
            body = json.loads(self.rfile.read(length).decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            self._send_json(400, {"error": "JSON invalido."})
            return

        name = (body.get("name") or "").strip()
        html = body.get("html") or ""
        if not name:
            self._send_json(400, {"error": "Informe ao menos o nome da empresa."})
            return
        if not html.strip().lower().startswith(("<!doctype html", "<html")):
            self._send_json(400, {"error": "O conteudo do formulario nao parece ser um HTML valido."})
            return

        want_pdf = bool(body.get("pdf"))

        try:
            import site_generator
            import importlib
            importlib.reload(site_generator)
            result = site_generator.save_form_html(name, html)
            print(f"Formulario gerado: {result['path']}")

            pdf_path = ""
            if want_pdf:
                try:
                    pdf_path = os.path.join(result["dir"], "documento.pdf")
                    site_generator.render_html_to_pdf(result["path"], pdf_path)
                    print(f"PDF gerado: {pdf_path}")
                except Exception as pe:
                    print(f"Erro ao gerar PDF (HTML foi salvo normalmente): {pe}")
                    pdf_path = ""

            try:
                import webbrowser
                open_target = pdf_path or result["path"]
                webbrowser.open("file:///" + open_target.replace("\\", "/"))
            except Exception:
                pass
            self._send_json(200, {"ok": True, "folder": result["folder"], "path": result["path"], "pdfPath": pdf_path})
        except Exception as e:
            print(f"Erro ao salvar formulario: {e}")
            self._send_json(500, {"error": f"Falha ao salvar o formulario: {e}"})

    def _handle_ai_claude_code(self):
        length = int(self.headers.get("Content-Length") or 0)
        if not length:
            self._send_json(400, {"error": "Corpo da requisicao vazio."})
            return

        try:
            body = json.loads(self.rfile.read(length).decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            self._send_json(400, {"error": "JSON invalido."})
            return

        system = (body.get("system") or "").strip()
        prompt = (body.get("prompt") or "").strip()
        if not prompt:
            self._send_json(400, {"error": "Prompt vazio."})
            return

        claude_bin = shutil.which("claude")
        if not claude_bin:
            self._send_json(500, {
                "error": "Claude Code CLI nao encontrado no PATH. Instale com: npm install -g @anthropic-ai/claude-code"
            })
            return

        # Remove a chave de API do ambiente do subprocesso para forcar o uso
        # da autenticacao OAuth/assinatura ja logada no CLI (nao cobranca por API).
        env = os.environ.copy()
        env.pop("ANTHROPIC_API_KEY", None)

        # system+prompt (que contem dados reais de empresas, texto livre do
        # usuario etc.) vao SEMPRE via stdin, nunca como argumento de linha de
        # comando. No Windows este subprocesso precisa de shell=True para
        # executar o shim claude.cmd, e qualquer texto variavel no argv
        # (nome/endereco de empresa com &, |, %, <, >, aspas...) seria
        # reinterpretado pelo cmd.exe. O argv abaixo so tem tokens fixos e
        # curtos, sem espacos nem caracteres especiais.
        combined = system.strip()
        combined = f"{combined}\n\n---\n\n{prompt}" if combined else prompt

        cmd = [
            claude_bin, "-p",
            "--output-format", "json",
            "--model", "claude-opus-4-8",
            "--tools", "",
            "--no-session-persistence",
        ]

        try:
            proc = subprocess.run(
                cmd,
                input=combined,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                env=env,
                timeout=300,
                shell=(os.name == "nt"),
            )
        except subprocess.TimeoutExpired:
            self._send_json(504, {"error": "O Claude Code demorou demais para responder (limite de 5 minutos)."})
            return
        except Exception as e:
            self._send_json(500, {"error": f"Falha ao executar o Claude Code: {e}"})
            return

        if proc.returncode != 0:
            err = (proc.stderr or proc.stdout or "").strip() or f"codigo de saida {proc.returncode}"
            self._send_json(500, {"error": f"Claude Code retornou erro: {err[:500]}"})
            return

        try:
            data = json.loads(proc.stdout)
        except ValueError:
            self._send_json(500, {"error": "Resposta do Claude Code nao veio em JSON valido."})
            return

        if data.get("is_error"):
            self._send_json(500, {"error": data.get("result") or "Claude Code retornou um erro."})
            return

        self._send_json(200, {"text": data.get("result") or ""})

    def _send_json(self, status, obj):
        payload = json.dumps(obj).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def log_message(self, fmt, *args):
        # Evita vazar a chave de API (presente na query string) no log
        msg = fmt % args
        if "api_key=" in msg:
            msg = msg.split("api_key=")[0] + "api_key=***"
        print(msg)


if __name__ == "__main__":
    try:
        server = ThreadingHTTPServer(("127.0.0.1", PORT), AppHandler)
    except OSError:
        print(f"O GMB Coletor Pro JA esta rodando em http://localhost:{PORT}")
        print("Pode fechar esta janela e usar o navegador normalmente.")
        input("Pressione Enter para fechar...")
        raise SystemExit(0)
    print(f"GMB Coletor Pro rodando em http://localhost:{PORT}")
    print('Em Configuracoes > CORS Proxy, use:  /proxy?url=')
    server.serve_forever()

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
}


class AppHandler(SimpleHTTPRequestHandler):

    def do_GET(self):
        if self.path.startswith("/proxy"):
            self._handle_proxy("GET")
        else:
            super().do_GET()

    def do_POST(self):
        if self.path.startswith("/proxy"):
            self._handle_proxy("POST")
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
        for h in ("Content-Type", "X-API-KEY", "Authorization"):
            if self.headers.get(h):
                headers[h] = self.headers[h]

        try:
            req = urllib.request.Request(target, data=body, headers=headers, method=method)
            with urllib.request.urlopen(req, timeout=180) as resp:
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

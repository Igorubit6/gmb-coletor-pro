# 📍 GMB Coletor Pro

Aplicativo web para **coletar, organizar e exportar dados de empresas do Google Meu Negócio / Google Maps** — com foco em prospecção comercial.

Funciona 100% no navegador (HTML, CSS e JavaScript puro), sem backend obrigatório. Tem um **modo simulação** gratuito para testar na hora e um **modo API real** para coletar empresas de verdade.

---

## ✨ Funcionalidades

- 🔍 **Coleta por nicho + cidade** com console animado mostrando a extração em tempo real.
- 🧪 **Modo Simulação** — banco local de empresas fictícias para testar sem custo nenhum.
- ⚡ **Modo API Real** — integra com **SerpAPI**, **Apify** ou **Outscraper** usando sua própria chave.
- 🗂️ **Tabela de empresas** com busca, filtros (sem website, perfil não reivindicado, sem redes sociais) e modal de detalhes completo.
- 📍 **Botão "Ver Ficha no Google"** — abre a ficha exata da empresa no Google Maps.
- 🚫 **Deduplicação inteligente** — evita salvar a mesma empresa duas vezes (compara Place ID, telefone e nome+cidade normalizados).
- ✅ **Lista de "Já Prospectadas"** — marque empresas que você já abordou (ou cole uma lista) e a coleta as ignora automaticamente.
- 📥 **Exportação para CSV** (abre direto no Excel/Google Sheets, com acentuação correta).
- 🔗 **Webhook** — envia cada empresa coletada para Make.com / Zapier (→ Google Sheets em tempo real).
- 💾 **Persistência local** — tudo fica salvo no navegador (`localStorage`).

---

## 🚀 Como usar

### Opção 1 — Modo simulação (mais rápido)
Basta dar **dois cliques no `index.html`**. O app abre no navegador já funcional, em modo simulação.

### Opção 2 — Com o servidor local (necessário para o modo API real)
O servidor embute um proxy que evita o bloqueio de CORS do navegador ao chamar as APIs.

**Windows:** dê dois cliques em **`Iniciar GMB Coletor.bat`**.

**Qualquer sistema (precisa de Python 3):**
```bash
python server.py
```
Depois acesse **http://localhost:8765**.

---

## 🔑 Modo API Real — chaves gratuitas

Em **Configurações → Modo API Real**, escolha um provedor e cole sua chave:

| Provedor | Plano gratuito | Observação |
|----------|----------------|------------|
| **SerpAPI** | 100 buscas/mês | Cada busca traz ~20 empresas. Simples. |
| **Apify** | US$ 5 de crédito/mês | Mais completo: extrai e-mails e redes sociais. |
| **Outscraper** | 500 leads/mês | Enriquecimento automático de contatos. |

No campo **CORS Proxy**, ao rodar com `python server.py`, use:
```
/proxy?url=
```
> ⚠️ A chave de API fica **somente no seu navegador** (localStorage). Ela nunca é enviada para este repositório nem para terceiros — o proxy local apenas repassa a requisição direto ao provedor.

---

## 🌐 Publicar online (grátis)

Como é um site estático, você pode hospedar em segundos:

- **Netlify Drop:** arraste a pasta em https://app.netlify.com/drop
- **Vercel:** `npm i -g vercel` e rode `vercel` na pasta
- **GitHub Pages:** Settings → Pages → branch `main`

> Em hospedagem estática, o proxy local (`python server.py`) não existe. Para o modo API real online, use um proxy próprio (ex: Cloudflare Worker) ou uma serverless function.

---

## 📁 Estrutura

```
gmb-coletor-pro/
├── index.html          # Interface (sidebar, abas, modais)
├── style.css           # Tema escuro premium
├── app.js              # Lógica: coleta, dedupe, prospectadas, CSV, webhook
├── mockDatabase.js     # Banco de empresas fictícias (modo simulação)
├── server.py           # Servidor local + proxy de API (opcional)
└── Iniciar GMB Coletor.bat
```

---

## 📄 Licença

[MIT](LICENSE) — sinta-se livre para usar, modificar e distribuir.

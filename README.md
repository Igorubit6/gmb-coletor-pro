# 📍 GMB Coletor Pro

Ferramenta de **prospecção comercial** que coleta empresas do **Google Meu Negócio / Google Maps**, organiza tudo num **CRM (funil de vendas)** e ainda **gera sites de venda com IA** a partir dos dados reais de cada empresa.

Interface em HTML/CSS/JS puro (roda no navegador) + um pequeno servidor Python que faz o coletor local, o proxy de API, o salvamento dos sites gerados e a geração de PDFs.

---

## ✨ Funcionalidades

### Coleta & CRM
- 🔍 **Coleta por nicho + cidade** com console mostrando a extração em tempo real.
- 🧪 **Modo Simulação** (grátis, sem chaves) e ⚡ **Modo API Real** (SerpAPI / Apify / Outscraper) — além do **Coletor Local** gratuito via Playwright (sem chave nenhuma).
- 🗂️ **Tabela de empresas** com busca, filtros e modal de detalhes; extrai nota, avaliações, endereço, horário, fotos e **depoimentos reais** do Google.
- 🚫 **Deduplicação** (Place ID / telefone / nome+cidade) e ✅ lista de **Já Prospectadas**.
- 📈 **CRM / funil Kanban** com etapas editáveis, responsável, "passar o bastão", valor, próximo passo, agenda e histórico.
- 📥 Exportação **CSV** e 🔗 **Webhook** (Make.com / Zapier → Google Sheets).

### Geração de sites com IA
- 🌐 **Criar Site** a partir dos dados reais da empresa — um agente de IA escreve um site único e responsivo pra aquele segmento.
- 🎚️ **4 níveis de tamanho:** Enxuto, Mediano, Completo e **Premium (Landing + Blog)** — este gera 4 artigos de SEO, cada um em **URL própria**, com tema idêntico ao da landing.
- 🖼️ **Seção de Projetos** (galeria em carrossel) — imagens da ficha do Google (baixadas localmente) ou upload próprio.
- 🏷️ **Logotipo** — criado do zero pela IA (com orientação opcional) ou enviado por você (PNG/SVG com transparência preservada).
- 💬 **Depoimentos** reais do Google ou gerados por IA, em cards premium com estrelas.
- 📅 **Pop-up de agendamento** (tipo de serviço → data opcional → WhatsApp com mensagem pronta) e 📝 **formulário de contato**.
- 🤖 **Multi-provedor de IA por geração:** **Claude Code** (usa seu plano, sem chave), **Gemini** e **Groq** (grátis) ou **Claude API** (paga). Todos os sites funcionam **offline** (imagens salvas localmente).

### Pós-venda
- 💬 **Mensagens** — fluxos de abordagem em etapas com variações, pra copiar/colar no WhatsApp (placeholders preenchidos com os dados da empresa).
- 📝 **Formulários** de coleta de requisitos + **Guia de Entrega** em PDF (passo a passo pro cliente comprar domínio, liberar DNS etc.).

---

## 🧰 Instalação (em qualquer máquina)

Requer **Python 3.9+**.

```bash
# 1. Clonar o repositório
git clone https://github.com/Igorubit6/gmb-coletor-pro.git
cd gmb-coletor-pro

# 2. Instalar as dependências Python
pip install -r requirements.txt

# 3. Instalar o navegador do Playwright
#    (necessário para o Coletor Local, o download de fotos do Google e a geração de PDF)
python -m playwright install chromium

# 4. Iniciar o servidor
python server.py
```

Depois acesse **http://localhost:8765**.

**Windows:** também dá pra usar o atalho — dois cliques em **`Iniciar GMB Coletor.bat`** (ele sobe o servidor e abre o navegador).

> **Modo simulação sem instalar nada:** dá pra abrir o `index.html` com dois cliques que ele funciona em modo simulação. Mas para o coletor local, geração de sites com IA e PDFs, rode com `python server.py`.

### Para gerar sites com IA
Escolha o provedor em **Configurações** (ou no pop-up "Personalizar Site"):
- **Claude Code (recomendado, sem chave):** tenha o [Claude Code](https://claude.com/claude-code) instalado e logado na máquina (`claude`). Usa seu plano, sem cobrança de API à parte.
- **Gemini / Groq (grátis):** crie uma chave gratuita e cole em Configurações → chaves de IA.
- **Claude API (paga):** cole a chave `sk-ant-...` (o app pede confirmação antes de cada uso, pois cobra).

---

## 🔑 Modo API Real (coleta) — chaves gratuitas

Em **Configurações → Modo API Real**, escolha um provedor e cole sua chave (ou use o **Coletor Local**, que não precisa de chave):

| Provedor | Plano gratuito | Observação |
|----------|----------------|------------|
| **Coletor Local** | ilimitado | Usa o Chromium do Playwright na sua máquina. Sem chave. |
| **SerpAPI** | 100 buscas/mês | Cada busca traz ~20 empresas. |
| **Apify** | US$ 5 de crédito/mês | Extrai e-mails e redes sociais. |
| **Outscraper** | 500 leads/mês | Enriquecimento de contatos. |

> ⚠️ **Suas chaves ficam somente no navegador (localStorage).** Nunca são enviadas para este repositório nem para terceiros — o servidor local só repassa a requisição ao provedor.

---

## 📁 Estrutura

```
gmb-coletor-pro/
├── index.html          # Interface (abas, modais, pop-ups)
├── style.css           # Tema
├── app.js              # Lógica: coleta, CRM, geração de sites/blog, mensagens, formulários
├── mockDatabase.js     # Banco fictício (modo simulação)
├── server.py           # Servidor local: proxy de API, salvar sites, IA Claude Code, PDFs
├── scraper.py          # Coletor local (Playwright) do Google Maps
├── site_generator.py   # Salva sites, imagens da galeria/logo, páginas do blog, PDFs
├── palette.py          # Extração de paleta de cores (auxiliar)
├── site_template.html  # Template mecânico legado (fallback)
├── requirements.txt    # Dependências Python (playwright, Pillow)
└── Iniciar GMB Coletor.bat
```

Conteúdo gerado (sites, formulários, PDFs) fica em pastas locais (`Venda Site - GMB/`, `Formularios - GMB/`) que **não** vão para o repositório.

---

## 🌐 Publicar um site gerado

Cada site é uma pasta autocontida (HTML + `img/` + páginas do blog). Suba a **pasta inteira**:

- **Netlify Drop:** arraste a pasta em https://app.netlify.com/drop
- **Vercel:** `npm i -g vercel` e rode `vercel` na pasta
- **Cloudflare Pages / GitHub Pages:** aponte para a pasta do site

---

## 📄 Licença

[MIT](LICENSE) — sinta-se livre para usar, modificar e distribuir.

# Escriba IA

Grave a conversa com o cliente (ou envie o áudio) e receba o seu documento do Word preenchido, com o segundo da conversa em cada resposta. Ferramenta da Comunidade Maestros da IA.

- Produção: https://escribaia.maestrosdaia.com
- Site estático (Netlify), sem servidor próprio: login pelo gate compartilhado (n8n). A IA usa a chave do Google do membro, direto do navegador.

## Arquivos

| Arquivo | O que faz |
|---|---|
| `escriba-som.js`, `escriba-som-worker.js` | Reamostra para 16 kHz, codifica em MP3, mede o volume e escolhe onde cortar (sempre numa pausa) |
| `gravador-worklet.js`, `escriba-grava.js` | Microfone, som de uma aba e importação de áudio e vídeo |
| `escriba-guarda.js` | Gravações, conversas e modelos no IndexedDB deste navegador |
| `escriba-docx.js` | Abre, lê, preenche e escreve .docx sem mexer no resto do arquivo |
| `escriba-ia.js` | Pedidos ao Google e as conferências em código: trecho, números, nomes que só o áudio contou, segunda escuta |
| `escriba-oficio.js` | A sequência: transcrever, quem é quem, preencher, ouvir de novo, mensagem, anexo |
| `escriba-traco.js`, `escriba-folha.js` | O traço na fuligem e a folha do documento |
| `tela-*.js`, `app.js` | As telas e o começo da ferramenta |
| `modelos/`, `exemplo/` | Três modelos prontos e a conversa inventada do exemplo |

Os testes ficam no repositório da comunidade, em `tests/escriba-ia/`.

## Licenças de terceiros

- `vendor/mediabunny.min.mjs`: Mediabunny 1.66.8, MPL 2.0, sem modificações. Código-fonte: https://github.com/Vanilagy/mediabunny
- `vendor/lame.min.js`: lamejs 1.2.1 (LAME em JavaScript), LGPL 3.0, sem modificações. Código-fonte: https://github.com/zhuker/lamejs
- `fonts/`: Old Standard TT e Hanken Grotesk, SIL Open Font License.
- `exemplo/conversa.mp3`: conversa inventada, vozes do Kokoro-82M (Apache 2.0).

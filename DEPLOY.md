# Deploy

Sempre de dentro desta pasta, para o netlify.toml ser lido:

    netlify deploy --dir . --site f1b65495-9b42-4b12-9b02-5a1d5fef2b9e          # prévia
    netlify deploy --dir . --site f1b65495-9b42-4b12-9b02-5a1d5fef2b9e --prod   # produção

Depois do deploy, conferir os cabeçalhos servidos:

    curl -sI https://escribaia.maestrosdaia.com | grep -iE "content-security-policy|permissions-policy"

A gravação precisa de `microphone=(self)` e `display-capture=(self)`; o áudio, de `media-src 'self' blob:`; a codificação, de `worker-src 'self'`.

Voltar uma versão: Netlify, site escriba-ia-maestros, Deploys, abrir o deploy anterior e «Publish deploy».

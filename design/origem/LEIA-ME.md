# Arte-fonte (não editar as cópias em apps/mobile)

Ilustrações, padrão, avatares e ícones de benefícios **na sua versão original** (paleta vermelha antiga).
`scripts/gerar-identidade.py` lê daqui e escreve em `apps/mobile/src/assets/images/` já recolorido com as
cores de `packages/marca/marca.json` - por isso o script pode correr quantas vezes quiseres (é idempotente).
Para substituir uma ilustração: troca o ficheiro aqui e volta a correr o script.

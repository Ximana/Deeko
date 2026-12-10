# ADR 0005 - Ficheiros multimédia no Cloudinary (em vez do Firebase Storage)

**Estado:** aceite

## Decisão
Imagens, vídeos e comprovativos passam a viver no Cloudinary. O Firebase Storage deixa de ser usado (sem `storage.rules`, sem emulador de Storage, sem `@react-native-firebase/storage`).

## Como
- Envio **directo** do telemóvel ao Cloudinary, com assinatura dada por uma Cloud Function só a quem tem permissão (`assinarUploadMidia`).
- Os limites de tamanho/formato, que o Cloudinary não impõe num envio assinado, são conferidos a seguir (`confirmarUploadMidia`), que apaga o que os viola.
- As regras do antigo `storage.rules` vivem em `firebase/functions/cloudinary/` e têm testes.
- Comprovativos: entrega `authenticated` (privada); a equipa vê por URL temporário.
- O segredo `CLOUDINARY_API_SECRET` só existe nas Functions (Secret Manager). A app não tem chaves.

## Consequências
- Um ambiente (*product environment*) do Cloudinary por ambiente Firebase.
- Não há emulador do Cloudinary: em desenvolvimento local usa-se o ambiente `dev`.
- Envios assinados nunca confirmados ficam órfãos (a rever na consola).
- Guia de configuração: `docs/CONFIGURAR_CLOUDINARY.md`.

# Espaço de publicidade

A faixa **"Publicite aqui!"** aparece **sob o menu inferior, em todos os ecrãs**. Hoje é um espaço **próprio**
(texto + link), **não** uma rede de anúncios.

## Configuração

Tudo em `apps/mobile/src/config/publicidade.js`:

| Opção | O que faz |
|---|---|
| `ACTIVA` | `true` mostra a faixa; `false` remove-a de todos os ecrãs (a app ocupa o ecrã todo). |
| `TEXTO` | Texto mostrado enquanto não há anúncio real. |
| `ALTURA` | Altura em dp, sem contar a área segura do telemóvel. |
| `LINK` | URL aberto ao tocar (`https://wa.me/244…`, `mailto:…`). `null` = não faz nada. |

## Comportamento

- **Subscrição activa → a faixa desaparece** (ligado ao `ContextoSubscricao`; é o benefício "Experiência sem anúncios").
- Quando a faixa está activa, **é ela** que fica encostada ao fundo e trata da área segura inferior. Por isso os componentes
  acima (menu, login…) usam `insetInferior(insets)` em vez de `insets.bottom`. **Usa sempre essa função** em ecrãs novos
  com conteúdo junto ao fundo, senão fica espaço a mais ou a menos.
- O componente é `BannerPublicidade` (`apps/mobile/src/components/`), montado em `NavegadorRaiz.js`.

## Decisão da Fase 12: faixa própria (não rede de anúncios)

**Decidido: manter a faixa própria**, agora com campanhas geridas no back-office (**Publicidade**). Razões:

1. **Receita e produto:** a faixa vende-se directamente a marcas locais (parceiros da Fezada, lojas de desporto), com texto e link controlados; a receita recorrente que a fase procura é a **subscrição**, e a publicidade existe sobretudo para a justificar («sem anúncios»).
2. **Privacidade e lojas:** uma rede (AdMob) obriga a activar o *Advertising ID*, consentimento (UMP/GDPR), *App Tracking Transparency* no iOS e rever os formulários de privacidade das lojas. Hoje a app declara que não rastreia.
3. **Risco técnico:** `react-native-google-mobile-ads` é um módulo nativo novo (Android/iOS) que não se consegue validar sem dispositivos e contas AdMob; fica como projecto à parte se o volume de utilizadores o justificar.
4. **Reversível:** o componente `BannerPublicidade` é o único sítio onde o anúncio se desenha; trocar a fonte mais tarde não mexe no resto.

**Como funciona agora**
- Campanhas em `anuncios/{id}` (back-office › Publicidade): `anunciante`, `texto` (≤ 80), `link` (`https://` ou `mailto:`, opcional), janela `inicio`–`fim` (opcional), `ordem`, `estado`.
- A app mostra **uma** de cada vez: a de menor `ordem` que esteja `ACTIVO` e dentro da janela. Sem nenhuma, o **texto da casa** de `apps/mobile/src/config/publicidade.js` («Publicite aqui!»).
- **Subscrição activa → sem faixa** (e sem ler campanhas). Quando expira, a faixa volta no instante do fim. Enquanto não se sabe se a conta é subscritora (arranque/reinstalação) não se mostra anúncio.
- Convidado/demo e ecrãs antes do login: só o texto da casa. `PUBLICIDADE.ACTIVA = false` desliga a faixa em todo o lado.
- Segurança: as regras só deixam a app ler campanhas `ACTIVO`; só a Function auditada escreve; o link é validado no servidor **e** na app (nunca outro esquema além de https/mailto).
- Não há contagem de impressões/cliques (fica como evolução: eventos de analítica anónimos, quando houver anunciantes a pedir relatórios).

## Se um dia se adoptar uma rede (AdMob)

1. Pacote `react-native-google-mobile-ads`, IDs de anúncio por ambiente e **consentimento**.
2. ⚠️ O `firebase.json` desliga hoje o *Advertising ID* e os sinais de publicidade (`google_analytics_adid_collection_enabled`, `analytics_default_allow_ad_*`). Reavalia essas chaves, a permissão `AD_ID` do Android, o *App Tracking Transparency* do iOS e os formulários das lojas.
3. Substitui o desenho dentro de `BannerPublicidade`; a regra «subscritor activo não vê» e o `subscricaoPronta` mantêm-se.

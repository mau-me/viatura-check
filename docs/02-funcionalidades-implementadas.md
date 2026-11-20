# 02 — Funcionalidades Implementadas

> Registro de todas as funcionalidades **já existentes** no sistema, organizadas por módulo, com
> referência real aos arquivos do código. Tudo aqui está `✅ Implementado`.

---

## Sumário

1. [Minhas Viaturas (`/`)](#1-minhas-viaturas-)
2. [Carga de viatura (`/carga`)](#2-carga-de-viatura-carga)
3. [Devolução de viatura (`/devolucao/[id]`)](#3-devolução-de-viatura-devolucãoid)
4. [Captura de fotos](#4-captura-de-fotos)
5. [Checklist de verificação](#5-checklist-de-verificação)
6. [Submissão e persistência (Server Actions + GridFS)](#6-submissão-e-persistência-server-actions--gridfs)
7. [Página de sucesso (`/sucesso`)](#7-página-de-sucesso-succes)
8. [Autenticação e login](#8-autenticação-e-login)
9. [Administração (`/admin`)](#9-administração-admin)
10. [Detalhe do registro (`/admin/[id]`)](#10-detalhe-do-registro-adminid)
11. [Gerenciamento de usuários](#11-gerenciamento-de-usuários)
12. [Gerenciamento de viaturas](#12-gerenciamento-de-viaturas)
13. [Servir fotos via API (`/api/photos/[id]`)](#13-servir-fotos-via-api-apiphotosid)
14. [PWA e tema](#14-pwa-e-tema)
15. [Monitoramento de armazenamento e limpeza de fotos](#15-monitoramento-de-armazenamento-e-limpeza-de-fotos)
16. [Notificações de alteração](#16-notificações-de-alteração)

---

## 1. Minhas Viaturas (`/`)

**Status:** ✅ Implementado
**Requisitos:** RF-01, RF-11
**Acesso:** autenticado

**O que faz:** a rota `/` exibe as viaturas do policial logado. Mostra:
- Card com viatura em aberto (se houver) + botão "Devolver Viatura"
- Botão "Nova Carga" (desabilitado se viatura em aberto)
- Lista de registros anteriores do policial (histórico)

**Arquivos:**
- `app/page.tsx` — server wrapper com autenticação
- `components/app/UserDashboardClient.tsx` — client component da tela Minhas Viaturas

**Regras de negócio:**
- Um policial não pode ter mais de 1 viatura em aberto simultaneamente
- A viatura em aberto é exibida com placa, km inicial e data da carga

---

## 2. Carga de viatura (`/carga`)

**Status:** ✅ Implementado
**Requisitos:** RF-01, RF-02, RF-03, RF-05, RF-07, RF-08
**Acesso:** autenticado

**O que faz:** formulário de saída da viatura. Divide-se em cards:
- **Viatura** (select apenas de viaturas disponíveis — sem registro em aberto + km inicial — sem km final)
- **Comandante da Guarnição** (patente [select] + nome de guerra)
- **Tipo de Serviço** (ordinário / intensificação tática / ADM / outros)
- **Policial que Entregou** (patente [select] + nome de guerra — sem matrícula)
- **Verificação** (checklist 13 itens)
- **Fotos** (5 obrigatórias)
- **Observações** (opcional)

**Arquivos:**
- `app/carga/page.tsx` — server wrapper com autenticação
- `components/app/DepartureForm.tsx` — client component do formulário
- `components/app/OfficerFields.tsx` — campos de patente (select) + nome de guerra
- `actions/vehicle-actions.ts` — busca de viaturas para o select

**Detalhes:**
- O policial logado é registrado automaticamente como `departureOfficer` (matrícula do login)
- Verificação: policial não pode criar carga se já tem viatura em aberto
- Verificação: viatura não pode ter registro aberto (por qualquer policial)
- Após submit → redirect para `/sucesso?id=<id>&phase=departure`

---

## 3. Devolução de viatura (`/devolucao/[id]`)

**Status:** ✅ Implementado
**Requisitos:** RF-01, RF-02
**Acesso:** autenticado (apenas o policial que fez a carga)

**O que faz:** formulário de retorno da viatura. Divide-se em:
- Dados da carga (placa + km inicial — read-only)
- **Km Final** (obrigatório, ≥ km inicial)
- **Policial que Recebeu** (patente [select] + nome de guerra)
- **Fotos** (5 obrigatórias — mesmas posições)
- **Observações** (opcional)

**Arquivos:**
- `app/devolucao/[id]/page.tsx` — server wrapper com autenticação
- `components/app/ReturnForm.tsx` — client component do formulário

**Detalhes:**
- Verificação: registro deve existir, estar aberto, e pertencer ao policial logado
- Após submit → redirect para `/sucesso?id=<id>&phase=return`

---

## 4. Captura de fotos

**Status:** ✅ Implementado
**Requisitos:** RF-08, RNF-01, RNF-04

**O que faz:** exibe áreas de captura (Frente, Fundo, Lateral Esquerda, Lateral Direita, Painel).
No celular abre a câmera traseira (`capture="environment"`); também permite escolher da galeria.
Há pré-visualização antes do envio e botão para remover a foto.

**Arquivos:**
- `components/app/PhotoCapture.tsx` — componente de captura
- `lib/validation.ts` — constante `PHOTO_KEYS` (define as 5 posições e labels)

**Uso:**
- Na carga: 5 fotos com prefixo `photo_`
- Na devolução: 5 fotos com prefixo `return_photo_`

---

## 5. Checklist de verificação

**Status:** ✅ Implementado
**Requisitos:** RF-05, RF-06

**O que faz:** apresenta os 13 itens do checklist com seleção de status. Itens do tipo
**boolean** usam OK / Com Alteração (com textarea opcional). Itens do tipo **nível** usam
Vazio / 1/4 / 2/4 / 3/4 / Cheio. Itens do tipo **opção** usam Cartão / Talão / Não Encontrado.

**Arquivos:**
- `components/app/ChecklistItem.tsx` — item do checklist (radio + textarea condicional)
- `lib/validation.ts` — constante `CHECKLIST_ITEMS` (13 itens e labels)

**Itens do checklist:**
1. Óleo do Motor (`oleo_motor`)
2. Arrefecimento (`arrefecimento`)
3. Condições dos Pneus (`pneus`)
4. Partida e Funcionamento do Motor (`partida_motor`)
5. Freios (`freios`)
6. Identificação Visual (`identificacao_visual`)
7. Limpeza (`limpeza`)
8. Iluminação (Farol, Lanterna e Piscas) (`iluminacao`)
9. Retrovisores (Condição, Regulagem e Espelhos) (`retrovisores`)
10. Giroflex e Sirene (`giroflex_sirene`)
11. Opção de Abastecimento (`opcao_abastecimento`) — opção: Cartão / Talão / Não Encontrado
12. Combustível (`combustivel`) — nível: Vazio / 1/4 / 2/4 / 3/4 / Cheio
13. AD Blue (ARLA) (`ad_blue`) — nível: Vazio / 1/4 / 2/4 / 3/4 / Cheio

---

## 6. Submissão e persistência (Server Actions + GridFS)

**Status:** ✅ Implementado
**Requisitos:** RF-09, RNF-04, RNF-05

**Server Actions:**

| Action | Descrição |
|---|---|
| `createDepartureAction(formData)` | Cria registro de carga (status "aberto") |
| `completeReturnAction(id, formData)` | Finaliza devolução (status "fechado") |
| `adminCloseHandoverAction(id)` | Admin fecha registro em aberto |
| `getOpenHandoverByOfficer(matricula)` | Busca registro aberto de um policial |
| `getHandoversAction(query?, status?)` | Lista registros com filtro |
| `getHandoverByIdAction(id)` | Retorna registro completo |
| `deleteHandoverAction(id)` | Exclui registro e fotos |

**Arquivos:**
- `actions/handover-actions.ts` — todas as actions
- `lib/validation.ts` — schemas `departureSchema` e `returnSchema`
- `lib/mongodb.ts` — `connectToDatabase()`
- `lib/gridfs.ts` — `uploadPhoto`, `deletePhoto`

**Regras de negócio:**
- Um policial = uma viatura (não pode ter 2 abertas)
- Uma viatura = um registro aberto
- Km final ≥ Km inicial
- Fotos obrigatórias nas duas fases (5 + 5)
- Admin pode fechar registros em aberto
- `handovers` grava `prefix` (obrigatório) e `plate` (placa real da viatura); registros legados sem `prefix` são resolvidos em tempo de leitura via `vehicles` (comparação normalizada por prefixo ou placa) e podem ser corrigidos com `npm run db:backfill` (`scripts/backfill-handover-prefix.mjs`)

---

## 7. Página de sucesso (`/sucesso`)

**Status:** ✅ Implementado
**Requisitos:** RF-09

**Query params:** `?id=<ObjectId>&phase=departure|return`

**O que faz:** exibe mensagem conforme a fase:
- **Carga:** "Carga registrada!" + lembrete de devolução
- **Devolução:** "Devolução registrada!"

**Arquivos:**
- `app/sucesso/page.tsx`

---

## 8. Autenticação e login

**Status:** ✅ Implementado
**Requisitos:** RF-11

**O que faz:** sistema completo de autenticação com fluxo 3 estados:
- Estado A: matricula → verificar se existe
- Estado B: senha (login) ou primeiro acesso (criar senha)
- Estado C: solicitação de reset de senha

**Arquivos:**
- `app/login/page.tsx` — página de login (3 estados)
- `lib/jwt.ts` — JWT utilities (jose, edge-compatible)
- `lib/auth.ts` — CRUD de usuários, bcrypt
- `actions/auth-actions.ts` — server actions de auth
- `components/app/AuthContext.tsx` — contexto de autenticação
- `components/app/SessionProvider.tsx` — provider de sessão
- `middleware.ts` — proteção de rotas

**Regras:**
- Cookie `viatura_session` (httpOnly, sameSite, secure)
- Todas as rotas protegidas exceto `/login`, `api`, static assets
- Admin só acessa `/admin`

---

## 9. Administração (`/admin`)

**Status:** ✅ Implementado
**Requisitos:** RF-10, RNF-01, RNF-07
**Acesso:** admin e root

**O que faz:** três tabs para admin e quatro para root:
- **Registros:** lista com filtro (Todos / Em Aberto / Fechados), busca, exclusão, fechamento
- **Usuários:** CRUD de usuários
- **Viaturas:** CRUD de viaturas (prefixo, placa, modelo, ano)
- **Armazenamento (somente root):** uso do banco, download de fotos em ZIP e limpeza de fotos antigas

**Arquivos:**
- `app/admin/page.tsx` — server page com tabs
- `app/admin/layout.tsx` — server layout com role guard
- `components/app/AdminLayoutClient.tsx` — admin shell
- `components/app/AdminRecordsClient.tsx` — listagem de registros
- `components/app/UserManagementClient.tsx` — gerenciamento de usuários
- `components/app/VehicleManagementClient.tsx` — gerenciamento de viaturas
- `components/app/StorageDashboardClient.tsx` — monitoramento e limpeza de fotos

---

## 10. Detalhe do registro (`/admin/[id]`)

**Status:** ✅ Implementado
**Requisitos:** RF-10, RNF-07
**Acesso:** admin e root

**O que faz:** exibe o registro completo com duas seções:
- **Carga (Saída):** policial, quem entregou, km inicial, checklist, fotos, observações
- **Devolução (Entrada):** policial que recebeu, km final, fotos, observações

Quando as fotos de uma fase foram removidas do GridFS pela limpeza de armazenamento, a seção exibe
um aviso com a data da remoção em vez das imagens.

**Visualizador de fotos:** tocar ou clicar numa foto abre a imagem em tela cheia, com o rótulo como
legenda.
- Mobile: pinça ou toque duplo para zoom, arrastar para mover a imagem ampliada, deslizar para o lado
  para trocar de foto e deslizar para baixo para fechar
- Desktop: roda do mouse ou botões +/− para zoom, setas do teclado para navegar e `Esc` para fechar
- A navegação fica restrita às fotos da mesma fase (carga ou devolução)

**Arquivos:**
- `app/admin/[id]/page.tsx` — server wrapper com role guard
- `components/app/HandoverDetailClient.tsx` — client component do detalhe
- `components/app/PhotoLightbox.tsx` — visualizador com zoom (`yet-another-react-lightbox`)

---

## 11. Gerenciamento de usuários

**Status:** ✅ Implementado
**Requisitos:** RF-11
**Acesso:** admin e root

**O que faz:** CRUD completo de usuários com:
- Tabela (desktop) e cards (mobile) — responsivo
- Formulário em Dialog (desktop) / Drawer (mobile)
- Busca por nome, matrícula ou patente
- Exclusão com confirmação (AlertDialog)
- Toggle de status ativo/inativo
- Papéis `user`, `admin` e `root`

**Regras de negócio:**
- `root` tem todas as permissões de `admin` e é o único com acesso à aba Armazenamento
- Admin vê usuários root na lista, mas editar, redefinir senha e excluir ficam desabilitados
- Só root pode atribuir o papel `root` ou alterar/excluir um root; a regra é validada também nas
  Server Actions (`actions/auth-actions.ts`), não só na UI
- O primeiro root é promovido direto no banco (ver `docs/07-guia-de-desenvolvimento.md`)

**Arquivos:**
- `components/app/UserManagementClient.tsx` — orchestrador
- `components/app/UserForm.tsx` — formulário (Dialog/Drawer)
- `components/app/UserTable.tsx` — tabela desktop
- `components/app/UserCard.tsx` — card mobile
- `hooks/use-media-query.tsx` — detecção responsiva

---

## 12. Gerenciamento de viaturas

**Status:** ✅ Implementado
**Requisitos:** —
**Acesso:** admin apenas

**O que faz:** CRUD completo de viaturas com:
- Tabela (desktop) e cards (mobile) — responsivo
- Formulário em Dialog (desktop) / Drawer (mobile)
- Busca por prefixo, placa ou modelo
- Exclusão com confirmação (AlertDialog)
- Prefixo no formato N.NNNN (ex.: 7.1301) e placa obrigatórios (ambos distintos)

**Arquivos:**
- `components/app/VehicleManagementClient.tsx` — orchestrador
- `components/app/VehicleForm.tsx` — formulário (Dialog/Drawer)
- `components/app/VehicleTable.tsx` — tabela desktop
- `components/app/VehicleCard.tsx` — card mobile
- `actions/vehicle-actions.ts` — Server Actions (CRUD)
- `lib/validation.ts` — schema `vehicleSchema`

---

## 13. Servir fotos via API (`/api/photos/[id]`)

**Status:** ✅ Implementado
**Requisitos:** RNF-04

**O que faz:** route handler que lê uma foto do GridFS pelo `ObjectId` e a devolve com o
`Content-Type` correto e cache de 1 ano (`immutable`).

**Arquivos:**
- `app/api/photos/[id]/route.ts`
- `lib/gridfs.ts` — `getPhoto`

---

## 14. PWA e tema

**Status:** ✅ Implementado
**Requisitos:** RNF-02, RNF-07

**O que faz:** o app é instalável como PWA (manifest + service worker) e suporta tema claro/escuro
via `next-themes` (padrão: sistema).

**Arquivos:**
- `next.config.mjs` — configuração do `next-pwa`
- `public/manifest.json` — manifesto PWA
- `public/icon-192.png`, `public/icon-512.png` — ícones
- `app/layout.tsx` — `<ThemeProvider>`, `<Toaster />`, metas PWA

---

## 15. Monitoramento de armazenamento e limpeza de fotos

**Status:** ✅ Implementado
**Requisitos:** RNF-01, RNF-04
**Acesso:** root apenas

**O que faz:** quarta aba do `/admin` ("Armazenamento") que acompanha o uso do banco (limite gratuito
do Atlas de 512 MB) e permite liberar espaço apagando apenas as fotos de registros fechados, com
download prévio em ZIP.
- Cards com tamanho das fotos, dados + índices, disco (`storageSize`) e quantidade de registros
- Barra de uso com alerta acima de 80% (atenção) e 90% (crítico)
- Estimativa de registros restantes e tamanho médio por registro
- Seleção de até 25 registros fechados (busca, seleção em massa e total selecionado)
- Download das fotos em ZIP (`carga/`, `devolucao/` e `registro.json` por registro)
- Registros sem backup recente ficam bloqueados para limpeza; o backup vale por 24h
- Limpeza mantém o documento e os IDs das fotos, remove apenas os arquivos do GridFS e grava
  `photosPurged` por fase
- Limpeza de fotos órfãs (sem referência há mais de 1h, bloqueada se não houver registros)
- Histórico das operações na coleção `photo_cleanup_logs`

**Arquivos:**
- `components/app/StorageDashboardClient.tsx` — UI da aba
- `actions/storage-actions.ts` — Server Actions de estatísticas, candidatos, exportação e limpeza
- `app/api/admin/photos/export/route.ts` — gera o ZIP das fotos selecionadas
- `lib/storage.ts` — constantes de limite, TTL de backup, limites de seleção e idade de órfãos
- `lib/gridfs.ts` — `getPhotosMeta`, `openPhotoStream`, `deletePhotos`
- `scripts/backfill-photo-stats.mjs` — preenche `photoStats` em registros antigos
  (`npm run db:photo-stats`)

**Regras de negócio:**
- Só registros com status `fechado` podem ter as fotos removidas
- Toda remoção exige `photosBackup` dentro do TTL configurado
- `/api/photos/[id]` retorna 404 para fotos removidas; o detalhe mostra o aviso de remoção
- Órfãos só são apagados se já existir pelo menos um registro e o upload tiver mais de 1h
- Aba, Server Actions e rota de exportação exigem `requireRoot()` (papel conferido no banco); admin
  não vê a aba e recebe 403 na exportação
- `photosBackup` é gravado quando o servidor termina de gerar o ZIP, mesmo que o download seja
  cancelado no navegador; por isso a UI pede a confirmação de que o arquivo foi salvo

---

## 16. Notificações de alteração

**Status:** ✅ Implementado
**Requisitos:** RF-10
**Acesso:** admin e root

**O que faz:** toda carga registrada com pelo menos um item do checklist em "Alteração" gera uma
notificação para os administradores. Um sino no cabeçalho mostra a quantidade de não lidas e abre a
lista; tocar numa notificação marca como lida e abre o registro em `/admin/[id]`.
- Sino visível em todas as telas para admin e root (usuário comum não vê)
- Contador de não lidas (`9+` acima de 9) e "Marcar todas como lidas"
- Cada item mostra viatura (prefixo ou placa), itens com alteração, policial e tempo relativo
- Atualização a cada 60 s, ao voltar para a aba e ao abrir a lista
- Painel com largura limitada e rolagem para caber no celular

**Arquivos:**
- `components/app/NotificationBell.tsx` — sino, contador e lista
- `components/app/Header.tsx` — exibe o sino para `isStaff`
- `actions/notification-actions.ts` — listar, marcar como lida e marcar todas
- `lib/notifications.ts` — criação da notificação e índice TTL
- `actions/handover-actions.ts` — dispara a notificação em `createDepartureAction`

**Regras de negócio:**
- Só a carga gera notificação (a devolução não tem checklist)
- A leitura é individual: cada admin tem o próprio estado de lida (`readBy`)
- Falha ao gerar a notificação não impede o registro da carga
- Excluir o registro apaga as notificações dele
- Notificações expiram após 90 dias (índice TTL em `createdAt`)
- Apenas dentro do app; notificações push estão em `03-funcionalidades-futuras.md` (4.4)

---

## Componentes de UI disponíveis (shadcn/ui)

Todos em `components/ui/`:

`alert`, `alert-dialog`, `avatar`, `badge`, `button`, `card`, `checkbox`, `dialog`, `drawer`,
`dropdown-menu`, `input`, `label`, `popover`, `radio-group`, `scroll-area`, `select`, `separator`, `sheet`,
`skeleton`, `sonner`, `switch`, `table`, `tabs`, `textarea`.

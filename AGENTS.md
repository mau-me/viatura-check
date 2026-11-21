# AGENTS.md

## Projeto

App web **mobile-first** (Next.js 14 App Router, PWA) de checklist de carga e devolução de viatura da
CIPE Polo Industrial (PMBA). O policial faz login com matrícula, registra a carga (checklist + 5 fotos
no GridFS) e depois a devolução. Admins gerenciam registros, usuários e viaturas; o root também
gerencia o armazenamento.

- Documentação em `docs/` (portal: `docs/README.md`, guia de escrita: `docs/GUIA-DE-ESCRITA.md`).
- `DOCUMENTACAO_PROJETO_VIATURA.md` é a especificação de engenharia original (pt-BR) e está desatualizada
  em relação ao código; `docs/` é a referência.

## Comandos

- `npm run dev` (`dev:network` expõe em `0.0.0.0` para testar no celular) / `npm run build` /
  `npm start` / `npm run lint`
- Scripts de banco (leem `.env.local`): `db:seed` (admin inicial), `db:users`, `db:backfill`
  (prefix/plate legados), `db:photo-stats` (preenche `photoStats`; aceita `-- --dry-run`).
- **Não há testes.** Verificação: `npm run lint` → `npx tsc --noEmit` → `npm run build`.
- **Build com o `next dev` rodando quebra os dois** (compartilham `.next`; erro `PageNotFoundError
  /_document`). Pare o dev ou faça o build numa cópia do projeto (sem `node_modules`/`.next`, com
  symlink para `node_modules`).
- O build regenera `public/sw.js`; reverta com `git checkout -- public/sw.js` antes de commitar.

## Config/ambiente

- **`.env.local` é obrigatório** (não versionado). `lib/mongodb.ts` lança erro no import se faltar
  `MONGODB_URI`; `lib/jwt.ts` e `middleware.ts` exigem `JWT_SECRET`.
- Opcionais: `JWT_EXPIRES_IN`, `SETUP_TOKEN_EXPIRES_IN`, `MAX_PHOTO_SIZE_MB` (padrão 2),
  `STORAGE_LIMIT_MB` (padrão 512), `PHOTO_BACKUP_TTL_HOURS` (padrão 24).
- Banco `viatura` (fixo em `lib/mongodb.ts`). Coleções: `handovers`, `users`, `vehicles`,
  `notifications` (TTL de 90 dias), `photo_cleanup_logs`; GridFS bucket `photos`.
- Path alias `@/*` → raiz do projeto (`tsconfig.json`).

## Autenticação e papéis

- Login por matrícula + senha (bcrypt); sessão JWT (`jose`) em cookie `viatura_session`. Primeiro
  acesso define a senha. `middleware.ts` redireciona sem sessão para `/login` e bloqueia `/admin` para
  quem não é staff.
- Papéis em `lib/roles.ts`: `user`, `admin`, `root`. `isStaff()` = admin ou root; `isRoot()`.
  - `requireAdmin()` (`lib/jwt.ts`) confere o papel **do JWT**; `requireRoot()` (`lib/auth.ts`)
    confere **no banco**. Mudança de papel só vale no JWT após novo login.
  - Root: tudo do admin + aba Armazenamento. Só root atribui/edita/exclui root (validado em
    `actions/auth-actions.ts`, não só na UI). O primeiro root é promovido direto no banco.
- Nunca comparar `role === 'admin'` para checar acesso de staff; use `isStaff()`.

## Armadilhas da stack (desvios de docs genéricas)

- **React 18 (canary do Next 14)**: `useActionState` (React 19) não existe. `useFormState`/
  `useFormStatus` de `react-dom` existem e são usados em `app/login/page.tsx`. Formulários de carga e
  devolução usam `useTransition` + chamada direta da Server Action (`DepartureForm`, `ReturnForm`).
- **shadcn/ui estilo `base-nova`** (`components.json`) sobre `@base-ui/react`: `<Button>` usa prop
  `render` (não `asChild`); RadioGroup usa `value`/`onValueChange`; AlertDialog/Popover usam
  `open`/`onOpenChange`. Não assumir API do shadcn "clássico" (Radix).
- **Refs no base-nova (React 18)**: o código gerado assume React 19 (`ref` como prop). Todo componente
  de `components/ui` usado como `render` de um componente Base UI (ex.: `PopoverTrigger
  render={<Button />}`) precisa de `React.forwardRef`, senão o trigger perde o ref e o popup abre e
  fecha sozinho. `Button` já está com `forwardRef`.
- Para painéis de conteúdo livre (ex.: notificações) use `Popover` (`components/ui/popover.tsx`), não
  `DropdownMenu`: o Menu do Base UI abre no `mousedown`, é modal e tem lógica de seleção no `mouseup`.
- **Tailwind v4** (CSS-first): `postcss.config.mjs` usa `@tailwindcss/postcss`; tokens em
  `app/globals.css` com `@theme inline`. `tailwind.config.ts` é **residual/inativo**.
- **mongodb v7**: no GridFS, `contentType` vai em `metadata` (`lib/gridfs.ts`), não no documento raiz.
- **zod v4**: `z.record` exige 2 argumentos; esquemas em `lib/validation.ts`.

## PWA (next-pwa)

- `next.config.mjs` usa `disable: process.env.NODE_ENV === "development"`. **Não remover**: sem isso o
  `GenerateSW` roda em loop no dev e o service worker com `skipWaiting`+`clientsClaim` recarrega a
  página e **apaga dados digitados no formulário**.
- `public/sw.js`, `public/sw.js.map` e `public/workbox-*.js` são gerados só no build de produção.

## Arquitetura

- Páginas: `/` (Minhas Viaturas), `/carga`, `/devolucao/[id]`, `/sucesso`, `/login`, `/admin`
  (abas Registros, Usuários, Viaturas e, para root, Armazenamento), `/admin/[id]` (detalhe).
- Server Actions (`'use server'`) em `actions/`:
  - `handover-actions.ts` — carga, devolução, listagem, detalhe, fechar e excluir registro. A carga
    com item em `alteracao` dispara `notifyHandoverAlteration` (`lib/notifications.ts`).
  - `auth-actions.ts` — login, senha, CRUD de usuários com guarda de root.
  - `vehicle-actions.ts` — CRUD de viaturas.
  - `storage-actions.ts` — estatísticas e limpeza de fotos (somente root).
  - `notification-actions.ts` — listar e marcar notificações como lidas (staff).
- Route handlers: `app/api/photos/[id]` (GET público das fotos), `app/api/auth/me`,
  `app/api/auth/logout`, `app/api/admin/photos/export` (ZIP via `archiver`, somente root).
- `components/app/` — componentes de negócio (formulários, `ChecklistItem`, `PhotoCapture` com
  compressão no cliente via `compressImage`, `PhotoLightbox`, `NotificationBell`, dashboards admin).
  `components/ui/` — shadcn base-nova (+ `popover.tsx`).
- Exclusão de registro apaga fotos (GridFS) e notificações associadas. Fotos removidas pela limpeza
  ficam marcadas em `photosPurged` e o detalhe mostra aviso no lugar das imagens.

## Identidade visual

- Tokens em `app/globals.css` (claro/escuro): `primary` verde-noite `#15281E`, `brand` couro
  `#7A4524`, `warning` sol `#B05515` (usado para "Com Alteração" e notificações; o vermelho
  `destructive` é só para excluir/erros). Detalhes em `docs/04-arquitetura.md`.
- Tipografia: Barlow (texto) + Barlow Semi Condensed (títulos, prefixo/placa) via `next/font/google`.
  Prefixos e placas usam a classe `.prefixo`, não `font-mono`.
- Fundo: tecido marpat (farda das CIPEs) em `.marpat-fundo`, com véu ajustável por `--marpat-veu`;
  `.faixa-marpat` só no topo do login. Superfícies (cards, popovers) são sólidas.
- Alvos de toque de 44 px (`Button` padrão, inputs, selects, linhas do checklist). Manter.

## Convenções

- App e docs em **pt-BR**. Código **sem comentários** (a menos que peço).
- Ao criar ou alterar funcionalidade, atualizar `docs/02-funcionalidades-implementadas.md` /
  `docs/03-funcionalidades-futuras.md` (e `04`–`07` quando aplicável) seguindo o
  `docs/GUIA-DE-ESCRITA.md` (status ✅/🚧/🔮/⛔, prioridades P0–P3, templates obrigatórios).
- Imagens usam `<img>` com `images.unoptimized: true` (evitar `next/image` em foto de upload dinâmico).
- Commits em pt-BR no padrão Conventional Commits (`feat(escopo): ...`, `fix(...)`, `style(...)`).

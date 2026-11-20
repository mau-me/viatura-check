# 05 — Modelagem de Dados (MongoDB)

> Documento do modelo de dados do sistema: coleções, GridFS, índices e regras de negócio aplicadas
> na persistência. Base para qualquer trabalho futuro em banco.

---

## 1. Banco de dados

- Nome do banco: `viatura` (definido em `lib/mongodb.ts:31`).
- Conexão: `MONGODB_URI` via variável de ambiente (`lib/mongodb.ts:3`).

## 2. Coleção `vehicles` — viaturas cadastradas

```js
{
  _id: ObjectId,
  prefix: "7.1301",          // formato N.NNNN, normalizado, único
  plate: "ABC1D23",          // normalizado: maiúsculas, sem caracteres especiais
  model: "Toyota Hilux",
  year: 2024,
  createdAt: Date,
  updatedAt: Date
}
```

### Regras de negócio

1. Prefixo único — não pode haver duas viaturas com o mesmo prefixo.
2. Prefixo no formato `N.NNNN` (ex.: `7.1301`), validado por regex `^\d\.\d{4}$`.
3. Placa obrigatória, normalizada em maiúsculas, sem caracteres especiais (`vehicleSchema` — `lib/validation.ts`).
4. Prefixo e placa são distintos.

### Índices recomendados

```js
db.vehicles.createIndex({ prefix: 1 }, { unique: true })
db.vehicles.createIndex({ plate: 1 })
```

## 3. Coleção `handovers` — registros de carga/devolução

Estrutura do documento com fluxo de duas fases (carga + devolução):

```js
{
  _id: ObjectId,

  // --- STATUS ---
  status: "aberto" | "fechado",

  // --- DADOS DA VIATURA ---
  prefix: "7.1301",                 // obrigatório, formato N.NNNN
  plate: "ABC1D23",                 // placa real da viatura, normalizada: maiúsculas, sem caracteres especiais

  // --- FASE 1: CARGA (SAÍDA) ---
  departureOfficer: {               // policial que fez a carga (matrícula do login)
    patente: "Sd",
    nome: "João da Silva",
    matricula: "123456"
  },
  deliveringOfficer: {              // quem entregou a viatura
    patente: "Sgt",
    nome: "Maria Souza"
  },
  garrisonCommander: {              // comandante da guarnição
    patente: "Ten",
    nome: "Carlos Lima"
  },
  serviceType: "ordinario",         // "ordinario" | "intensificacao_tatica" | "adm" | "outros"
  serviceTypeOther: "",             // preenchido quando serviceType = "outros"
  kilometers: {
    initial: 45210,                 // preenchido na CARGA
    final: null                     // preenchido na DEVOLUÇÃO (null na carga)
  },
  departureChecklist: {             // checklist na carga
    oleo_motor:             "ok" | "alteracao",
    arrefecimento:          "ok" | "alteracao",
    pneus:                  "ok" | "alteracao",
    partida_motor:          "ok" | "alteracao",
    freios:                 "ok" | "alteracao",
    identificacao_visual:   "ok" | "alteracao",
    limpeza:                "ok" | "alteracao",
    iluminacao:             "ok" | "alteracao",
    retrovisores:           "ok" | "alteracao",
    giroflex_sirene:        "ok" | "alteracao",
    opcao_abastecimento:   "cartao" | "talao" | "nao_encontrado",
    combustivel:            "vazio" | "1/4" | "2/4" | "3/4" | "cheio",
    ad_blue:                "vazio" | "1/4" | "2/4" | "3/4" | "cheio"
  },
  departureChecklistObs: {          // observações dos itens com alteração
    oleo_motor: "Nível do óleo abaixo do mínimo"
  },
  departureObservations: "Observações gerais...",
  departurePhotos: {                // 5 fotos na carga
    frente:          "ObjectIdGridFS",
    fundo:           "ObjectIdGridFS",
    lateral_esquerda:"ObjectIdGridFS",
    lateral_direita: "ObjectIdGridFS",
    painel:          "ObjectIdGridFS"
  },

  // --- FASE 2: DEVOLUÇÃO (ENTRADA) ---
  returnOfficer: {                  // quem recebeu na devolução
    patente: "Cb",
    nome: "Pedro Santos"
  },
  returnPhotos: { ... } | null,     // 5 fotos na devolução (null até devolver)
  returnObservations: "..." | null,
  returnedAt: ISODate(...) | null,  // data da devolução

  // --- ARMAZENAMENTO ---
  photoStats: {                     // tamanho das fotos por fase (gravado no upload)
    departure: { count: 5, bytes: 1241762 },
    return: { count: 5, bytes: 1299581 }   // ausente até a devolução
  },
  photosBackup: {                   // último backup (ZIP) daquele registro
    at: ISODate(...),
    by: "123456"                    // matrícula do admin
  } | null,
  photosPurged: {                   // fotos removidas do GridFS (documento preservado)
    departure?: { at: ISODate(...), by: "123456", count: 5, bytes: 1241762 },
    return?:    { at: ISODate(...), by: "123456", count: 5, bytes: 1299581 }
  },

  // --- METADADOS ---
  createdAt: ISODate(...),
  updatedAt: ISODate(...)
}
```

### Regras de negócio

1. **Um policial = uma viatura**: um policial não pode ter 2 registros abertos simultaneamente.
2. **Uma viatura = um registro aberto**: se a viatura X já tem registro aberto, ninguém pode fazer nova carga nela.
3. **Devolução só pelo dono**: apenas o policial que fez a carga pode registrar a devolução.
4. **Km final ≥ Km inicial**: validação no `returnSchema`.
5. **Fotos obrigatórias nas duas fases**: 5 fotos na carga, 5 fotos na devolução.
6. **Admin pode fechar registros**: o admin pode fechar registros em aberto (sem dados de devolução).
7. **Registro é imutável após fechamento** (sem edição).
8. **Exclusão remove fotos do GridFS e depois o documento** (`deleteHandoverAction`, admin).
9. **Limpeza de fotos preserva o documento**: só remove os arquivos do GridFS e grava
   `photosPurged` por fase; os IDs em `departurePhotos`/`returnPhotos` permanecem.
10. **Limpeza só em registros fechados e com backup recente**: exige `photosBackup` dentro de
    `PHOTO_BACKUP_TTL_HOURS` (padrão 24h); registros em aberto nunca são limpos.
11. **Fotos órfãs** (sem referência em `handovers`, com `uploadDate` há mais de 1h) podem ser
    removidas, mas a operação é bloqueada se não existir nenhum registro (proteção contra erro de
    leitura).
12. **Auditoria**: cada limpeza grava um documento em `photo_cleanup_logs`.

### Mudanças do modelo anterior

- `officer` → `departureOfficer` (renomeado)
- `deliveringOfficer` → mantido (sem matricula)
- `receivingOfficer` → `returnOfficer` (renomeado, preenchido na devolução)
- `checklist` → `departureChecklist` (renomeado)
- `checklistObservations` → `departureChecklistObs` (renomeado)
- `observations` → `departureObservations` (renomeado)
- `photos` → `departurePhotos` (renomeado)
- `status` → NOVO ("aberto" | "fechado")
- `returnPhotos` → NOVO
- `returnObservations` → NOVO
- `returnedAt` → NOVO
- `kilometers.final` → agora null até devolução

## 4. GridFS — bucket `photos`

Gerenciado pelo driver (`lib/gridfs.ts`). Gera as coleções:

- `photos.files` — metadados: `filename`, `length`, `chunkSize`, `uploadDate`, `metadata`.
- `photos.chunks` — blocos binários de 255KB.

### Conteúdo do `metadata`

```js
{ contentType: "image/jpeg" }   // gravado no upload (lib/gridfs.ts:12)
```

> O driver mongodb v7 não aceita `contentType` como opção top-level; por isso ele vai em `metadata`.

### Nomes dos arquivos

- Carga: `{PLACA}_{posicao}_departure.jpg` (ex.: `ABC1D23_frente_departure.jpg`)
- Devolução: `{PLACA}_{posicao}_return.jpg` (ex.: `ABC1D23_frente_return.jpg`)

### Tamanho estimado por registro

- Carga: 5 fotos × ~250KB ≈ 1,25MB
- Devolução: 5 fotos × ~250KB ≈ 1,25MB
- Total por registro completo: ~2,5MB

### Limpeza de fotos

O documento do `handovers` nunca é apagado nesse fluxo. A limpeza (`purgeHandoverPhotosAction`)
remove apenas os arquivos de `photos.files`/`photos.chunks`, mantém os IDs e registra `photosPurged`.
O detalhe (`/admin/[id]`) passa a mostrar o aviso de fotos removidas, e `/api/photos/[id]` retorna
404 para esses IDs.

- Candidatos: registros `fechado` com fotos ainda presentes e sem `photosPurged` na fase
- Backup: o ZIP gerado por `/api/admin/photos/export` grava `photosBackup` no documento
- Fotos órfãs: arquivos sem referência há mais de `ORPHAN_MIN_AGE_MS` (1h)

## 5. Índices recomendados

```js
db.handovers.createIndex({ createdAt: -1 })
db.handovers.createIndex({ prefix: 1 })
db.handovers.createIndex({ plate: 1 })
db.handovers.createIndex({ 'departureOfficer.matricula': 1 })
db.handovers.createIndex({ status: 1 })
db.handovers.createIndex({ status: 1, 'departureOfficer.matricula': 1 })  // busca policial + aberto
db.handovers.createIndex({ status: 1, plate: 1 })                         // busca viatura + aberto
db.vehicles.createIndex({ prefix: 1 }, { unique: true })
db.vehicles.createIndex({ plate: 1 })
```

## 6. Coleção `users`

```js
{
  _id: ObjectId,
  matricula: "123456",          // única
  nome: "João da Silva",
  patente: "Sd",
  email: "email@exemplo.com",
  role: "root" | "admin" | "user",
  passwordHash: "<hash bcrypt>",   // bcryptjs, custo 12
  isActive: true,
  primeiroAcesso: true,
  resetRequested: false,
  createdAt: Date,
  updatedAt: Date,
  lastLoginAt: Date,
  passwordChangedAt: Date
}
```

## 7. Regras de negócio na persistência

1. Prefixo obrigatório (`N.NNNN`) e placa obrigatória na viatura, normalizada em maiúsculas (sem caracteres especiais).
2. Registros legados de `handovers` podem ter `plate` contendo o prefixo (época em que a placa da viatura era opcional/vazia); são resolvidos via `vehicles` com comparação normalizada e corrigidos com `npm run db:backfill` (`scripts/backfill-handover-prefix.mjs`).
2. Kilometragem final **≥** inicial (refine do Zod — `lib/validation.ts`).
3. Todos os 10 itens do checklist devem ter status `ok` ou `alteracao`.
4. As 5 fotos são obrigatórias em cada fase; tamanho máximo por foto = `MAX_PHOTO_SIZE_MB`.
5. "Com Alteração" não exige observação obrigatória (pode ficar vazia).
6. Registro fica "aberto" até devolução ou fechamento pelo admin.
7. Exclusão remove primeiro as fotos do GridFS e depois o documento.

## 8. Coleção `photo_cleanup_logs` — auditoria da limpeza

```js
{
  _id: ObjectId,
  at: ISODate(...),
  by: "123456",                     // matrícula do admin
  action: "purge" | "orphans",
  recordIds: ["<ObjectId>"],        // vazio em "orphans"
  photoCount: 10,                   // arquivos efetivamente removidos
  bytes: 2541343                    // soma de length dos arquivos removidos
}
```

- `purge`: limpeza das fotos de registros fechados (seleção da aba Armazenamento).
- `orphans`: limpeza de arquivos sem referência em `handovers`.

## 9. Coleção `notifications` — notificações para administradores

```js
{
  _id: ObjectId,
  type: "alteracao",
  handoverId: ObjectId,             // registro que gerou a notificação
  title: "7.1301",                  // prefixo ou placa
  message: "2 alterações: Condições dos Pneus, Extintor",
  officer: "Sd João da Silva",
  items: ["Condições dos Pneus", "Extintor"],
  createdAt: ISODate(...),
  readBy: ["<userId>"]              // session.sub de quem já leu
}
```

- Criada em `createDepartureAction` quando algum item do checklist está em `alteracao`.
- Um documento por evento, compartilhado entre os administradores; a leitura é individual.
- Índice TTL `{ createdAt: 1 }` com `expireAfterSeconds` de 90 dias, criado automaticamente na
  primeira notificação (`lib/notifications.ts`).
- Removida junto com o registro em `deleteHandoverAction`.

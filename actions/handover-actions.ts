'use server'

import { revalidatePath } from 'next/cache'
import { connectToDatabase } from '@/lib/mongodb'
import { uploadPhoto, deletePhotos } from '@/lib/gridfs'
import { departureSchema, returnSchema, PHOTO_KEYS } from '@/lib/validation'
import { ObjectId, type Db } from 'mongodb'
import { getSession } from '@/lib/jwt'
import { findUserByMatricula } from '@/lib/auth'
import { escapeRegExp } from '@/lib/utils'
import { isStaff } from '@/lib/roles'
import { notifyHandoverAlteration } from '@/lib/notifications'

const MAX_PHOTO_SIZE = (parseInt(process.env.MAX_PHOTO_SIZE_MB || '2') || 2) * 1024 * 1024

function checkBufferAvailable(): void {
  if (typeof Buffer === 'undefined') {
    throw new Error('Buffer não está disponível no runtime atual')
  }
}

function normalizePlate(raw: string): string {
  const cleaned = (raw || '').replace(/[^A-Za-z0-9.]/g, '').toUpperCase()
  if (/^\d{5}$/.test(cleaned)) {
    return cleaned.slice(0, 1) + '.' + cleaned.slice(1)
  }
  return cleaned
}

interface VehicleRef {
  prefix: string
  plate: string
}

interface VehicleMaps {
  byPrefix: Map<string, VehicleRef>
  byPlate: Map<string, VehicleRef>
}

async function loadVehicleMaps(db: Db): Promise<VehicleMaps> {
  const vehicles = await db
    .collection('vehicles')
    .find({}, { projection: { prefix: 1, plate: 1 } })
    .toArray()
  const byPrefix = new Map<string, VehicleRef>()
  const byPlate = new Map<string, VehicleRef>()
  const ambiguousPrefix = new Set<string>()
  const ambiguousPlate = new Set<string>()
  for (const v of vehicles) {
    if (!v.prefix || typeof v.prefix !== 'string') continue
    const ref: VehicleRef = { prefix: v.prefix, plate: typeof v.plate === 'string' ? v.plate : '' }
    const kp = normalizePlate(v.prefix as string)
    if (kp) {
      if (byPrefix.has(kp) && byPrefix.get(kp)?.prefix !== ref.prefix) ambiguousPrefix.add(kp)
      else byPrefix.set(kp, ref)
    }
    if (v.plate && typeof v.plate === 'string') {
      const kl = normalizePlate(v.plate as string)
      if (kl) {
        if (byPlate.has(kl) && byPlate.get(kl)?.prefix !== ref.prefix) ambiguousPlate.add(kl)
        else byPlate.set(kl, ref)
      }
    }
  }
  ambiguousPrefix.forEach((k) => byPrefix.delete(k))
  ambiguousPlate.forEach((k) => byPlate.delete(k))
  return { byPrefix, byPlate }
}

function resolveFromMaps(doc: Record<string, unknown>, maps: VehicleMaps): VehicleRef {
  const explicitPrefix = typeof doc.prefix === 'string' ? doc.prefix.trim() : ''
  const explicitPlate = typeof doc.plate === 'string' ? doc.plate.trim() : ''
  if (
    explicitPrefix &&
    explicitPlate &&
    normalizePlate(explicitPrefix) !== normalizePlate(explicitPlate)
  ) {
    return { prefix: explicitPrefix, plate: explicitPlate }
  }
  const keys = [normalizePlate(explicitPrefix), normalizePlate(explicitPlate)].filter(Boolean)
  for (const key of keys) {
    const vehicle = maps.byPrefix.get(key) || maps.byPlate.get(key)
    if (vehicle) {
      return { prefix: vehicle.prefix, plate: vehicle.plate || explicitPlate }
    }
  }
  if (explicitPrefix && !explicitPlate) return { prefix: explicitPrefix, plate: '' }
  return { prefix: explicitPrefix, plate: explicitPlate }
}

async function resolveVehicle(db: Db, doc: Record<string, unknown>): Promise<VehicleRef> {
  const maps = await loadVehicleMaps(db)
  return resolveFromMaps(doc, maps)
}

async function resolveVehicles(
  db: Db,
  docs: Record<string, unknown>[]
): Promise<Map<string, VehicleRef>> {
  const result = new Map<string, VehicleRef>()
  if (docs.length === 0) return result
  const maps = await loadVehicleMaps(db)
  for (const d of docs) {
    result.set(d._id?.toString() || '', resolveFromMaps(d, maps))
  }
  return result
}

const CHECKLIST_KEYS = [
  'oleo_motor',
  'arrefecimento',
  'pneus',
  'partida_motor',
  'freios',
  'identificacao_visual',
  'limpeza',
  'iluminacao',
  'retrovisores',
  'giroflex_sirene',
  'opcao_abastecimento',
  'combustivel',
  'ad_blue',
] as const

const VALID_CHECKLIST_VALUES = ['ok', 'alteracao', 'vazio', '1/4', '2/4', '3/4', 'cheio', 'cartao', 'talao', 'nao_encontrado'] as const

export async function createDepartureAction(formData: FormData) {
  try {
    const session = await getSession()
    if (!session) return { error: 'Não autenticado' }

    const user = await findUserByMatricula(session.matricula)
    if (!user) return { error: 'Usuário não encontrado' }

    const { db } = await connectToDatabase()

    const plate = (formData.get('plate') as string) || ''
    const prefix = (formData.get('prefix') as string) || ''

    const vehicleOr: Record<string, unknown>[] = []
    if (prefix) vehicleOr.push({ prefix }, { plate: prefix }, { plate: normalizePlate(prefix) })
    if (plate) vehicleOr.push({ plate }, { plate: normalizePlate(plate) })
    const existingOpen = await db.collection('handovers').findOne({
      status: 'aberto',
      $or: [
        { 'departureOfficer.matricula': session.matricula },
        ...vehicleOr,
      ],
    })
    if (existingOpen) {
      if (existingOpen.departureOfficer?.matricula === session.matricula) {
        return { error: 'Você já possui uma viatura em aberto. Finalize a devolução antes de registrar outra carga.' }
      }
      const label = existingOpen.prefix || normalizePlate(existingOpen.plate) || existingOpen.plate
      return { error: `A viatura ${label} já possui um registro em aberto.` }
    }

    const raw = {
      plate,
      prefix,
      departureOfficer: {
        patente: user.patente,
        nome: user.nome,
        matricula: user.matricula,
      },
      deliveringOfficer: {
        patente: (formData.get('delivered_patente') as string) || '',
        nome: (formData.get('delivered_nome') as string) || '',
      },
      garrisonCommander: {
        patente: (formData.get('garrison_patente') as string) || '',
        nome: (formData.get('garrison_nome') as string) || '',
      },
      serviceType: (formData.get('service_type') as string) || 'ordinario',
      serviceTypeOther: (formData.get('service_type_other') as string) || '',
      km_initial: formData.get('km_initial'),
      departureChecklist: {} as Record<string, 'ok' | 'alteracao' | 'vazio' | '1/4' | '2/4' | '3/4' | 'cheio' | 'cartao' | 'talao' | 'nao_encontrado'>,
      departureChecklistObs: {} as Record<string, string>,
      departureObservations: formData.get('observations'),
    }

    for (const item of CHECKLIST_KEYS) {
      const status = formData.get(`check_${item}`)
      if (!VALID_CHECKLIST_VALUES.includes(status as typeof VALID_CHECKLIST_VALUES[number])) {
        return { error: `Status inválido para o item ${item}` }
      }
      raw.departureChecklist[item] = status as 'ok' | 'alteracao' | 'vazio' | '1/4' | '2/4' | '3/4' | 'cheio' | 'cartao' | 'talao' | 'nao_encontrado'
      if (status === 'alteracao') {
        raw.departureChecklistObs[item] = (formData.get(`obs_${item}`) as string || '').trim()
      }
    }

    const parsed = departureSchema.safeParse(raw)
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message || 'Dados inválidos' }
    }

    const photoLabel = prefix || plate
    const photoIds: Record<string, string> = {}
    let departurePhotoBytes = 0
    for (const { key } of PHOTO_KEYS) {
      const file = formData.get(`photo_${key}`) as File | null
      if (!file || !file.size) {
        await deletePhotos(Object.values(photoIds))
        return { error: `Foto "${key}" é obrigatória` }
      }

      if (file.size > MAX_PHOTO_SIZE) {
        await deletePhotos(Object.values(photoIds))
        return { error: `Foto "${key}" excede o tamanho máximo de ${MAX_PHOTO_SIZE / 1024 / 1024}MB` }
      }

      try {
        checkBufferAvailable()
        const buffer = Buffer.from(await file.arrayBuffer())
        const id = await uploadPhoto(buffer, `${photoLabel}_${key}_departure.jpg`, file.type || 'image/jpeg')
        photoIds[key] = id
        departurePhotoBytes += buffer.length
      } catch (uploadError) {
        await deletePhotos(Object.values(photoIds))
        console.error(`Erro no upload da foto "${key}":`, uploadError)
        return { error: `Falha no upload da foto "${key}": ${(uploadError as Error).message}` }
      }
    }

    const now = new Date()
    let result
    try {
      result = await db.collection('handovers').insertOne({
        status: 'aberto',
        plate: parsed.data.plate || '',
        prefix: parsed.data.prefix || '',
        departureOfficer: parsed.data.departureOfficer,
        deliveringOfficer: parsed.data.deliveringOfficer,
        garrisonCommander: parsed.data.garrisonCommander,
        serviceType: parsed.data.serviceType,
        serviceTypeOther: parsed.data.serviceTypeOther || '',
        returnOfficer: null,
        kilometers: { initial: parsed.data.km_initial, final: null },
        departureChecklist: parsed.data.departureChecklist,
        departureChecklistObs: parsed.data.departureChecklistObs || {},
        departureObservations: parsed.data.departureObservations || '',
        departurePhotos: photoIds,
        photoStats: {
          departure: { count: Object.keys(photoIds).length, bytes: departurePhotoBytes },
        },
        returnPhotos: null,
        returnObservations: null,
        returnedAt: null,
        createdAt: now,
        updatedAt: now,
      })
    } catch (insertError) {
      await deletePhotos(Object.values(photoIds))
      throw insertError
    }

    if (Object.values(parsed.data.departureChecklist).includes('alteracao')) {
      try {
        await notifyHandoverAlteration(db, {
          handoverId: result.insertedId,
          prefix: parsed.data.prefix,
          plate: parsed.data.plate,
          officer: parsed.data.departureOfficer,
          checklist: parsed.data.departureChecklist,
          createdAt: now,
        })
      } catch (notifyError) {
        console.error('Erro ao gerar notificação de alteração:', notifyError)
      }
    }

    revalidatePath('/')
    revalidatePath('/admin')
    return { success: true, id: result.insertedId.toString() }
  } catch (error) {
    console.error('Erro ao criar carga:', error)
    return { error: 'Erro ao salvar. Tente novamente.' }
  }
}

export async function completeReturnAction(id: string, formData: FormData) {
  try {
    const session = await getSession()
    if (!session) return { error: 'Não autenticado' }

    if (!ObjectId.isValid(id)) return { error: 'ID inválido' }
    const { db } = await connectToDatabase()
    const doc = await db.collection('handovers').findOne({ _id: new ObjectId(id) })
    if (!doc) return { error: 'Registro não encontrado' }
    if (doc.status !== 'aberto') return { error: 'Este registro já foi finalizado' }
    if (doc.departureOfficer?.matricula !== session.matricula) {
      return { error: 'Apenas o policial que fez a carga pode registrar a devolução' }
    }

    const kmFinal = parseInt(formData.get('km_final') as string || '0', 10)
    if (isNaN(kmFinal) || kmFinal < 0) return { error: 'Kilometragem final inválida' }
    if (kmFinal < doc.kilometers.initial) {
      return { error: 'Kilometragem final não pode ser menor que a inicial' }
    }

    const rawReturn = {
      km_final: kmFinal,
      returnOfficer: {
        patente: (formData.get('return_patente') as string) || '',
        nome: (formData.get('return_nome') as string) || '',
      },
      returnObservations: formData.get('return_observations'),
    }

    const parsedReturn = returnSchema.safeParse(rawReturn)
    if (!parsedReturn.success) {
      return { error: parsedReturn.error.issues[0]?.message || 'Dados inválidos' }
    }

    const photoLabel = (doc.prefix as string) || (doc.plate as string)
    const photoIds: Record<string, string> = {}
    let returnPhotoBytes = 0
    for (const { key } of PHOTO_KEYS) {
      const file = formData.get(`return_photo_${key}`) as File | null
      if (!file || !file.size) {
        await deletePhotos(Object.values(photoIds))
        return { error: `Foto "${key}" é obrigatória na devolução` }
      }

      if (file.size > MAX_PHOTO_SIZE) {
        await deletePhotos(Object.values(photoIds))
        return { error: `Foto "${key}" excede o tamanho máximo de ${MAX_PHOTO_SIZE / 1024 / 1024}MB` }
      }

      try {
        checkBufferAvailable()
        const buffer = Buffer.from(await file.arrayBuffer())
        const id = await uploadPhoto(buffer, `${photoLabel}_${key}_return.jpg`, file.type || 'image/jpeg')
        photoIds[key] = id
        returnPhotoBytes += buffer.length
      } catch (uploadError) {
        await deletePhotos(Object.values(photoIds))
        console.error(`Erro no upload da foto "${key}":`, uploadError)
        return { error: `Falha no upload da foto "${key}": ${(uploadError as Error).message}` }
      }
    }

    const now = new Date()
    try {
      await db.collection('handovers').updateOne(
        { _id: new ObjectId(id) },
        {
          $set: {
            status: 'fechado',
            returnOfficer: parsedReturn.data.returnOfficer,
            kilometers: { initial: doc.kilometers.initial, final: parsedReturn.data.km_final },
            returnPhotos: photoIds,
            'photoStats.return': { count: Object.keys(photoIds).length, bytes: returnPhotoBytes },
            returnObservations: parsedReturn.data.returnObservations || '',
            returnedAt: now,
            updatedAt: now,
          },
        }
      )
    } catch (updateError) {
      await deletePhotos(Object.values(photoIds))
      throw updateError
    }

    revalidatePath('/')
    revalidatePath('/admin')
    return { success: true }
  } catch (error) {
    console.error('Erro ao finalizar devolução:', error)
    return { error: 'Erro ao salvar. Tente novamente.' }
  }
}

export async function adminCloseHandoverAction(id: string) {
  try {
    const session = await getSession()
    if (!session) return { error: 'Não autenticado' }

    const { db } = await connectToDatabase()
    const user = await db.collection('users').findOne({ matricula: session.matricula })
    if (!user || !isStaff(user.role)) return { error: 'Apenas administradores podem fechar registros' }

    if (!ObjectId.isValid(id)) return { error: 'ID inválido' }
    const doc = await db.collection('handovers').findOne({ _id: new ObjectId(id) })
    if (!doc) return { error: 'Registro não encontrado' }
    if (doc.status !== 'aberto') return { error: 'Este registro já foi finalizado' }

    const now = new Date()
    await db.collection('handovers').updateOne(
      { _id: new ObjectId(id) },
      {
        $set: {
          status: 'fechado',
          returnedAt: now,
          updatedAt: now,
        },
      }
    )

    revalidatePath('/')
    revalidatePath('/admin')
    return { success: true }
  } catch (error) {
    console.error('Erro ao fechar registro:', error)
    return { error: 'Erro ao fechar registro' }
  }
}

export async function getOpenHandoverByOfficer(matricula: string) {
  try {
    const session = await getSession()
    if (!session) return { error: 'Não autenticado' }
    if (!isStaff(session.role) && session.matricula !== matricula) {
      return { error: 'Acesso negado' }
    }

    const { db } = await connectToDatabase()
    const doc = await db.collection('handovers').findOne(
      { status: 'aberto', 'departureOfficer.matricula': matricula },
      { sort: { createdAt: -1 } }
    )
    if (!doc) return { success: true, record: null }
    const resolved = await resolveVehicle(db, doc)
    return {
      success: true,
      record: {
        ...doc,
        _id: doc._id.toString(),
        plate: resolved.plate ? normalizePlate(resolved.plate) : normalizePlate((doc.plate as string) || ''),
        prefix: resolved.prefix,
      },
    }
  } catch (error) {
    console.error('Erro ao buscar viatura em aberto:', error)
    return { error: 'Erro ao buscar viatura em aberto' }
  }
}

export async function getHandoversAction(query = '', status: 'abertos' | 'fechados' | 'todos' = 'todos') {
  try {
    const session = await getSession()
    if (!session) return { error: 'Não autenticado' }

    const { db } = await connectToDatabase()

    const filters: Record<string, unknown>[] = []

    if (!isStaff(session.role)) {
      filters.push({ 'departureOfficer.matricula': session.matricula })
    }

    if (query) {
      const term = escapeRegExp(query)
      filters.push({
        $or: [
          { prefix: { $regex: term, $options: 'i' } },
          { plate: { $regex: term, $options: 'i' } },
          { 'departureOfficer.nome': { $regex: term, $options: 'i' } },
          { 'departureOfficer.matricula': { $regex: term, $options: 'i' } },
        ],
      })
    }

    if (status === 'abertos') {
      filters.push({ status: 'aberto' })
    } else if (status === 'fechados') {
      filters.push({ status: 'fechado' })
    }

    const filter = filters.length > 0 ? { $and: filters } : {}

    const docs = await db
      .collection('handovers')
      .find(filter)
      .sort({ createdAt: -1 })
      .limit(200)
      .toArray()

    const resolvedMap = await resolveVehicles(db, docs)

    return {
      success: true,
      records: docs.map((d) => {
        const resolved = resolvedMap.get(d._id.toString())
        return {
        _id: d._id.toString(),
        plate: resolved?.plate ? normalizePlate(resolved.plate) : normalizePlate((d.plate as string) || ''),
        prefix: resolved?.prefix || '',
        status: d.status,
        departureOfficer: d.departureOfficer,
        kilometers: d.kilometers,
        createdAt: d.createdAt,
        returnedAt: d.returnedAt,
        photosPurged: d.photosPurged,
        hasDepartureAlteration: Object.values(d.departureChecklist || {}).includes('alteracao'),
        }
      }),
    }
  } catch (error) {
    console.error('Erro ao buscar registros:', error)
    return { error: 'Erro ao buscar registros' }
  }
}

export async function getHandoverByIdAction(id: string) {
  try {
    const session = await getSession()
    if (!session) return { error: 'Não autenticado' }

    if (!ObjectId.isValid(id)) return { error: 'ID inválido' }
    const { db } = await connectToDatabase()
    const doc = await db.collection('handovers').findOne({ _id: new ObjectId(id) })
    if (!doc) return { error: 'Registro não encontrado' }
    if (!isStaff(session.role) && doc.departureOfficer?.matricula !== session.matricula) {
      return { error: 'Acesso negado' }
    }
    const resolved = await resolveVehicle(db, doc)
    return {
      success: true,
      record: {
        ...doc,
        _id: doc._id.toString(),
        plate: resolved.plate ? normalizePlate(resolved.plate) : normalizePlate((doc.plate as string) || ''),
        prefix: resolved.prefix,
      },
    }
  } catch (error) {
    console.error('Erro ao buscar registro:', error)
    return { error: 'Erro ao buscar registro' }
  }
}

export async function deleteHandoverAction(id: string) {
  try {
    const session = await getSession()
    if (!session) return { error: 'Não autenticado' }
    if (!isStaff(session.role)) return { error: 'Apenas administradores podem excluir registros' }

    if (!ObjectId.isValid(id)) return { error: 'ID inválido' }
    const { db } = await connectToDatabase()
    const doc = await db.collection('handovers').findOne({ _id: new ObjectId(id) })
    if (!doc) return { error: 'Registro não encontrado' }

    const photoIds = [
      ...Object.values(doc.departurePhotos || {}),
      ...Object.values(doc.returnPhotos || {}),
    ].filter((pid): pid is string => typeof pid === 'string')
    await deletePhotos(photoIds)

    await db.collection('handovers').deleteOne({ _id: new ObjectId(id) })
    await db.collection('notifications').deleteMany({ handoverId: new ObjectId(id) })
    revalidatePath('/')
    revalidatePath('/admin')
    return { success: true }
  } catch (error) {
    console.error('Erro ao excluir registro:', error)
    return { error: 'Erro ao excluir registro' }
  }
}

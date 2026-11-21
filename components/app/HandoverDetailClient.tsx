'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getHandoverByIdAction } from '@/actions/handover-actions'
import { CHECKLIST_ITEMS, PHOTO_KEYS } from '@/lib/validation'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Loader2 } from 'lucide-react'
import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { ArrowRight, Lock, CheckCircle2, ArrowLeft, ImageOff, ZoomIn } from 'lucide-react'
import { PhotoLightbox, type PhotoSlide } from './PhotoLightbox'

const STATUS_LABELS: Record<string, string> = {
  vazio: 'Vazio',
  cheio: 'Cheio',
  cartao: 'Cartão',
  talao: 'Talão',
  nao_encontrado: 'Não Encontrado',
}

type PurgedPhase = {
  at: string | Date
  by: string
  count: number
  bytes: number
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)))
  return `${(bytes / Math.pow(1024, index)).toFixed(index === 0 ? 0 : 1)} ${units[index]}`
}

function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (isNaN(date.getTime())) return '—'
  return format(date, 'dd/MM/yyyy', { locale: ptBR })
}

type RecordData = {
  _id: string
  plate: string
  prefix?: string
  status: string
  departureOfficer: { patente: string; nome: string; matricula: string }
  deliveringOfficer?: { patente: string; nome: string }
  garrisonCommander?: { patente: string; nome: string }
  serviceType?: string
  serviceTypeOther?: string
  returnOfficer?: { patente: string; nome: string }
  kilometers: { initial: number; final: number | null }
  departureChecklist: Record<string, string>
  departureChecklistObs?: Record<string, string>
  departureObservations?: string
  departurePhotos?: Record<string, string>
  returnPhotos?: Record<string, string>
  photosPurged?: { departure?: PurgedPhase; return?: PurgedPhase }
  photosBackup?: { at: string | Date; by: string }
  photoStats?: {
    departure?: { count: number; bytes: number }
    return?: { count: number; bytes: number }
  }
  returnObservations?: string
  createdAt: Date
  returnedAt?: Date
}

export function HandoverDetailClient({ id }: { id: string }) {
  const [record, setRecord] = useState<RecordData | null>(null)
  const [loading, setLoading] = useState(true)
  const [viewer, setViewer] = useState<{ phase: 'departure' | 'return'; index: number } | null>(null)
  const router = useRouter()

  useEffect(() => {
    getHandoverByIdAction(id).then((res) => {
      if (res.error) router.push('/admin')
      else setRecord(res.record as unknown as RecordData)
      setLoading(false)
    })
  }, [id, router])

  if (loading) return <div className="flex justify-center py-10"><Loader2 className="h-8 w-8 animate-spin" /></div>
  if (!record) return null

  const isOpen = record.status === 'aberto'
  const departureSlides = buildSlides(record.departurePhotos)
  const returnSlides = buildSlides(record.returnPhotos)
  const viewerSlides = viewer?.phase === 'return' ? returnSlides : departureSlides

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4">
      <Button variant="outline" onClick={() => router.push('/admin')}>
        <ArrowLeft className="mr-2 h-4 w-4" />
        Voltar
      </Button>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="prefixo text-[2.5rem] leading-none">{record.prefix || record.plate}</CardTitle>
              {record.prefix && record.plate && record.plate !== record.prefix && (
                <p className="text-xs text-muted-foreground">{record.plate}</p>
              )}
            </div>
            {isOpen ? (
              <Badge variant="default"><Lock className="mr-1 h-3 w-3" /> Em Aberto</Badge>
            ) : (
              <Badge variant="secondary"><CheckCircle2 className="mr-1 h-3 w-3" /> Fechado</Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Info label="Kilometragem" value={`${record.kilometers.initial}${record.kilometers.final != null ? ` → ${record.kilometers.final}` : ''}`} />
            <Info label="Carga registrada em" value={format(new Date(record.createdAt), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })} />
            {record.returnedAt && (
              <Info label="Devolvido em" value={format(new Date(record.returnedAt), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })} />
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ArrowRight className="h-5 w-5" />
            Carga (Saída)
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Info label="Policial (carga)" value={`${record.departureOfficer.patente} ${record.departureOfficer.nome} · ${record.departureOfficer.matricula}`} />
            <Info label="Entregou a viatura" value={officerLabelMinimal(record.deliveringOfficer)} />
            <Info label="Comandante" value={officerLabelMinimal(record.garrisonCommander)} />
            <Info label="Tipo de serviço" value={serviceLabel(record)} />
          </div>
          <Info label="Observações" value={record.departureObservations} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Checklist (Carga)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {CHECKLIST_ITEMS.map((item) => {
            const status = record.departureChecklist?.[item.key]
            const isBoolean = item.type === 'boolean'
            return (
              <div key={item.key} className="flex items-center justify-between rounded-lg border p-3">
                <div>
                  <p className="font-medium">{item.label}</p>
                  {isBoolean && status === 'alteracao' && record.departureChecklistObs?.[item.key] && (
                    <p className="text-sm text-warning">{record.departureChecklistObs[item.key]}</p>
                  )}
                </div>
                {!status ? (
                  <Badge variant="outline">Não informado</Badge>
                ) : isBoolean ? (
                  <Badge
                    variant={status === 'ok' ? 'default' : 'destructive'}
                    className="data-[variant=destructive]:bg-warning/12 data-[variant=destructive]:text-warning"
                  >
                    {status === 'ok' ? 'OK' : 'Com Alteração'}
                  </Badge>
                ) : (
                  <Badge variant="outline">{STATUS_LABELS[status] ?? status}</Badge>
                )}
              </div>
            )
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Fotos (Carga)</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {record.photosPurged?.departure ? (
            <div className="flex items-start gap-2 rounded-lg border p-3 text-sm sm:col-span-2">
              <ImageOff className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              <div>
                <p>
                  Fotos removidas do armazenamento em{' '}
                  {formatDate(record.photosPurged.departure.at)}.
                </p>
                <p className="text-xs text-muted-foreground">
                  {record.photosPurged.departure.count} foto(s) ·{' '}
                  {formatBytes(record.photosPurged.departure.bytes)}
                  {record.photosBackup?.at
                    ? ` · backup em ${formatDate(record.photosBackup.at)}`
                    : ''}
                </p>
              </div>
            </div>
          ) : (
            <PhotoGrid
              slides={departureSlides}
              onOpen={(index) => setViewer({ phase: 'departure', index })}
            />
          )}
        </CardContent>
      </Card>

      {record.returnOfficer && (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ArrowRight className="h-5 w-5 rotate-180" />
                Devolução (Entrada)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Info label="Policial (devolução)" value={`${record.returnOfficer.patente} ${record.returnOfficer.nome}`} />
                <Info label="Kilometragem final" value={record.kilometers.final?.toString()} />
              </div>
              <Info label="Observações" value={record.returnObservations} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Fotos (Devolução)</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {record.photosPurged?.return ? (
                <div className="flex items-start gap-2 rounded-lg border p-3 text-sm sm:col-span-2">
                  <ImageOff className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  <div>
                    <p>
                      Fotos removidas do armazenamento em{' '}
                      {formatDate(record.photosPurged.return.at)}.
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {record.photosPurged.return.count} foto(s) ·{' '}
                      {formatBytes(record.photosPurged.return.bytes)}
                      {record.photosBackup?.at
                        ? ` · backup em ${formatDate(record.photosBackup.at)}`
                        : ''}
                    </p>
                  </div>
                </div>
              ) : (
                <PhotoGrid
                  slides={returnSlides}
                  onOpen={(index) => setViewer({ phase: 'return', index })}
                />
              )}
            </CardContent>
          </Card>
        </>
      )}

      <PhotoLightbox
        slides={viewerSlides}
        index={viewer ? viewer.index : -1}
        onClose={() => setViewer(null)}
      />
    </div>
  )
}

function buildSlides(photos?: Record<string, string>): PhotoSlide[] {
  if (!photos) return []
  return PHOTO_KEYS.flatMap((p) => {
    const pid = photos[p.key]
    return pid ? [{ src: `/api/photos/${pid}`, title: p.label }] : []
  })
}

function PhotoGrid({ slides, onOpen }: { slides: PhotoSlide[]; onOpen: (index: number) => void }) {
  return (
    <>
      {slides.map((slide, index) => (
        <div key={slide.src} className="space-y-1">
          <p className="text-sm font-medium">{slide.title}</p>
          <button
            type="button"
            onClick={() => onOpen(index)}
            aria-label={`Ampliar foto: ${slide.title}`}
            className="group relative block w-full cursor-zoom-in overflow-hidden rounded-lg border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={slide.src} alt={slide.title} className="w-full object-contain" loading="lazy" />
            <span className="pointer-events-none absolute bottom-2 right-2 flex items-center gap-1 rounded-full bg-black/60 px-2 py-1 text-xs text-white transition-opacity group-hover:bg-black/75">
              <ZoomIn className="h-3.5 w-3.5" />
              Ampliar
            </span>
          </button>
        </div>
      ))}
    </>
  )
}

function officerLabelMinimal(o?: { patente?: string; nome?: string }) {
  if (!o) return undefined
  return [o.patente, o.nome].filter(Boolean).join(' ') || undefined
}

function serviceLabel(r: RecordData) {
  const map: Record<string, string> = {
    ordinario: 'Ordinário',
    intensificacao_tatica: 'Intensificação Tática',
    adm: 'ADM',
    outros: r.serviceTypeOther || 'Outros',
  }
  return map[r.serviceType || ''] || r.serviceType
}

function Info({ label, value }: { label: string; value?: string }) {
  if (!value) return null
  return (
    <div>
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="text-sm">{value}</p>
    </div>
  )
}

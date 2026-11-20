'use client'

import Lightbox from 'yet-another-react-lightbox'
import Zoom from 'yet-another-react-lightbox/plugins/zoom'
import Captions from 'yet-another-react-lightbox/plugins/captions'
import 'yet-another-react-lightbox/styles.css'
import 'yet-another-react-lightbox/plugins/captions.css'

export type PhotoSlide = {
  src: string
  title: string
}

interface PhotoLightboxProps {
  slides: PhotoSlide[]
  index: number
  onClose: () => void
}

export function PhotoLightbox({ slides, index, onClose }: PhotoLightboxProps) {
  return (
    <Lightbox
      open={index >= 0}
      index={Math.max(0, index)}
      close={onClose}
      slides={slides.map((slide) => ({ src: slide.src, alt: slide.title, title: slide.title }))}
      plugins={[Zoom, Captions]}
      zoom={{ maxZoomPixelRatio: 4, doubleTapDelay: 300, scrollToZoom: true }}
      carousel={{ finite: true }}
      controller={{ closeOnPullDown: true, closeOnBackdropClick: true }}
      captions={{ showToggle: false }}
      render={{
        buttonPrev: slides.length <= 1 ? () => null : undefined,
        buttonNext: slides.length <= 1 ? () => null : undefined,
      }}
      labels={{
        Close: 'Fechar',
        Previous: 'Anterior',
        Next: 'Próxima',
        'Zoom in': 'Aumentar zoom',
        'Zoom out': 'Diminuir zoom',
      }}
      styles={{ container: { backgroundColor: 'rgba(0, 0, 0, 0.92)' } }}
    />
  )
}

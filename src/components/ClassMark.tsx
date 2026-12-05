import { BookOpen, Check, ThumbsUp } from 'lucide-react'
import { CLASS_INFO, type Classification } from '../lib/review'

const ICONS = { thumbs: ThumbsUp, check: Check, book: BookOpen }

/** A move class's mark: a text symbol (!!, ?, ★ …) or a thin line icon, sized to the text. */
export function ClassMark({ cls, size = '1em' }: { cls: Classification; size?: string | number }) {
  const info = CLASS_INFO[cls]
  if (info.icon) {
    const Icon = ICONS[info.icon]
    return <Icon size={size} strokeWidth={2.25} aria-label={info.label} style={{ verticalAlign: '-0.12em' }} />
  }
  return <>{info.symbol}</>
}

import { IconChartBar, IconCompass, IconFileAnalytics, IconShieldCheck, IconStack2 } from '@tabler/icons-react'
import type { Stage } from './projects'

export const stages = [
  { id: 0, label: 'Explorar', heading: 'Parede do poço', icon: IconCompass },
  { id: 1, label: 'Reconstruir', heading: 'Comparação', icon: IconStack2 },
  { id: 2, label: 'Validar', heading: 'Validação da reconstrução', icon: IconChartBar },
  { id: 3, label: 'Revisar', heading: 'Revisão de regiões', icon: IconShieldCheck },
  { id: 4, label: 'Relatório', heading: 'Relatório de inspeção', icon: IconFileAnalytics },
] as const satisfies readonly { id: Stage; label: string; heading: string; icon: typeof IconCompass }[]

import gsap from 'gsap'
import { useLayoutEffect, useRef, type RefObject } from 'react'
import type { Stage } from './projects'

type EntranceCue = { opacity: number; x?: number; y?: number; duration?: number; stagger?: number }

export function useScreenEntrance(root: RefObject<HTMLDivElement | null>, projectId: string | null, step: Stage) {
  const previous = useRef<{ projectId: string | null; step: Stage } | null>(null)

  useLayoutEffect(() => {
    const scope = root.current
    if (!scope) return
    const openingProject = previous.current?.projectId !== projectId
    const direction = step < (previous.current?.step ?? step) ? -1 : 1
    previous.current = { projectId, step }

    const media = gsap.matchMedia()
    media.add('(prefers-reduced-motion: no-preference)', () => {
      const timeline = gsap.timeline({
        defaults: { ease: 'power3.out', clearProps: 'opacity,transform' },
      })

      const reveal = (selector: string, { duration = 0.32, stagger, ...start }: EntranceCue, at: number) => {
        const items = Array.from(scope.querySelectorAll<HTMLElement>(selector)).filter((item) => item.getClientRects().length > 0)
        if (!items.length) return
        const opacity = Number(getComputedStyle(items[0]).opacity)
        gsap.set(items, start)
        timeline.to(items, {
          opacity, duration, stagger,
          ...(start.x !== undefined ? { x: 0 } : {}),
          ...(start.y !== undefined ? { y: 0 } : {}),
        }, at)
      }

      if (projectId === null) {
        reveal('.home-background', { opacity: 0.3, duration: 0.48 }, 0)
        reveal('[data-entrance="intro"]', { opacity: 0.15, y: 16 }, 0)
        reveal('.home-action', { opacity: 0.15, y: 21, stagger: 0.06, duration: 0.36 }, 0.065)
        reveal('.home-recents', { opacity: 0.25, y: 13 }, 0.14)
        reveal('.home-explainer > h2, .home-flow > li', { opacity: 0.2, y: 17, stagger: 0.043 }, 0.18)
      } else {
        reveal('.workspace-heading h1', { opacity: 0.15, y: 10, duration: 0.26 }, 0)
        reveal('.viewer-column', { opacity: openingProject ? 0.3 : 0.64, y: openingProject ? 13 : 0 }, 0.036)
        const offset = matchMedia('(max-width: 850px)').matches ? { y: 12 } : { x: 13 * direction }
        reveal('.inspector-column, .report-layout [data-entrance="report"]', { opacity: 0.18, ...offset }, 0.07)
        if (openingProject) reveal('.provenance', { opacity: 0.25, y: 7 }, 0.13)
      }
    }, scope)
    return () => media.revert()
  }, [root, projectId, step])
}

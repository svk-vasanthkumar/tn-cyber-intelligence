import { useEffect, useState } from 'react'
import { sections, type SectionId } from '../config/sections'
export function useSection() {
  const [current, setCurrent] = useState<SectionId>('palette')
  useEffect(() => {
    function sync() {
      const visible = sections.filter(
        ([id]) =>
          (document.getElementById(id)?.getBoundingClientRect().top ??
            Infinity) <= 100,
      )
      setCurrent(
        window.scrollY + window.innerHeight >=
          document.documentElement.scrollHeight - 2
          ? 'files'
          : (visible.at(-1)?.[0] ?? 'palette'),
      )
    }
    sync()
    window.addEventListener('scroll', sync, { passive: true })
    window.addEventListener('resize', sync)
    return () => {
      window.removeEventListener('scroll', sync)
      window.removeEventListener('resize', sync)
    }
  }, [])
  return current
}

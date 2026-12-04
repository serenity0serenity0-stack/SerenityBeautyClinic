import { useEffect } from 'react'
import { useAuth } from '@/hooks/useAuth'

// Buttons/links a view-only account should not see: change, add, delete,
// export and print actions. Matches lucide icon classes and visible text/title.
const ICON_RE = /lucide-(trash|pencil|edit|square-pen|plus|save|printer|download|upload|file-down|file-spreadsheet|file-plus|user-plus|circle-plus|check-check|rotate-ccw|ban)/
const TEXT_RE = new RegExp(
  [
    'حذف|مسح|تعديل|إضافة|اضافة|حفظ|جديد|تأكيد|تاكيد|تصدير|طباعة|تحميل|إتمام|اتمام|إنهاء|دفع|إلغاء|الغاء|استبدال|تسجيل دخول العميل',
    '\\b(add|new|edit|delete|remove|save|export|print|download|confirm|complete|cancel|checkout|pay|update|create)\\b',
  ].join('|'),
  'i',
)

const NAV_SELECTOR = 'header, nav, aside, [data-keep-for-viewer]'

function sweep(root: ParentNode) {
  root.querySelectorAll<HTMLElement>('button, a[role="button"]').forEach(el => {
    if (el.dataset.viewerHidden === '1') return
    if (el.closest(NAV_SELECTOR)) return
    if (el.getAttribute('type') === 'submit' && el.closest('form[role="search"]')) return
    const label = `${el.textContent || ''} ${el.getAttribute('title') || ''} ${el.getAttribute('aria-label') || ''}`
    const hasIcon = Array.from(el.querySelectorAll('svg')).some(svg => ICON_RE.test(svg.getAttribute('class') || ''))
    if (hasIcon || TEXT_RE.test(label)) {
      el.dataset.viewerHidden = '1'
      el.style.display = 'none'
    }
  })
}

/**
 * Only active for the 'viewer' role: hides write/export/print controls and
 * disables window.print. Admins and cashiers are never affected.
 * The real write block is in lib/readOnly.ts (blocks the requests themselves).
 */
export function ReadOnlyGuard() {
  const { role } = useAuth()

  useEffect(() => {
    if (role !== 'viewer') return
    const originalPrint = window.print
    window.print = () => {}
    document.documentElement.classList.add('viewer-mode')

    sweep(document.body)
    const observer = new MutationObserver(() => sweep(document.body))
    observer.observe(document.body, { childList: true, subtree: true })

    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') e.preventDefault()
    }
    window.addEventListener('keydown', onKey)

    return () => {
      observer.disconnect()
      window.removeEventListener('keydown', onKey)
      window.print = originalPrint
      document.documentElement.classList.remove('viewer-mode')
    }
  }, [role])

  return null
}

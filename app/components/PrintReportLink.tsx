import Link from 'next/link'

/** Opens a full print report (all matching rows, not just the current page) in a new tab. */
export default function PrintReportLink({
  href,
  label = 'Print report',
  className = 'btn-secondary',
}: {
  href: string
  label?: string
  className?: string
}) {
  return (
    <Link href={href} target="_blank" prefetch={false} className={`no-print ${className}`}>
      {label}
    </Link>
  )
}

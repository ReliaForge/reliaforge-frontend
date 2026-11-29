import type { SVGProps } from "react"
import { cn } from "@/lib/utils"

export interface BrandMarkProps extends Omit<SVGProps<SVGSVGElement>, "children" | "viewBox" | "fill"> {
  className?: string
}

/**
 * Canonical Concept A1 ("The Signal Anvil") ReliaForge brand mark.
 * Uses `currentColor` for the steel horn/body and fixed `#10b981` for the emerald Hardy block.
 */
export function BrandMark({ className, ...props }: BrandMarkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn("brand-mark", className)}
      {...props}
    >
      <path
        d="M2.8 10.1 L10.4 7 H19.8 C20.46 7 21 7.54 21 8.2 V12.3 C21 12.96 20.46 13.5 19.8 13.5 H11.0 L2.8 10.9 C2.2 10.7 2.2 10.3 2.8 10.1 Z"
        fill="currentColor"
      />
      <rect x="23.2" y="7" width="6.2" height="6.5" rx="1.5" fill="#10b981" />
      <path
        d="M12.2 16 H22.8 L24.2 20.2 L27.2 23.4 C27.75 24 27.32 25 26.5 25 H8.5 C7.68 25 7.25 24 7.8 23.4 L10.8 20.2 L12.2 16 Z"
        fill="currentColor"
      />
    </svg>
  )
}

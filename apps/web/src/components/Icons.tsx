import type { SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement> & {
  size?: number
}

function createIconProps(size = 14, props?: IconProps): SVGProps<SVGSVGElement> {
  return {
    width: size,
    height: size,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'square',
    strokeLinejoin: 'miter',
    'aria-hidden': true,
    ...props,
  }
}

export function SilverFixMark({ size = 18, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)} viewBox="0 0 20 20">
      <rect x="2" y="2.5" width="16" height="15" rx="1.5" />
      <rect x="4.75" y="5" width="10.5" height="7" rx="0.5" />
      <line x1="6.5" y1="14.75" x2="13.5" y2="14.75" />
    </svg>
  )
}

export function UndoIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <path d="M5.5 4.5L2.5 7.5L5.5 10.5" />
      <path d="M3 7.5H10C12.2 7.5 13.5 8.8 13.5 10.8C13.5 12.2 12.6 13 11 13H8" />
    </svg>
  )
}

export function RedoIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <path d="M10.5 4.5L13.5 7.5L10.5 10.5" />
      <path d="M13 7.5H6C3.8 7.5 2.5 8.8 2.5 10.8C2.5 12.2 3.4 13 5 13H8" />
    </svg>
  )
}

export function ZoomOutIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <line x1="3.5" y1="8" x2="12.5" y2="8" />
    </svg>
  )
}

export function ZoomInIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <line x1="8" y1="3.5" x2="8" y2="12.5" />
      <line x1="3.5" y1="8" x2="12.5" y2="8" />
    </svg>
  )
}

export function CompareIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <rect x="2" y="3" width="12" height="10" rx="1" />
      <line x1="8" y1="1.5" x2="8" y2="14.5" />
      <path d="M5 8H6.5M9.5 8H11" />
    </svg>
  )
}

export function SunIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <circle cx="8" cy="8" r="3" />
      <line x1="8" y1="1.5" x2="8" y2="3" />
      <line x1="8" y1="13" x2="8" y2="14.5" />
      <line x1="1.5" y1="8" x2="3" y2="8" />
      <line x1="13" y1="8" x2="14.5" y2="8" />
      <line x1="3.4" y1="3.4" x2="4.5" y2="4.5" />
      <line x1="11.5" y1="11.5" x2="12.6" y2="12.6" />
      <line x1="12.6" y1="3.4" x2="11.5" y2="4.5" />
      <line x1="4.5" y1="11.5" x2="3.4" y2="12.6" />
    </svg>
  )
}

export function MoonIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <path d="M12.8 9.8A5.2 5.2 0 0 1 6.2 3.2A5.5 5.5 0 1 0 12.8 9.8Z" />
    </svg>
  )
}

export function ResetIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <path d="M3.5 4.5V7.5H6.5" />
      <path d="M4.2 7.2A4.8 4.8 0 1 1 4.5 11.2" />
    </svg>
  )
}

export function GitHubIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)} fill="currentColor" stroke="none">
      <path d="M8 1.5C4.41 1.5 1.5 4.41 1.5 8C1.5 10.87 3.36 13.3 5.94 14.16C6.26 14.22 6.38 14.02 6.38 13.85C6.38 13.7 6.37 13.19 6.37 12.64C4.74 12.94 4.32 12.24 4.19 11.88C4.12 11.7 3.8 11.14 3.53 10.99C3.3 10.87 2.98 10.57 3.52 10.56C4.03 10.55 4.39 11.03 4.51 11.22C5.09 12.2 6.02 11.92 6.4 11.75C6.46 11.33 6.63 11.05 6.81 10.89C5.36 10.73 3.84 10.17 3.84 7.68C3.84 6.97 4.09 6.39 4.52 5.93C4.45 5.76 4.22 5.08 4.59 4.17C4.59 4.17 5.14 3.99 6.38 4.83C6.9 4.68 7.45 4.61 8 4.61C8.55 4.61 9.1 4.68 9.62 4.83C10.86 3.99 11.41 4.17 11.41 4.17C11.78 5.08 11.55 5.76 11.48 5.93C11.91 6.39 12.16 6.97 12.16 7.68C12.16 10.18 10.63 10.73 9.18 10.89C9.41 11.09 9.61 11.47 9.61 12.06C9.61 12.91 9.6 13.59 9.6 13.85C9.6 14.02 9.72 14.23 10.05 14.16C12.64 13.3 14.5 10.87 14.5 8C14.5 4.41 11.59 1.5 8 1.5Z" />
    </svg>
  )
}

export function PlusIcon({ size = 12, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <line x1="8" y1="3" x2="8" y2="13" />
      <line x1="3" y1="8" x2="13" y2="8" />
    </svg>
  )
}

export function CloseIcon({ size = 12, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <line x1="3.5" y1="3.5" x2="12.5" y2="12.5" />
      <line x1="12.5" y1="3.5" x2="3.5" y2="12.5" />
    </svg>
  )
}

export function TrashIcon({ size = 13, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <line x1="2.5" y1="4.5" x2="13.5" y2="4.5" />
      <path d="M6 4.5V2.5H10V4.5" />
      <path d="M4 4.5L4.7 13.5H11.3L12 4.5" />
    </svg>
  )
}

export function ChevronRightIcon({ size = 12, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <path d="M6 3.5L10.5 8L6 12.5" />
    </svg>
  )
}

export function ChevronUpIcon({ size = 12, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <path d="M3.5 10L8 5.5L12.5 10" />
    </svg>
  )
}

export function ChevronDownIcon({ size = 12, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <path d="M3.5 6L8 10.5L12.5 6" />
    </svg>
  )
}

export function UploadIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <path d="M8 10.5V3" />
      <path d="M4.5 6L8 2.5L11.5 6" />
      <path d="M2.5 11.5V13.5H13.5V11.5" />
    </svg>
  )
}

export function DownloadIcon({ size = 14, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <path d="M8 2.5V10" />
      <path d="M4.5 7L8 10.5L11.5 7" />
      <path d="M2.5 11.5V13.5H13.5V11.5" />
    </svg>
  )
}

export function CopyIcon({ size = 13, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <rect x="5.5" y="5.5" width="8" height="8" rx="1" />
      <path d="M10.5 5.5V2.5H2.5V10.5H5.5" />
    </svg>
  )
}

export function ImageIcon({ size = 16, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <rect x="2" y="3" width="12" height="10" rx="1" />
      <circle cx="5.5" cy="6.2" r="1" />
      <path d="M3 12L6.5 8.5L9.2 11L11.2 9.2L13.5 12" />
    </svg>
  )
}

export function SwapIcon({ size = 13, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <path d="M3 5.5H13L10.5 3" />
      <path d="M13 10.5H3L5.5 13" />
    </svg>
  )
}

export function CurtainGripIcon({ size = 12, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <path d="M5.5 4L2.5 8L5.5 12" />
      <path d="M10.5 4L13.5 8L10.5 12" />
    </svg>
  )
}

export function FontIcon({ size = 13, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <path d="M3 4V2.8H13V4" />
      <line x1="8" y1="2.8" x2="8" y2="13.2" />
      <line x1="5.5" y1="13.2" x2="10.5" y2="13.2" />
    </svg>
  )
}

export function ArchiveIcon({ size = 13, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <rect x="2.5" y="2.5" width="11" height="11" rx="1" />
      <line x1="2.5" y1="6" x2="13.5" y2="6" />
      <line x1="6.5" y1="9" x2="9.5" y2="9" />
    </svg>
  )
}

export function FolderIcon({ size = 13, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <path d="M2 4C2 3.4 2.4 3 3 3H6.5L8 4.8H13C13.6 4.8 14 5.2 14 5.8V12C14 12.6 13.6 13 13 13H3C2.4 13 2 12.6 2 12V4Z" />
    </svg>
  )
}

export function SaveIcon({ size = 13, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <path d="M3 2.5H11L13.5 5V13.5H3V2.5Z" />
      <rect x="5" y="2.5" width="5" height="3.5" />
      <rect x="5" y="9" width="6" height="4.5" />
    </svg>
  )
}

export function EditIcon({ size = 12, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <path d="M10.8 2.7L13.3 5.2L5.5 13H3V10.5L10.8 2.7Z" />
    </svg>
  )
}

export function GridSliceIcon({ size = 13, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <rect x="2.2" y="2.2" width="11.6" height="11.6" rx="1" />
      <line x1="6.1" y1="2.2" x2="6.1" y2="13.8" />
      <line x1="9.9" y1="2.2" x2="9.9" y2="13.8" />
      <line x1="2.2" y1="6.1" x2="13.8" y2="6.1" />
      <line x1="2.2" y1="9.9" x2="13.8" y2="9.9" />
    </svg>
  )
}

export function ShareIcon({ size = 13, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <circle cx="12" cy="3.5" r="1.7" />
      <circle cx="4" cy="8" r="1.7" />
      <circle cx="12" cy="12.5" r="1.7" />
      <line x1="5.5" y1="7.1" x2="10.4" y2="4.4" />
      <line x1="5.5" y1="8.9" x2="10.4" y2="11.6" />
    </svg>
  )
}

export function KeyboardIcon({ size = 13, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <rect x="1.8" y="3.5" width="12.4" height="9" rx="1" />
      <line x1="4.2" y1="6.3" x2="5.4" y2="6.3" />
      <line x1="7.4" y1="6.3" x2="8.6" y2="6.3" />
      <line x1="10.6" y1="6.3" x2="11.8" y2="6.3" />
      <line x1="4.8" y1="9.7" x2="11.2" y2="9.7" />
    </svg>
  )
}

export function CheckIcon({ size = 13, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <path d="M3 8.2L6.4 11.6L13 4.6" />
    </svg>
  )
}

export function StampIcon({ size = 13, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <rect x="2.5" y="2.5" width="11" height="11" rx="0.8" />
      <line x1="5.5" y1="5.5" x2="10.5" y2="5.5" />
      <line x1="8" y1="5.5" x2="8" y2="10.5" />
      <line x1="5.5" y1="10.5" x2="10.5" y2="10.5" />
    </svg>
  )
}

export function TypeIcon({ size = 13, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <path d="M3 4.2V3H13V4.2" />
      <line x1="8" y1="3" x2="8" y2="13" />
      <line x1="5.8" y1="13" x2="10.2" y2="13" />
    </svg>
  )
}

export function PaletteIcon({ size = 13, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <rect x="2" y="5" width="12" height="6" rx="0.6" />
      <line x1="5" y1="5" x2="5" y2="11" />
      <line x1="8" y1="5" x2="8" y2="11" />
      <line x1="11" y1="5" x2="11" y2="11" />
    </svg>
  )
}

export function DuplicateIcon({ size = 13, ...props }: IconProps) {
  return (
    <svg {...createIconProps(size, props)}>
      <rect x="5.5" y="5.5" width="8" height="8" rx="0.8" />
      <path d="M10.5 5.5V2.5H2.5V10.5H5.5" />
    </svg>
  )
}

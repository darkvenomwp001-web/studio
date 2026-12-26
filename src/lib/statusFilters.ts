export interface StatusMediaFilterOption {
  id: string;
  label: string;
  cssClass: string;
  swatchStyle: string;
}

export const STATUS_MEDIA_FILTERS: StatusMediaFilterOption[] = [
  {
    id: 'none',
    label: 'Original',
    cssClass: '',
    swatchStyle: 'linear-gradient(135deg, #f4f4f5 0%, #a1a1aa 100%)',
  },
  {
    id: 'warm',
    label: 'Cinema',
    cssClass: 'sepia-[0.22] saturate-[1.25] contrast-[1.06] brightness-[1.03]',
    swatchStyle: 'linear-gradient(135deg, #fed7aa 0%, #ea580c 100%)',
  },
  {
    id: 'cool',
    label: 'Frost',
    cssClass: 'hue-rotate-[-12deg] saturate-[0.92] contrast-[1.08] brightness-[1.04]',
    swatchStyle: 'linear-gradient(135deg, #bae6fd 0%, #0284c7 100%)',
  },
  {
    id: 'vivid',
    label: 'Vivid',
    cssClass: 'saturate-[1.48] contrast-[1.12] brightness-[1.02]',
    swatchStyle: 'linear-gradient(135deg, #fda4af 0%, #e11d48 50%, #f59e0b 100%)',
  },
  {
    id: 'fade',
    label: 'Fade',
    cssClass: 'contrast-[0.86] brightness-[1.08] saturate-[0.8]',
    swatchStyle: 'linear-gradient(135deg, #e4e4e7 0%, #71717a 100%)',
  },
  {
    id: 'noir',
    label: 'Noir',
    cssClass: 'grayscale contrast-[1.22] brightness-[0.96]',
    swatchStyle: 'linear-gradient(135deg, #52525b 0%, #09090b 100%)',
  },
];

export function getStatusMediaFilterClass(filterId?: string | null): string {
  if (!filterId || filterId === 'none') return '';
  return STATUS_MEDIA_FILTERS.find((f) => f.id === filterId)?.cssClass || '';
}

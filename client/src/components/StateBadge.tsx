import type { FillState } from '../api/client';

const META: Record<FillState, { label: string; pill: string; tile: string; text: string; bar: string }> = {
  open: {
    label: 'Open',
    pill: 'bg-[#FDEEEE] text-[#B91C1C]',
    tile: 'tile-open',
    text: 'text-[#B91C1C]',
    bar: '#D9534F',
  },
  partial: {
    label: 'Partially Filled',
    pill: 'bg-[#FDF6E9] text-[#A16207]',
    tile: 'tile-partial',
    text: 'text-[#A16207]',
    bar: '#D99B26',
  },
  filled: {
    label: 'Filled',
    pill: 'bg-[#EDF7F7] text-[#0E6B74]',
    tile: 'tile-filled',
    text: 'text-[#0E6B74]',
    bar: '#0E6B74',
  },
  closed: {
    label: 'Closed',
    pill: 'bg-[#EFEFFE] text-[#4338CA]',
    tile: 'tile-closed',
    text: 'text-[#4338CA]',
    bar: '#5B5CE6',
  },
};

export function getStateMeta(state: FillState) {
  return META[state];
}

export function StateBadge({ state }: { state: FillState }) {
  const m = META[state];
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${m.pill}`}>
      {m.label}
    </span>
  );
}

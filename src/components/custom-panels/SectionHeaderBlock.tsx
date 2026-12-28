import type { SectionHeaderBlock } from '@/types/custom-panel';

export function SectionHeaderBlockRenderer({ block }: { block: SectionHeaderBlock }) {
  return <h3 className='px-1 pt-2 text-[1.0625rem] font-bold'>{block.title}</h3>;
}

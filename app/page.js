import Studio from "@/components/Studio";
import { REELS } from "@/lib/library";
import { groupMedians, pool, fmt } from "@/lib/insights";

export default function Page() {
  const add = g => g.map(x => ({ ...x, label: fmt(x.median) }));
  const stats = {
    reels: REELS.length,
    counted: pool().length,
    byHook: add(groupMedians(2)),
    byInd: add(groupMedians(3)),
  };
  return <Studio stats={stats} />;
}

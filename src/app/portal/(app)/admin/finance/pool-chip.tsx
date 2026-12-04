import { Badge } from "@/components/ui/badge";
import type { Pool } from "@/lib/finance/types";

/** Which pool an entry touches, as a word. null is "Not sure": it needs someone to pick a pool. */
export function PoolChip({ pool }: { pool: Pool | null }) {
  if (pool === "unofficial") return <Badge variant="info">Unofficial</Badge>;
  if (pool === "official") return <Badge variant="ok">Official</Badge>;
  return <Badge variant="warn">Needs a pool</Badge>;
}

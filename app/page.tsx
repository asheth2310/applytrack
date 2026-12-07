import Board from "@/components/Board";
import { getRepo } from "@/lib/repo";

export const dynamic = "force-dynamic";

export default async function Home() {
  const repo = getRepo();
  const [items, counts] = await Promise.all([repo.list(), repo.counts()]);
  return (
    <>
      <h1>Job applications</h1>
      <Board initialItems={items} initialCounts={counts} />
    </>
  );
}

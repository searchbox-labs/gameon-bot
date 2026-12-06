import BotPicker from "./BotPicker";
import { readTokenLists } from "@/utility/read-token-lists";

export const dynamic = "force-dynamic";

export default async function Home() {
  const tokens = await readTokenLists();
  return <BotPicker tokens={tokens} />;
}

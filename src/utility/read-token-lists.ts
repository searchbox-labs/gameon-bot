import "server-only";

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

export type ListedToken = {
  chain: string;
  venue: string;
  name: string;
  id: string;
  icon: string;
};

type TokenListEntry = {
  name?: unknown;
  id?: unknown;
  icon?: unknown;
};

/** Reads every venues/<chain>/token-lists.json file and returns its token rows. */
export async function readTokenLists(): Promise<ListedToken[]> {
  const publicJsonRoot = path.join(process.cwd(), "public", "json");
  const venuesRoot = path.join(publicJsonRoot, "venues");
  const venueNamesByChain = new Map<string, string[]>();
  try {
    const venueDocument = JSON.parse(await readFile(path.join(publicJsonRoot, "trading-venues.json"), "utf8")) as {
      chain?: Record<string, Record<string, { name?: unknown; availability?: unknown }>>;
    };
    for (const [chain, entries] of Object.entries(venueDocument.chain ?? {})) {
      const names = Object.values(entries)
        .filter((entry) => entry.availability === true && typeof entry.name === "string")
        .map((entry) => (entry.name as string).trim());
      if (names.length) venueNamesByChain.set(chain, names);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      console.error("Unable to read trading venue names for token lists", error);
    }
  }
  let chainDirectories;

  try {
    chainDirectories = await readdir(venuesRoot, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }

  const tokenLists = await Promise.all(
    chainDirectories
      .filter((entry) => entry.isDirectory())
      .map(async (chainDirectory) => {
        const filePath = path.join(venuesRoot, chainDirectory.name, "token-lists.json");
        let contents: string;
        try {
          contents = await readFile(filePath, "utf8");
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
          throw error;
        }

        let document: unknown;
        try {
          document = JSON.parse(contents);
        } catch {
          console.error(`Skipping invalid token list: ${filePath}`);
          return [];
        }
        if (!document || typeof document !== "object" || Array.isArray(document)) return [];

        return Object.entries(document as Record<string, unknown>)
          .filter(([key, value]) => key !== "tokenCount" && value && typeof value === "object" && !Array.isArray(value))
          .map(([, value]) => {
            const token = value as TokenListEntry;
            if (typeof token.name !== "string" || typeof token.id !== "string") return null;
            return {
              chain: chainDirectory.name,
              venue: venueNamesByChain.get(chainDirectory.name)?.[0] ?? chainDirectory.name,
              name: token.name.trim(),
              id: token.id,
              icon: typeof token.icon === "string" ? token.icon : "",
            } satisfies ListedToken;
          })
          .filter((token): token is ListedToken => token !== null && token.name.length > 0);
      }),
  );

  return tokenLists.flat();
}

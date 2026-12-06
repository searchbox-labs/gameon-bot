import { mkdir, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export type TokenListItem = {
  name: string;
  id: string;
  icon: string;
};

export type TokenListDocument = {
  tokenCount: number;
  [index: string]: number | TokenListItem;
};

type ApiToken = Record<string, unknown>;

type UpdateVenueTokenListOptions = {
  /** Venue token-list endpoint returning an array, or an object containing `tokens`/`data`. */
  sourceUrl: string;
  /** Destination JSON file. */
  outputPath: string;
  /** Optional venue-specific field mapping for APIs with a different token shape. */
  mapToken?: (token: ApiToken) => TokenListItem;
  /** Optional maximum number of records to store. Omit to store all fetched tokens. */
  limit?: number;
  /** Optional request headers for APIs that require them. */
  headers?: HeadersInit;
};

function getTokenRecords(payload: unknown): ApiToken[] {
  if (Array.isArray(payload)) return payload as ApiToken[];
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    if (Array.isArray(record.tokens)) return record.tokens as ApiToken[];
    if (Array.isArray(record.data)) return record.data as ApiToken[];
  }
  throw new Error("Token endpoint response must be an array or contain a tokens/data array.");
}

function mapDefaultToken(token: ApiToken): TokenListItem {
  const name = token.name;
  const id = token.id ?? token.tokenId ?? token.address;
  const icon = token.icon ?? token.iconUrl ?? token.imageUrl;

  if (typeof name !== "string" || typeof id !== "string") {
    throw new Error("A token response is missing its name or token ID/address.");
  }

  return {
    name,
    id,
    icon: typeof icon === "string" ? icon : "",
  };
}

/** Fetches a venue's full token list and writes a compact numbered index. */
export async function updateVenueTokenList({
  sourceUrl,
  outputPath,
  mapToken = mapDefaultToken,
  limit,
  headers,
}: UpdateVenueTokenListOptions): Promise<TokenListDocument> {
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 0)) {
    throw new Error("Token list limit must be a non-negative integer.");
  }

  const response = await fetch(sourceUrl, { headers });
  if (!response.ok) {
    throw new Error(`Token endpoint returned HTTP ${response.status} ${response.statusText}.`);
  }

  const records = getTokenRecords(await response.json());
  const mappedItems = records.map(mapToken);
  const items = limit === undefined ? mappedItems : mappedItems.slice(0, limit);
  const document: TokenListDocument = { tokenCount: items.length };
  items.forEach((item, index) => {
    document[String(index + 1)] = item;
  });

  const destination = resolve(outputPath);
  await mkdir(dirname(destination), { recursive: true });
  const temporaryPath = `${destination}.${process.pid}.tmp`;
  await writeFile(temporaryPath, `${JSON.stringify(document, null, 2)}\n`, "utf8");
  await rename(temporaryPath, destination);

  return document;
}

const defaultOutputPath = resolve(
  process.cwd(),
  "public/json/venues/hedera/token-lists.json",
);

async function runSaucerSwapUpdate() {
  const limitArg = process.argv[2];
  const limit = limitArg === undefined ? undefined : Number(limitArg);
  if (limitArg !== undefined && (limit === undefined || !Number.isInteger(limit) || limit < 0)) {
    throw new Error("Usage: update-token-list.ts [non-negative-token-limit]");
  }

  const result = await updateVenueTokenList({
    sourceUrl: "https://api.saucerswap.finance/tokens",
    outputPath: defaultOutputPath,
    limit,
  });
  console.log(`Saved ${result.tokenCount} SaucerSwap tokens to ${defaultOutputPath}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  runSaucerSwapUpdate().catch((error: unknown) => {
    console.error("Failed to update SaucerSwap token list:", error);
    process.exitCode = 1;
  });
}

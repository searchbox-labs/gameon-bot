"use client";

import { ChevronDown, Globe2, Plus, Search, Send } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ListedToken } from "@/utility/read-token-lists";

type VenueRowsConfig = {
  "prompt-input-popup-all-venues"?: {
    "min-comp-rows"?: number;
    "max-comp-rows"?: number;
  };
};

function getAvailableVenueNames(value: unknown): string[] {
  const names = new Set<string>();
  const visit = (item: unknown) => {
    if (!item || typeof item !== "object") return;
    if (Array.isArray(item)) {
      item.forEach(visit);
      return;
    }
    const record = item as Record<string, unknown>;
    if (record.availability === true && typeof record.name === "string") names.add(record.name);
    Object.values(record).forEach(visit);
  };
  visit(value);
  return [...names];
}

export default function BotPicker({ tokens }: { tokens: ListedToken[] }) {
  const [message, setMessage] = useState("");
  const [selectedTokens, setSelectedTokens] = useState<ListedToken[]>([]);
  const [composerPanelOpen, setComposerPanelOpen] = useState(false);
  const [activePopupCategory, setActivePopupCategory] = useState("All");
  const [popupSearchQuery, setPopupSearchQuery] = useState("");
  const [selectedVenue, setSelectedVenue] = useState("All venues");
  const [venueMenuOpen, setVenueMenuOpen] = useState(false);
  const [venueNames, setVenueNames] = useState<string[]>([]);
  const [venueRowsConfig, setVenueRowsConfig] = useState({ min: 4, max: 7 });
  const [viewportHeight, setViewportHeight] = useState(0);
  const venueSelectRef = useRef<HTMLDivElement>(null);
  const tokenResultsRef = useRef<HTMLDivElement>(null);
  const popupPanelRef = useRef<HTMLDivElement>(null);
  const composerToggleRef = useRef<HTMLButtonElement>(null);
  const composerInputRef = useRef<HTMLDivElement>(null);
  const savedComposerRange = useRef<Range | null>(null);

  const rememberComposerCaret = () => {
    const editor = composerInputRef.current;
    const selection = window.getSelection();
    if (editor && selection?.rangeCount && editor.contains(selection.anchorNode)) {
      savedComposerRange.current = selection.getRangeAt(0).cloneRange();
    }
  };

  const insertTokenAtCaret = (token: ListedToken) => {
    if (selectedTokens.some((item) => item.id === token.id && item.chain === token.chain)) {
      setComposerPanelOpen(false);
      return;
    }
    const editor = composerInputRef.current;
    if (!editor) return;

    const tokenElement = document.createElement("span");
    tokenElement.className = "selectedTokenChip";
    tokenElement.contentEditable = "false";
    tokenElement.dataset.promptToken = "true";
    tokenElement.dataset.tokenId = token.id;
    tokenElement.dataset.tokenChain = token.chain;
    if (token.icon) {
      const icon = document.createElement("img");
      icon.src = token.icon;
      icon.alt = "";
      tokenElement.append(icon);
    } else {
      const fallback = document.createElement("span");
      fallback.className = "selectedTokenFallback";
      fallback.textContent = token.name.slice(0, 1).toUpperCase();
      tokenElement.append(fallback);
    }
    const name = document.createElement("span");
    name.className = "selectedTokenName";
    name.textContent = token.name;
    tokenElement.append(name);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "selectedTokenRemove";
    remove.dataset.removeToken = "true";
    remove.setAttribute("aria-label", `Remove ${token.name}`);
    remove.textContent = "×";
    tokenElement.append(remove);

    const range = savedComposerRange.current?.startContainer && editor.contains(savedComposerRange.current.startContainer)
      ? savedComposerRange.current.cloneRange()
      : document.createRange();
    if (!savedComposerRange.current || !editor.contains(range.startContainer)) {
      range.selectNodeContents(editor);
      range.collapse(false);
    }
    range.deleteContents();
    const before = document.createTextNode(" ");
    const after = document.createTextNode(" ");
    const fragment = document.createDocumentFragment();
    fragment.append(before, tokenElement, after);
    range.insertNode(fragment);
    range.setStartAfter(after);
    range.collapse(true);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    savedComposerRange.current = range.cloneRange();
    editor.focus();
    setSelectedTokens((selected) => [...selected, token]);
    setComposerPanelOpen(false);
  };

  const handleComposerInput = () => {
    const editor = composerInputRef.current;
    if (!editor) return;
    const isEmpty = !editor.textContent?.trim() && !editor.querySelector("[data-prompt-token]");
    if (isEmpty) editor.replaceChildren();
    editor.dataset.empty = String(isEmpty);
    setMessage(isEmpty ? "" : editor.innerText.replace(/\u00a0/g, " "));
    rememberComposerCaret();
  };

  const handleComposerClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const removeButton = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-remove-token]");
    if (!removeButton) return;
    const tokenElement = removeButton.closest<HTMLElement>("[data-prompt-token]");
    const tokenId = tokenElement?.dataset.tokenId;
    const tokenChain = tokenElement?.dataset.tokenChain;
    tokenElement?.remove();
    setSelectedTokens((selected) => selected.filter((item) => item.id !== tokenId || item.chain !== tokenChain));
    handleComposerInput();
  };

  useEffect(() => {
    if (!composerPanelOpen) return;
    const handleOutsidePointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      if (popupPanelRef.current?.contains(event.target) || composerToggleRef.current?.contains(event.target)) return;
      setComposerPanelOpen(false);
      setVenueMenuOpen(false);
    };
    document.addEventListener("pointerdown", handleOutsidePointerDown);
    return () => document.removeEventListener("pointerdown", handleOutsidePointerDown);
  }, [composerPanelOpen]);

  useEffect(() => {
    if (!venueMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !venueSelectRef.current?.contains(event.target)) setVenueMenuOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [venueMenuOpen]);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch("/json/consts.json").then((response) => {
        if (!response.ok) throw new Error("Could not load UI configuration");
        return response.json() as Promise<VenueRowsConfig>;
      }),
      fetch("/json/trading-venues.json").then((response) => {
        if (!response.ok) throw new Error("Could not load trading venues");
        return response.json() as Promise<unknown>;
      }),
    ]).then(([config, venueData]) => {
      if (!active) return;
      const rowConfig = config["prompt-input-popup-all-venues"];
      const min = rowConfig?.["min-comp-rows"];
      const max = rowConfig?.["max-comp-rows"];
      if (Number.isInteger(min) && Number.isInteger(max) && min! > 0 && max! >= min!) {
        setVenueRowsConfig({ min: min!, max: max! });
      }
      setVenueNames(getAvailableVenueNames(venueData));
    }).catch((error: unknown) => console.error("Unable to load venue picker configuration", error));

    const updateViewportHeight = () => setViewportHeight(window.innerHeight);
    updateViewportHeight();
    window.addEventListener("resize", updateViewportHeight);
    return () => {
      active = false;
      window.removeEventListener("resize", updateViewportHeight);
    };
  }, []);

  const venues = ["All venues", ...venueNames];
  const visibleVenueRows = viewportHeight > 0 && viewportHeight < 800 ? venueRowsConfig.min : venueRowsConfig.max;
  const venueListHeight = Math.min(venues.length, visibleVenueRows) * 34;
  const normalizedQuery = popupSearchQuery.trim().toLocaleLowerCase();
  const visibleTokens = useMemo(() => tokens.filter((token) => {
    const venueMatches = selectedVenue === "All venues" || token.venue.toLocaleLowerCase() === selectedVenue.toLocaleLowerCase();
    const categoryMatches = activePopupCategory === "All" || activePopupCategory === "Assets";
    const queryMatches = !normalizedQuery || `${token.name} ${token.id} ${token.chain} ${token.venue}`.toLocaleLowerCase().includes(normalizedQuery);
    return venueMatches && categoryMatches && queryMatches;
  }), [tokens, selectedVenue, activePopupCategory, normalizedQuery]);

  useEffect(() => {
    const container = tokenResultsRef.current;
    if (!composerPanelOpen || !container) return;

    let active = true;
    let settleTimer: ReturnType<typeof setTimeout> | undefined;
    let running = 0;
    const maxConcurrentLoads = 3;
    const pending = new Map<HTMLImageElement, string>();

    const inViewport = (image: HTMLImageElement) => {
      const bounds = image.getBoundingClientRect();
      const viewport = container.getBoundingClientRect();
      return bounds.bottom > viewport.top && bounds.top < viewport.bottom && bounds.right > viewport.left && bounds.left < viewport.right;
    };

    const runQueue = () => {
      if (!active) return;
      for (const [image, url] of pending) {
        if (running >= maxConcurrentLoads) break;
        pending.delete(image);
        if (!image.isConnected || !inViewport(image) || image.dataset.loading === "true") continue;
        image.dataset.loading = "true";
        running += 1;
        image.onload = image.onerror = () => {
          image.dataset.loading = "false";
          running -= 1;
          runQueue();
        };
        image.src = url;
      }
    };

    const scheduleQueue = () => {
      if (settleTimer) clearTimeout(settleTimer);
      settleTimer = setTimeout(runQueue, 110);
    };

    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const row = entry.target as HTMLElement;
        const image = row.querySelector<HTMLImageElement>("img[data-token-icon]");
        const url = image?.dataset.tokenIcon;
        if (image && url && !image.dataset.loading && !image.getAttribute("src")) pending.set(image, url);
      }
      scheduleQueue();
    }, { root: container, rootMargin: "32px 0px" });

    container.querySelectorAll<HTMLElement>(".tokenSearchResult").forEach((row) => observer.observe(row));
    container.addEventListener("scroll", scheduleQueue, { passive: true });
    return () => {
      active = false;
      if (settleTimer) clearTimeout(settleTimer);
      observer.disconnect();
      container.removeEventListener("scroll", scheduleQueue);
      pending.clear();
    };
  }, [composerPanelOpen, visibleTokens]);

  return (
    <main className="flex min-h-screen bg-[#141414] text-white">
      <aside aria-label="Sidebar" className="relative hidden w-[372px] shrink-0 bg-[#141414] md:block">
        <div className="flex flex-col items-end gap-3 p-4">
          <div className="mt-12 flex w-full gap-2">
            {[1, 2, 3].map((item) => (
              <div key={item} className="relative">
                <button type="button" aria-label={`Launch bot ${item}`} className="sidebarPlusButton">
                  <Plus aria-hidden="true" className="sidebarPlusIcon" size={32} strokeWidth={4} />
                  <span className="sidebarPlusLabel">Launch Bot</span>
                </button>
                {item === 3 && (
                  <div className="absolute -top-12 right-0 flex gap-2">
                    <button type="button" aria-label="Search" className="sidebarCircleButton"><Search size={16} strokeWidth={3} /></button>
                    <button type="button" aria-label="Add bot" className="sidebarCircleButton sidebarCircleButtonPrimary"><Plus size={16} strokeWidth={4} /></button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </aside>

      <section aria-label="Conversation" className="relative min-h-screen min-w-0 flex-1 rounded-l-[3rem] bg-black">
        <div className="flex justify-center pt-3"><button type="button" className="launchBotPill">Launch Bot</button></div>

        <div className="conversationComposerDock">
          {composerPanelOpen && (
            <div className="composerAbovePanel" aria-label="Additional options" ref={popupPanelRef}>
              <div className="popupSearchHeading">
                <Search size={18} strokeWidth={2} aria-hidden="true" />
                <input type="search" aria-label="Search markets, assets, events, and bots" placeholder="Search markets, assets, events, and bots" value={popupSearchQuery} onChange={(event) => setPopupSearchQuery(event.target.value)} />
              </div>
              <div className="popupCategoryRow" aria-label="Search categories">
                <nav className="popupCategoryTabs" aria-label="Categories">
                  {["All", "Assets", "Bots", "Events"].map((category) => (
                    <button type="button" key={category} aria-pressed={activePopupCategory === category} className={activePopupCategory === category ? "popupCategoryActive" : ""} onClick={() => setActivePopupCategory(category)}>{category}</button>
                  ))}
                </nav>
                <div className="popupVenueSelect" ref={venueSelectRef}>
                  <button type="button" className={`popupVenueButton${venueMenuOpen ? " active" : ""}`} aria-expanded={venueMenuOpen} onClick={() => setVenueMenuOpen((open) => !open)}>
                    <Globe2 size={13} aria-hidden="true" /><span>{selectedVenue}</span><ChevronDown size={13} aria-hidden="true" />
                  </button>
                  {venueMenuOpen && (
                    <div className="popupVenueMenu" role="menu" aria-label="Select a venue">
                      <div className="popupVenueOptions" style={{ maxHeight: `${venueListHeight}px` }}>
                        {venues.map((venue) => (
                          <button type="button" role="menuitemradio" aria-checked={selectedVenue === venue} key={venue} onClick={() => { setSelectedVenue(venue); setVenueMenuOpen(false); }}>{venue}</button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
              <div className="tokenSearchResults" aria-live="polite" ref={tokenResultsRef}>
                  {visibleTokens.length ? visibleTokens.map((token) => (
                    <button type="button" className="tokenSearchResult" key={`${token.chain}:${token.id}`} onMouseDown={(event) => event.preventDefault()} onClick={() => insertTokenAtCaret(token)}>
                      {token.icon ? <img data-token-icon={token.icon} alt="" /> : <span className="tokenSearchFallback" aria-hidden="true">{token.name.slice(0, 1).toUpperCase()}</span>}
                      <span className="tokenSearchResultCopy"><strong>{token.name}</strong><span>{token.id}</span></span>
                      <span className="tokenSearchResultVenue">{token.venue}</span>
                    </button>
                  )) : <p className="tokenSearchEmpty">{activePopupCategory === "Bots" || activePopupCategory === "Events" ? `No ${activePopupCategory.toLocaleLowerCase()} available yet.` : "No matching tokens found."}</p>}
              </div>
            </div>
          )}
          <div className="promptComposer">
            <button ref={composerToggleRef} type="button" aria-label={composerPanelOpen ? "Close options" : "Open options"} aria-expanded={composerPanelOpen} className={`composerIconButton${composerPanelOpen ? " active" : ""}`} onClick={() => setComposerPanelOpen((open) => !open)}><Plus size={20} strokeWidth={2} /></button>
            <div
              ref={composerInputRef}
              role="textbox"
              aria-label="Message to launch a trading bot"
              aria-multiline="false"
              contentEditable
              suppressContentEditableWarning
              data-placeholder="Message to launch a trading bot"
              data-empty="true"
              className="composerInput"
              onInput={handleComposerInput}
              onKeyUp={rememberComposerCaret}
              onMouseUp={rememberComposerCaret}
              onFocus={rememberComposerCaret}
              onClick={handleComposerClick}
            />
            <button type="button" aria-label="Send message" className="composerVoiceButton"><Send size={24} strokeWidth={2.5} /></button>
          </div>
        </div>
      </section>
    </main>
  );
}

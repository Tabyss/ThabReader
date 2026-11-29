import React, { useEffect, useState, useRef, useCallback } from 'react';
import ePub, { type Book, type Rendition, type Location } from 'epubjs';
import { get, set } from 'idb-keyval';
import { useReaderState } from '../hooks/useReaderState';
import {
  useHighlights,
  HIGHLIGHT_COLORS,
  type HighlightColor,
} from '../hooks/useHighlights';
import { BottomNav, type NavPosition } from '../components/ui/BottomNav';
import { SettingsModal } from '../components/ui/SettingsModal';
import { PdfCanvasViewer, type PdfSearchHit } from '../components/PdfCanvasViewer';

interface ReaderProps {
  fileId: string;
  mimeType: string;
  onClose: () => void;
}

interface SearchResultItem {
  id: string;
  excerpt: string;
  cfi?: string;
  page?: number;
}

export const ReaderView: React.FC<ReaderProps> = ({ fileId, mimeType, onClose }) => {
  const viewerRef = useRef<HTMLDivElement>(null);
  const bookRef = useRef<Book | null>(null);
  const renditionRef = useRef<Rendition | null>(null);
  const pdfSearchFnRef = useRef<((q: string) => Promise<PdfSearchHit[]>) | null>(null);

  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null);
  const [jumpToPdfPage, setJumpToPdfPage] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [progressText, setProgressText] = useState('Menyiapkan buku...');

  // Panels
  const [showSettings, setShowSettings] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [showNotes, setShowNotes] = useState(false);

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResultItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  // EPUB Highlight Popover State
  const [pendingSelection, setPendingSelection] = useState<{
    cfiRange: string;
    quote: string;
  } | null>(null);
  const [pendingColor, setPendingColor] = useState<HighlightColor>('yellow');
  const [pendingComment, setPendingComment] = useState('');

  const [navPosition, setNavPosition] = useState<NavPosition>(() => {
    const saved = localStorage.getItem('reader_navPosition');
    return saved === 'left' || saved === 'right' ? saved : 'bottom';
  });

  useEffect(() => {
    localStorage.setItem('reader_navPosition', navPosition);
  }, [navPosition]);

  const {
    currentLocation,
    saveLocation,
    pdfPage,
    savePdfPage,
    theme,
    setTheme,
    fontSize,
    setFontSize,
    brightness,
    setBrightness,
  } = useReaderState(fileId);

  const { highlights, addHighlight, updateHighlight, removeHighlight } = useHighlights(fileId);

  // 1. Lifecycle tunggal untuk load & cleanup buku (tanpa stale closure)
  useEffect(() => {
    let active = true;
    let localBook: Book | null = null;
    let localRendition: Rendition | null = null;

    const init = async () => {
      setIsLoading(true);
      setPdfBlob(null);

      const blob = await get<Blob>(fileId);
      if (!blob || !active) return;

      if (mimeType === 'application/pdf') {
        setPdfBlob(blob);
        setIsLoading(false);
        return;
      }

      const arrayBuffer = await blob.arrayBuffer();
      if (!active || !viewerRef.current) return;

      localBook = ePub(arrayBuffer);
      bookRef.current = localBook;

      localRendition = localBook.renderTo(viewerRef.current, {
        width: '100%',
        height: '100%',
        spread: 'none',
        flow: 'paginated',
      });
      renditionRef.current = localRendition;

      localRendition.themes.register('oled', {
        body: { background: '#000000 !important', color: '#E5E5E5 !important' },
      });
      localRendition.themes.register('sepia', {
        body: { background: '#F4ECD8 !important', color: '#2C221E !important' },
      });
      localRendition.themes.register('night', {
        body: { background: '#1E293B !important', color: '#94A3B8 !important' },
      });
      localRendition.themes.register('light', {
        body: { background: '#D3D3D3 !important', color: '#333333 !important' },
      });

      localRendition.themes.select(theme);
      localRendition.themes.fontSize(`${fontSize}px`);

      await localRendition.display(currentLocation || undefined);
      if (active) setIsLoading(false);

      // Seleksi kalimat untuk highlight + komentar + warna
      localRendition.on('selected', (cfiRange: string, contents: any) => {
        const text = contents.window.getSelection()?.toString().trim();
        if (text) {
          setPendingSelection({ cfiRange, quote: text });
          setPendingComment('');
        }
      });

      localRendition.on('relocated', (location: Location) => {
        saveLocation(location.start.cfi);
        if (localBook && localBook.locations.length() > 0) {
          const percent = localBook.locations.percentageFromCfi(location.start.cfi);
          const total = localBook.locations.length();
          const current = Math.max(1, Math.round(percent * total));
          setProgressText(`${current}/${total} page (${Math.round(percent * 100)}%)`);
        }
      });

      // Cache locations di IndexedDB agar pembukaan berikutnya cepat
      await localBook.ready;
      const cacheKey = `${fileId}-locations`;
      const cachedLocations = await get<string>(cacheKey);
      if (cachedLocations) {
        localBook.locations.load(cachedLocations);
      } else {
        await localBook.locations.generate(1600);
        await set(cacheKey, localBook.locations.save());
      }

      const current = localRendition.currentLocation() as any;
      const cfi = current?.start?.cfi ?? current?.cfi;
      if (cfi && active) {
        const percent = localBook.locations.percentageFromCfi(cfi);
        const total = localBook.locations.length() || 100;
        const page = Math.max(1, Math.round(percent * total));
        setProgressText(`${page}/${total} page (${Math.round(percent * 100)}%)`);
      }
    };

    init();

    return () => {
      active = false;
      localRendition?.destroy();
      localBook?.destroy();
      renditionRef.current = null;
      bookRef.current = null;
    };
  }, [fileId, mimeType]);

  // 2. Sinkronisasi anotasi highlight pada EPUB
  useEffect(() => {
    const rendition = renditionRef.current;
    if (!rendition || isLoading) return;

    highlights.forEach((hl) => {
      if (!hl.cfiRange) return;
      try {
        rendition.annotations.remove(hl.cfiRange, 'highlight');
        rendition.annotations.add(
          'highlight',
          hl.cfiRange,
          { id: hl.id },
          () => setShowNotes(true),
          'thab-hl',
          {
            fill: HIGHLIGHT_COLORS[hl.color].hex,
            'fill-opacity': '0.35',
            'mix-blend-mode': 'multiply',
          }
        );
      } catch {
        // Section belum aktif
      }
    });
  }, [highlights, isLoading]);

  // 3. ResizeObserver efisien menggantikan setTimeout manual
  useEffect(() => {
    const container = viewerRef.current;
    if (!container) return;

    let rafId = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        if (renditionRef.current && container.clientWidth > 0) {
          renditionRef.current.resize(container.clientWidth, container.clientHeight);
        }
      });
    });

    observer.observe(container);
    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [navPosition]);

  // 4. Update tema & font secara langsung
  useEffect(() => {
    renditionRef.current?.themes.select(theme);
  }, [theme]);

  useEffect(() => {
    renditionRef.current?.themes.fontSize(`${fontSize}px`);
  }, [fontSize]);

  // 5. Pencarian teks (EPUB & PDF)
  const handleSearch = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const q = searchQuery.trim();
      if (!q) return;

      setIsSearching(true);
      setSearchResults([]);

      try {
        if (pdfBlob && pdfSearchFnRef.current) {
          const hits = await pdfSearchFnRef.current(q);
          setSearchResults(hits);
          return;
        }

        const book = bookRef.current;
        if (!book) return;

        const results: SearchResultItem[] = [];
        const spineItems = (book.spine as any).spineItems || [];
        for (const item of spineItems) {
          await item.load(book.load.bind(book));
          const matches = item.find(q);
          matches.forEach((m: any, index: number) => {
            results.push({
              id: `${item.index}-${index}`,
              cfi: m.cfi,
              excerpt: m.excerpt,
            });
          });
          item.unload();
        }
        setSearchResults(results);
      } finally {
        setIsSearching(false);
      }
    },
    [searchQuery, pdfBlob]
  );

  const handleSaveEpubHighlight = () => {
    if (!pendingSelection) return;
    addHighlight({
      cfiRange: pendingSelection.cfiRange,
      quote: pendingSelection.quote,
      comment: pendingComment.trim(),
      color: pendingColor,
    });
    setPendingSelection(null);
    setPendingComment('');
  };

  const themeClasses = {
    oled: 'bg-[#000000] text-[#E5E5E5]',
    sepia: 'bg-[#F4ECD8] text-[#2C221E]',
    night: 'bg-[#1E293B] text-[#94A3B8]',
    light: 'bg-[#D3D3D3] text-[#333333]',
  };

  const getWrapperPadding = () => {
    if (navPosition === 'left') return 'pl-4';
    if (navPosition === 'right') return 'pr-4';
    return '';
  };

  return (
    <div
      style={{ filter: `brightness(${brightness}%)` }}
      className={`min-h-screen w-screen overflow-hidden transition-colors duration-300 ${themeClasses[theme]}`}
    >
      {/* Top Bar */}
      <div
        className={`absolute top-0 left-0 w-full h-8 flex items-center justify-between px-4 z-40 backdrop-blur-md ${themeClasses[theme]} border-b border-current/15`}
      >
        <button
          onClick={onClose}
          className="font-bold uppercase tracking-wider text-[0.65rem]"
        >
          &larr; Library
        </button>

        <span className="text-[0.65rem] font-bold tracking-widest truncate max-w-[42%]">
          {isLoading ? 'Memuat...' : progressText}
        </span>

        <div className="flex items-center gap-3 text-[0.65rem] font-bold uppercase">
          <button
            onClick={() => {
              setShowSearch((s) => !s);
              setShowNotes(false);
            }}
          >
            Search
          </button>
          <button
            onClick={() => {
              setShowNotes((s) => !s);
              setShowSearch(false);
            }}
          >
            Notes ({highlights.length})
          </button>
          {pdfBlob && (
            <button onClick={() => setShowSettings(true)}>Settings</button>
          )}
        </div>
      </div>

      {/* Konten Utama: PDF vs EPUB */}
      {pdfBlob ? (
        <div className={`w-full h-screen pt-8 ${getWrapperPadding()}`}>
          <PdfCanvasViewer
            blob={pdfBlob}
            theme={theme}
            initialPage={pdfPage}
            onPageChange={savePdfPage}
            onProgressText={setProgressText}
            onAddHighlight={addHighlight}
            jumpToPage={jumpToPdfPage}
            onRegisterSearch={(fn) => {
              pdfSearchFnRef.current = fn;
            }}
          />
        </div>
      ) : (
        <>
          {isLoading && (
            <div className="absolute inset-0 z-30 flex items-center justify-center">
              <span className="animate-pulse text-sm">Parsing dengan ePub.js...</span>
            </div>
          )}

          <div
            className={`w-full transition-all duration-300 ${getWrapperPadding()}`}
            style={{ height: 'calc(100vh - 3rem)', marginTop: '2rem' }}
          >
            <div ref={viewerRef} className="w-full h-full" />
          </div>

          <BottomNav
            position={navPosition}
            onPrev={() => renditionRef.current?.prev()}
            onNext={() => renditionRef.current?.next()}
            onSettings={() => setShowSettings(true)}
            theme={theme}
          />
        </>
      )}

      {/* Popover Highlight + Komentar + Warna (EPUB) */}
      {pendingSelection && (
        <div className="fixed inset-x-4 bottom-16 z-50 max-w-md mx-auto p-4 rounded-2xl bg-neutral-900 text-white border border-white/15 shadow-2xl">
          <p className="text-xs italic opacity-80 line-clamp-2 mb-2">
            "{pendingSelection.quote}"
          </p>
          <input
            type="text"
            placeholder="Tambahkan komentar (opsional)..."
            value={pendingComment}
            onChange={(e) => setPendingComment(e.target.value)}
            className="w-full text-xs bg-black/60 border border-white/20 rounded-lg px-3 py-2 mb-3 focus:outline-none"
          />
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {(Object.keys(HIGHLIGHT_COLORS) as HighlightColor[]).map((colorKey) => (
                <button
                  key={colorKey}
                  onClick={() => setPendingColor(colorKey)}
                  title={HIGHLIGHT_COLORS[colorKey].label}
                  className={`w-6 h-6 rounded-full border-2 transition-transform ${
                    pendingColor === colorKey
                      ? 'border-white scale-110'
                      : 'border-transparent opacity-75'
                  }`}
                  style={{ backgroundColor: HIGHLIGHT_COLORS[colorKey].hex }}
                />
              ))}
            </div>
            <div className="flex gap-2 text-xs">
              <button
                onClick={() => setPendingSelection(null)}
                className="px-3 py-1.5 rounded-lg opacity-70 hover:opacity-100"
              >
                Batal
              </button>
              <button
                onClick={handleSaveEpubHighlight}
                className="px-3 py-1.5 rounded-lg bg-white text-black font-bold"
              >
                Simpan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Drawer Search */}
      {showSearch && (
        <div className="fixed top-8 right-0 w-full sm:w-80 h-[calc(100vh-2rem)] z-50 bg-neutral-900/95 text-white p-4 border-l border-white/15 flex flex-col">
          <div className="flex justify-between items-center mb-3">
            <h3 className="text-xs font-bold uppercase tracking-wider">Cari dalam Buku</h3>
            <button onClick={() => setShowSearch(false)} className="text-xs opacity-70">
              Tutup
            </button>
          </div>
          <form onSubmit={handleSearch} className="flex gap-2 mb-3">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Ketik kata kunci..."
              className="flex-1 text-xs bg-black/60 border border-white/20 rounded-lg px-2.5 py-1.5"
            />
            <button
              type="submit"
              disabled={isSearching}
              className="px-3 py-1.5 rounded-lg bg-white text-black text-xs font-bold"
            >
              {isSearching ? '...' : 'Cari'}
            </button>
          </form>
          <div className="flex-1 overflow-y-auto space-y-2">
            {searchResults.length === 0 && !isSearching && (
              <p className="text-xs opacity-50 italic">Masukkan kata kunci untuk mencari.</p>
            )}
            {searchResults.map((item) => (
              <button
                key={item.id}
                onClick={() => {
                  if (item.cfi) renditionRef.current?.display(item.cfi);
                  if (item.page) setJumpToPdfPage(item.page);
                  setShowSearch(false);
                }}
                className="w-full text-left p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-xs leading-relaxed"
              >
                {item.excerpt}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Drawer Daftar Highlight & Komentar */}
      {showNotes && (
        <div className="fixed top-8 right-0 w-full sm:w-80 h-[calc(100vh-2rem)] z-50 bg-neutral-900/95 text-white p-4 border-l border-white/15 flex flex-col">
          <div className="flex justify-between items-center mb-3">
            <h3 className="text-xs font-bold uppercase tracking-wider">
              Highlight & Komentar ({highlights.length})
            </h3>
            <button onClick={() => setShowNotes(false)} className="text-xs opacity-70">
              Tutup
            </button>
          </div>
          <div className="flex-1 overflow-y-auto space-y-3">
            {highlights.length === 0 && (
              <p className="text-xs opacity-50 italic">
                Belum ada highlight. Blok kalimat di dalam buku untuk menandai.
              </p>
            )}
            {highlights.map((hl) => (
              <div
                key={hl.id}
                className="p-3 rounded-xl bg-white/5 border-l-4 space-y-2"
                style={{ borderColor: HIGHLIGHT_COLORS[hl.color].hex }}
              >
                <button
                  onClick={() => {
                    if (hl.cfiRange) renditionRef.current?.display(hl.cfiRange);
                    if (hl.page) setJumpToPdfPage(hl.page);
                    setShowNotes(false);
                  }}
                  className="text-left text-xs italic opacity-90 hover:underline block"
                >
                  "{hl.quote}"
                </button>
                <input
                  type="text"
                  value={hl.comment}
                  placeholder="Tambah komentar..."
                  onChange={(e) => updateHighlight(hl.id, { comment: e.target.value })}
                  className="w-full text-[11px] bg-black/50 border border-white/15 rounded px-2 py-1"
                />
                <div className="flex items-center justify-between pt-1">
                  <div className="flex gap-1.5">
                    {(Object.keys(HIGHLIGHT_COLORS) as HighlightColor[]).map((c) => (
                      <button
                        key={c}
                        onClick={() => updateHighlight(hl.id, { color: c })}
                        className="w-4 h-4 rounded-full"
                        style={{ backgroundColor: HIGHLIGHT_COLORS[c].hex }}
                      />
                    ))}
                  </div>
                  <button
                    onClick={() => removeHighlight(hl.id)}
                    className="text-[11px] text-red-400 hover:underline"
                  >
                    Hapus
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {showSettings && (
        <SettingsModal
          currentTheme={theme}
          setTheme={setTheme}
          currentFont={fontSize}
          setFont={setFontSize}
          brightness={brightness}
          setBrightness={setBrightness}
          navPosition={!pdfBlob ? navPosition : undefined}
          setNavPosition={!pdfBlob ? setNavPosition : undefined}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
};
import React, { useMemo, useState } from 'react';
import {
  HIGHLIGHT_COLORS,
  type BookHighlight,
  type HighlightColor,
} from '../../../hooks/useHighlights';

export interface ShelfHighlightItem extends BookHighlight {
  bookName: string;
  mimeType: string;
}

interface HighlightsTabProps {
  highlights: ShelfHighlightItem[];
  onJumpToHighlight: (item: ShelfHighlightItem) => void;
  onUpdateHighlight: (
    bookId: string,
    highlightId: string,
    patch: Partial<Pick<BookHighlight, 'comment' | 'color'>>
  ) => void;
  onDeleteHighlight: (bookId: string, highlightId: string) => void;
}

const COLOR_LABELS: Record<HighlightColor, string> = {
  yellow: 'Yellow',
  green: 'Green',
  blue: 'Blue',
  pink: 'Pink',
};

const HighlightsTab: React.FC<HighlightsTabProps> = ({
  highlights,
  onJumpToHighlight,
  onUpdateHighlight,
  onDeleteHighlight,
}) => {
  const [colorFilter, setColorFilter] = useState<HighlightColor | 'all'>('all');

  const filtered = useMemo(() => {
    if (colorFilter === 'all') return highlights;
    return highlights.filter((h) => h.color === colorFilter);
  }, [highlights, colorFilter]);

  if (highlights.length === 0) {
    return (
      <div className="h-40 flex items-center justify-center border-2 border-dashed border-current/40 rounded-2xl mt-6">
        <p className="opacity-40 italic font-medium text-center text-sm px-4">
          No highlights yet. Open a book and select text to highlight.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-6 space-y-5">
      {/* Color Filter */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          onClick={() => setColorFilter('all')}
          className={`px-3 py-1 rounded-full text-[0.7rem] font-bold uppercase tracking-wider border transition-all ${
            colorFilter === 'all'
              ? 'border-current bg-current/10 opacity-100'
              : 'border-current/25 opacity-55 hover:opacity-90'
          }`}
        >
          All ({highlights.length})
        </button>

        {(Object.keys(HIGHLIGHT_COLORS) as HighlightColor[]).map((colorKey) => {
          const count = highlights.filter((h) => h.color === colorKey).length;
          return (
            <button
              key={colorKey}
              onClick={() => setColorFilter(colorKey)}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-[0.7rem] font-bold uppercase tracking-wider border transition-all ${
                colorFilter === colorKey
                  ? 'border-current bg-current/10 opacity-100'
                  : 'border-current/25 opacity-55 hover:opacity-90'
              }`}
            >
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: HIGHLIGHT_COLORS[colorKey].hex }}
              />
              {COLOR_LABELS[colorKey]} ({count})
            </button>
          );
        })}
      </div>

      {/* Highlight Cards matching Library / Drive card aesthetic */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
        {filtered.map((item) => (
          <div
            key={item.id}
            className="group relative rounded-2xl border border-current/25 bg-current/[0.03] hover:bg-current/[0.06] transition-all p-4 flex flex-col justify-between gap-4"
          >
            <div className="space-y-3">
              {/* Top Meta: Color Dot + Book Title + Location */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: HIGHLIGHT_COLORS[item.color].hex }}
                  />
                  <span className="text-[0.7rem] font-bold uppercase tracking-wider opacity-60 truncate">
                    {item.bookName}
                  </span>
                </div>
                <span className="text-[0.65rem] font-bold uppercase tracking-widest opacity-50 shrink-0">
                  {item.page ? `Page ${item.page}` : 'EPUB'}
                </span>
              </div>

              {/* Quote */}
              <button
                onClick={() => onJumpToHighlight(item)}
                className="text-left text-sm font-medium italic leading-relaxed hover:underline block"
              >
                "{item.quote}"
              </button>

              {/* Comment Input */}
              <input
                type="text"
                value={item.comment}
                placeholder="Add a note or comment..."
                onChange={(e) =>
                  onUpdateHighlight(item.bookId, item.id, { comment: e.target.value })
                }
                className="w-full text-xs bg-transparent border-b border-current/20 focus:border-current py-1.5 focus:outline-none placeholder:opacity-40"
              />
            </div>

            {/* Bottom Actions */}
            <div className="flex items-center justify-between pt-2 border-t border-current/15">
              <div className="flex items-center gap-1.5">
                {(Object.keys(HIGHLIGHT_COLORS) as HighlightColor[]).map((c) => (
                  <button
                    key={c}
                    onClick={() => onUpdateHighlight(item.bookId, item.id, { color: c })}
                    title={COLOR_LABELS[c]}
                    className={`w-3.5 h-3.5 rounded-full transition-transform ${
                      item.color === c ? 'scale-125 ring-1 ring-current' : 'opacity-65 hover:opacity-100'
                    }`}
                    style={{ backgroundColor: HIGHLIGHT_COLORS[c].hex }}
                  />
                ))}
              </div>

              <div className="flex items-center gap-3 text-[0.7rem] font-bold uppercase tracking-wider">
                <button
                  onClick={() => onJumpToHighlight(item)}
                  className="opacity-75 hover:opacity-100 hover:underline"
                >
                  Open &rarr;
                </button>
                <button
                  onClick={() => onDeleteHighlight(item.bookId, item.id)}
                  className="text-red-500/85 hover:text-red-500 hover:underline"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default HighlightsTab;
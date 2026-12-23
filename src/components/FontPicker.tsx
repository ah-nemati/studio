import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, Type } from 'lucide-react';
import {
  FONT_OPTIONS,
  getFontMeta,
  type FontCategory,
  type FontFamilyOption,
} from '../types/studio';

type FontFilterTab = 'all' | 'calligraphy' | FontCategory;

interface FontPickerProps {
  value: FontFamilyOption;
  onChange: (font: FontFamilyOption) => void;
  defaultCategory?: FontFilterTab;
  disabled?: boolean;
  label?: string;
}

export function FontPicker({
  value,
  onChange,
  defaultCategory = 'all',
  disabled = false,
  label = 'فونت',
}: FontPickerProps) {
  const [open, setOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const [filter, setFilter] = useState<FontFilterTab>(defaultCategory);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const labelId = useId();
  const listboxId = useId();

  const currentMeta = getFontMeta(value);

  const handleToggle = () => {
    setOpen((prev) => {
      if (!prev && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const spaceBelow = window.innerHeight - rect.bottom;
        setOpenUpward(spaceBelow < 350 && rect.top > spaceBelow);
      }
      return !prev;
    });
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  const filteredFonts =
    filter === 'all'
      ? FONT_OPTIONS
      : filter === 'calligraphy'
        ? FONT_OPTIONS.filter((opt) => opt.isCalligraphy)
        : FONT_OPTIONS.filter((opt) => opt.category === filter);

  return (
    <div ref={containerRef} className="relative space-y-1">
      <span id={labelId} className="block text-xs text-zinc-400">
        {label}
      </span>

      <button
        type="button"
        disabled={disabled}
        aria-labelledby={labelId}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={handleToggle}
        className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-right transition disabled:opacity-45 ${
          open
            ? 'border-sky-400/70 bg-sky-500/[0.08] ring-1 ring-sky-400/30'
            : 'border-white/10 bg-[#0b0c10] hover:border-white/25'
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <Type className="h-3.5 w-3.5 shrink-0 text-sky-400" />
          <div className="min-w-0">
            <div
              className="truncate text-sm font-medium text-zinc-100"
              style={{
                fontFamily: `"${currentMeta.value}", "Vazirmatn", sans-serif`,
              }}
            >
              {currentMeta.persianName}
              <span className="mr-1.5 font-sans text-[10px] font-normal text-zinc-400">
                {currentMeta.hint}
              </span>
            </div>
          </div>
        </div>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-zinc-400 transition-transform ${
            open ? 'rotate-180 text-sky-400' : ''
          }`}
        />
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-label="انتخاب فونت"
          className={`absolute inset-x-0 z-40 overflow-hidden rounded-2xl border border-white/15 bg-[#13151e] shadow-2xl shadow-black/80 backdrop-blur-xl ${
            openUpward ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
          }`}
        >
          {/* 4-Tab Category Filter (including dedicated Nastaliq / Calligraphy tab) */}
          <div className="grid grid-cols-4 gap-1 border-b border-white/[0.07] bg-black/30 p-1.5">
            {([
              { id: 'all', label: 'همه' },
              { id: 'calligraphy', label: 'نستعلیق' },
              { id: 'persian', label: 'فارسی' },
              { id: 'latin', label: 'انگلیسی' },
            ] as { id: FontFilterTab; label: string }[]).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`rounded-lg py-1 text-[10px] font-semibold transition ${
                  filter === tab.id
                    ? 'bg-sky-500 text-zinc-950'
                    : 'text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="studio-scroll max-h-72 space-y-1 overflow-y-auto p-1.5">
            {filteredFonts.map((opt) => {
              const selected = opt.value === value;
              const isPersian = opt.category === 'persian';
              const isTallNastaliq =
                opt.value === 'IranNastaliq' ||
                opt.value === 'Noto Nastaliq Urdu' ||
                opt.value === 'Gulzar';
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`flex w-full flex-col gap-0.5 rounded-xl border px-3 py-2 text-right transition ${
                    selected
                      ? 'border-sky-400/60 bg-sky-500/15 text-white'
                      : 'border-transparent bg-white/[0.015] text-zinc-200 hover:border-white/10 hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-xs font-semibold text-zinc-100">
                        {opt.persianName}
                      </span>
                      <span className="shrink-0 rounded bg-white/[0.07] px-1.5 py-0.5 text-[9px] text-zinc-400">
                        {opt.hint}
                      </span>
                    </div>
                    {selected && <Check className="h-3.5 w-3.5 shrink-0 text-sky-400" />}
                  </div>

                  <span
                    dir={isPersian ? 'rtl' : 'ltr'}
                    className={`w-full truncate leading-relaxed ${
                      isPersian ? 'text-right text-amber-100' : 'text-left text-sky-100'
                    } ${isTallNastaliq ? 'py-1.5 text-lg leading-[2.1]' : 'text-base'}`}
                    style={{
                      fontFamily: `"${opt.value}", ${
                        isPersian ? '"Vazirmatn", sans-serif' : '"Inter", sans-serif'
                      }`,
                    }}
                  >
                    {opt.sample}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

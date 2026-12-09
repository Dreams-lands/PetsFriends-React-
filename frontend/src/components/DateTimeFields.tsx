import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight, Clock } from 'lucide-react';

export function formatLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatIsoToVnDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || '').trim());
  return match ? `${match[3]}/${match[2]}/${match[1]}` : String(isoDate || '');
}

export function parseVnDateToIso(vnDate: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(vnDate || '').trim());
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900 || year > 2100) {
    return null;
  }
  const test = new Date(year, month - 1, day);
  if (
    test.getFullYear() !== year ||
    test.getMonth() !== month - 1 ||
    test.getDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function formatMilitaryTimeSlot(slot: string): string {
  const trimmed = String(slot || '').trim();
  const hhmmMatch = /^(\d{1,2}):(\d{2})/.exec(trimmed);
  if (!hhmmMatch) return trimmed;
  let hh = Number(hhmmMatch[1]);
  const mm = hhmmMatch[2];
  const lower = trimmed.toLowerCase();
  if ((lower.includes('chiều') || lower.includes('tối') || lower.includes('pm')) && hh < 12) {
    hh += 12;
  }
  return `${String(hh).padStart(2, '0')}:${mm}`;
}

const WEEKDAY_LABELS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

interface VnDateInputProps {
  id?: string;
  value: string;
  onChange: (nextIso: string) => void;
  min?: string;
  ariaLabel?: string;
  className?: string;
}

export const VnDateInput: React.FC<VnDateInputProps> = ({
  id,
  value,
  onChange,
  min,
  ariaLabel = 'Chọn ngày theo định dạng ngày/tháng/năm',
  className = '',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [textVal, setTextVal] = useState<string>(() => formatIsoToVnDate(value));
  const [open, setOpen] = useState(false);

  const parsedCurrent = useMemo(() => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
    if (m) return { year: Number(m[1]), month: Number(m[2]) - 1 };
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, [value]);

  const [viewYear, setViewYear] = useState(parsedCurrent.year);
  const [viewMonth, setViewMonth] = useState(parsedCurrent.month);

  useEffect(() => {
    setTextVal(formatIsoToVnDate(value));
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
    if (m) {
      setViewYear(Number(m[1]));
      setViewMonth(Number(m[2]) - 1);
    }
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<string | null> = Array.from({ length: startOffset }, () => null);
    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push(formatLocalIsoDate(new Date(viewYear, viewMonth, d)));
    }
    return cells;
  }, [viewYear, viewMonth]);

  const shiftMonth = (delta: number) => {
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  const commitTyped = (rawText: string) => {
    const iso = parseVnDateToIso(rawText);
    if (iso && (!min || iso >= min)) {
      onChange(iso);
      return true;
    }
    return false;
  };

  const handleTextChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 8);
    let formatted = digits;
    if (digits.length > 4) {
      formatted = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
    } else if (digits.length > 2) {
      formatted = `${digits.slice(0, 2)}/${digits.slice(2)}`;
    }
    setTextVal(formatted);
    if (digits.length === 8) {
      commitTyped(formatted);
    }
  };

  const todayIso = formatLocalIsoDate(new Date());

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <button
          type="button"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-label="Mở lịch chọn ngày"
          className="absolute left-2.5 w-6 h-6 rounded-md flex items-center justify-center text-[#0667d0] hover:bg-[#eff5ff] cursor-pointer"
        >
          <Calendar className="w-4 h-4" />
        </button>
        <input
          id={id}
          type="text"
          inputMode="numeric"
          placeholder="dd/mm/yyyy"
          aria-label={ariaLabel}
          value={textVal}
          onChange={(e) => handleTextChange(e.target.value)}
          onBlur={() => {
            if (!commitTyped(textVal)) {
              setTextVal(formatIsoToVnDate(value));
            }
          }}
          className="w-full h-10 pl-10 pr-3 rounded-xl border border-[#dfe6f0] bg-[#f8faff] text-[13px] font-bold text-[#17324d] tabular-nums focus:outline-none focus:border-[#0667d0]"
        />
      </div>

      {open && (
        <div className="absolute left-0 top-11 z-50 w-[272px] rounded-2xl bg-white border border-[#dfe6f0] shadow-[0_16px_40px_rgba(23,50,77,0.16)] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              aria-label="Tháng trước"
              className="w-7 h-7 rounded-lg border border-[#dfe6f0] hover:border-[#0667d0] flex items-center justify-center text-[#52657a] hover:text-[#0667d0] cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="text-[13px] font-extrabold text-[#17324d]">
              Tháng {String(viewMonth + 1).padStart(2, '0')} / {viewYear}
            </div>
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              aria-label="Tháng sau"
              className="w-7 h-7 rounded-lg border border-[#dfe6f0] hover:border-[#0667d0] flex items-center justify-center text-[#52657a] hover:text-[#0667d0] cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-[#52657a]">
            {WEEKDAY_LABELS.map((w) => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[12px] tabular-nums">
            {calendarCells.map((cellIso, idx) => {
              if (!cellIso) return <div key={`empty-${idx}`} />;
              const disabled = Boolean(min && cellIso < min);
              const isSelected = cellIso === value;
              const isToday = cellIso === todayIso;
              const dayNum = Number(cellIso.slice(-2));
              return (
                <button
                  key={cellIso}
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    onChange(cellIso);
                    setOpen(false);
                  }}
                  className={`h-8 rounded-lg font-semibold transition-colors ${
                    disabled
                      ? 'text-[#cbd5e1] cursor-not-allowed'
                      : isSelected
                        ? 'bg-[#0667d0] text-white font-bold cursor-pointer'
                        : isToday
                          ? 'bg-[#eff5ff] text-[#0667d0] font-bold border border-[#b9d7ff] cursor-pointer'
                          : 'text-[#17324d] hover:bg-[#eff5ff] hover:text-[#0667d0] cursor-pointer'
                  }`}
                >
                  {dayNum}
                </button>
              );
            })}
          </div>

          <div className="pt-1.5 border-t border-[#eef2f7] flex items-center justify-between text-[11px]">
            <span className="text-[#52657a] font-medium">Ngày/Tháng/Năm</span>
            {(!min || todayIso >= min) && (
              <button
                type="button"
                onClick={() => {
                  onChange(todayIso);
                  setOpen(false);
                }}
                className="font-bold text-[#0667d0] hover:underline cursor-pointer"
              >
                Hôm nay ({formatIsoToVnDate(todayIso)})
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface MilitaryTimeInputProps {
  id?: string;
  value: string;
  onChange: (nextTime: string) => void;
  ariaLabel?: string;
  className?: string;
}

const HOURS_24 = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
const MINUTES_60 = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));

export const MilitaryTimeInput: React.FC<MilitaryTimeInputProps> = ({
  id,
  value,
  onChange,
  ariaLabel = 'Giờ 24h',
  className = '',
}) => {
  const match = /^(\d{2}):(\d{2})$/.exec(String(value || '').trim());
  const hh = match && HOURS_24.includes(match[1]) ? match[1] : '00';
  const mm = match && MINUTES_60.includes(match[2]) ? match[2] : '00';

  return (
    <div
      className={`h-10 px-2.5 rounded-xl border border-[#dfe6f0] bg-[#f8faff] inline-flex items-center gap-1 text-[13px] font-bold text-[#17324d] tabular-nums focus-within:border-[#0667d0] ${className}`}
    >
      <Clock className="w-3.5 h-3.5 text-[#0667d0] shrink-0 mr-1" />
      <select
        id={id}
        aria-label={`${ariaLabel} (giờ)`}
        value={hh}
        onChange={(e) => onChange(`${e.target.value}:${mm}`)}
        className="bg-transparent focus:outline-none cursor-pointer tabular-nums"
      >
        {HOURS_24.map((h) => (
          <option key={h} value={h}>
            {h}
          </option>
        ))}
      </select>
      <span className="text-[#52657a]">:</span>
      <select
        aria-label={`${ariaLabel} (phút)`}
        value={mm}
        onChange={(e) => onChange(`${hh}:${e.target.value}`)}
        className="bg-transparent focus:outline-none cursor-pointer tabular-nums"
      >
        {MINUTES_60.map((m) => (
          <option key={m} value={m}>
            {m}
          </option>
        ))}
      </select>
    </div>
  );
};

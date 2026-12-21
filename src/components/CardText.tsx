import React from 'react';

interface CardTextProps {
  text?: string;
  className?: string;
}

/**
 * Safely renders xwing-data ability text (limited <strong>, <em>, <br />, and
 * bracketed game tokens like [Focus], [Hit], [Critical Hit], [Target Lock])
 * using strictly linear-time token matching and React text escaping.
 */
export const CardText: React.FC<CardTextProps> = ({ text, className = '' }) => {
  if (!text) return null;

  const lines = text.split(/<br\s*\/?>/gi);

  return (
    <div className={`space-y-1.5 text-sm leading-relaxed text-slate-300 ${className}`}>
      {lines.map((line, lineIdx) => {
        if (!line.trim()) return null;
        return <p key={lineIdx}>{renderInlineTokens(line)}</p>;
      })}
    </div>
  );
};

function renderInlineTokens(raw: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  // Linear-time bounded character classes (no lazy .*? backtracking)
  const regex = /<strong>([^<]*)<\/strong>|<em>([^<]*)<\/em>|\[([^\]]+)\]/gi;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      parts.push(stripOtherTags(raw.slice(lastIndex, match.index)));
    }
    if (match[1] !== undefined) {
      parts.push(
        <strong key={key++} className="font-semibold text-slate-100">
          {renderBracketTokens(match[1])}
        </strong>,
      );
    } else if (match[2] !== undefined) {
      parts.push(
        <em key={key++} className="italic text-slate-200">
          {renderBracketTokens(match[2])}
        </em>,
      );
    } else if (match[3] !== undefined) {
      parts.push(renderTokenBadge(match[3], key++));
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < raw.length) {
    parts.push(stripOtherTags(raw.slice(lastIndex)));
  }

  return parts;
}

function renderBracketTokens(raw: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /\[([^\]]+)\]/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      parts.push(stripOtherTags(raw.slice(lastIndex, match.index)));
    }
    parts.push(renderTokenBadge(match[1], key++));
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < raw.length) {
    parts.push(stripOtherTags(raw.slice(lastIndex)));
  }
  return parts;
}

function stripOtherTags(s: string): string {
  return s.replace(/<[^>]{0,200}>/g, '');
}

function renderTokenBadge(label: string, key: number): React.ReactNode {
  const lower = label.toLowerCase();
  let tone = 'bg-slate-800 text-slate-200 border-slate-600';
  if (lower.includes('hit') || lower.includes('crit')) {
    tone = 'bg-red-950/80 text-red-300 border-red-500/40';
  } else if (lower.includes('evade')) {
    tone = 'bg-emerald-950/80 text-emerald-300 border-emerald-500/40';
  } else if (lower.includes('focus')) {
    tone = 'bg-amber-950/80 text-amber-300 border-amber-500/40';
  } else if (lower.includes('target lock')) {
    tone = 'bg-sky-950/80 text-sky-300 border-sky-500/40';
  }

  return (
    <span
      key={key}
      className={`mx-0.5 inline-flex items-center rounded border px-1.5 py-0.2 text-[11px] font-semibold uppercase tracking-wide ${tone}`}
    >
      {label}
    </span>
  );
}

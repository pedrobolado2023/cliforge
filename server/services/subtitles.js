const fs = require('fs');

// Subtitle style presets
const STYLES = {
  default: {
    fontName: 'Arial',
    fontSize: 52,
    primaryColor: '&H00FFFFFF',   // White
    outlineColor: '&H00000000',   // Black
    backColor: '&H80000000',      // Semi-transparent black
    bold: 1,
    outline: 3,
    shadow: 1,
    alignment: 2,                  // Center bottom
    marginV: 120
  },
  tiktok: {
    fontName: 'Impact',
    fontSize: 58,
    primaryColor: '&H00FFFF00',   // Yellow
    outlineColor: '&H00000000',   // Black
    backColor: '&H00000000',
    bold: 1,
    outline: 4,
    shadow: 2,
    alignment: 2,
    marginV: 100
  },
  minimal: {
    fontName: 'Arial',
    fontSize: 44,
    primaryColor: '&H00FFFFFF',   // White
    outlineColor: '&H00000000',
    backColor: '&HA0000000',
    bold: 0,
    outline: 2,
    shadow: 0,
    alignment: 2,
    marginV: 80
  },
  neon: {
    fontName: 'Arial Black',
    fontSize: 54,
    primaryColor: '&H0000FFFF',   // Cyan
    outlineColor: '&H00FF00FF',   // Magenta
    backColor: '&H00000000',
    bold: 1,
    outline: 4,
    shadow: 3,
    alignment: 2,
    marginV: 120
  },
  fire: {
    fontName: 'Arial Black',
    fontSize: 56,
    primaryColor: '&H0000A5FF',   // Orange
    outlineColor: '&H00000000',
    backColor: '&H00000000',
    bold: 1,
    outline: 4,
    shadow: 2,
    alignment: 2,
    marginV: 120
  }
};

/**
 * Extract transcription segments that fall within a time range
 */
function extractSegmentTranscription(transcription, startTime, endTime) {
  const { segments = [], words = [] } = transcription;

  const filteredSegments = segments
    .filter(seg => seg.start >= startTime && seg.end <= endTime)
    .map(seg => ({
      ...seg,
      start: seg.start - startTime,
      end: seg.end - startTime,
      text: seg.text.trim()
    }));

  const filteredWords = words
    .filter(w => w.start >= startTime && w.end <= endTime)
    .map(w => ({
      ...w,
      start: w.start - startTime,
      end: w.end - startTime
    }));

  return {
    segments: filteredSegments,
    words: filteredWords,
    text: filteredSegments.map(s => s.text).join(' ')
  };
}

/**
 * Generate .ASS subtitle file from transcription
 * Creates word-by-word karaoke-style highlighting
 */
async function generateASS(segmentTranscription, outputPath, styleName = 'default') {
  const style = STYLES[styleName] || STYLES.default;
  const { segments, words } = segmentTranscription;

  // Build ASS header
  const header = `[Script Info]
Title: ClipForge AI Subtitles
ScriptType: v4.00+
Collisions: Normal
PlayDepth: 0
PlayResX: 1080
PlayResY: 1920
Timer: 100.0000

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,${style.fontName},${style.fontSize},${style.primaryColor},&H00FFFFFF,${style.outlineColor},${style.backColor},${style.bold},0,0,0,100,100,0,0,1,${style.outline},${style.shadow},${style.alignment},10,10,${style.marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

  const dialogues = [];

  // Group words into lines of max ~6 words for readability
  if (words && words.length > 0) {
    const lines = groupWordsIntoLines(words, 6);

    for (const line of lines) {
      if (line.length === 0) continue;

      const lineStart = line[0].start;
      const lineEnd = line[line.length - 1].end;
      const lineText = line.map(w => w.word).join(' ').trim();

      if (!lineText || lineStart === lineEnd) continue;

      dialogues.push(
        `Dialogue: 0,${formatTime(lineStart)},${formatTime(lineEnd)},Default,,0,0,0,,{\\an2}${escapeASS(lineText)}`
      );
    }
  } else if (segments && segments.length > 0) {
    // Fallback: use segments
    for (const seg of segments) {
      if (!seg.text.trim()) continue;
      dialogues.push(
        `Dialogue: 0,${formatTime(seg.start)},${formatTime(seg.end)},Default,,0,0,0,,{\\an2}${escapeASS(seg.text.trim())}`
      );
    }
  }

  const assContent = header + dialogues.join('\n') + '\n';
  fs.writeFileSync(outputPath, assContent, 'utf-8');

  console.log(`[Subtitles] Generated ${dialogues.length} subtitle lines → ${outputPath}`);
}

/**
 * Group word objects into display lines
 */
function groupWordsIntoLines(words, maxWordsPerLine) {
  const lines = [];
  let currentLine = [];

  for (const word of words) {
    currentLine.push(word);
    if (currentLine.length >= maxWordsPerLine) {
      lines.push(currentLine);
      currentLine = [];
    }
  }

  if (currentLine.length > 0) lines.push(currentLine);
  return lines;
}

/**
 * Format seconds to ASS timestamp: H:MM:SS.cc
 */
function formatTime(seconds) {
  if (isNaN(seconds) || seconds < 0) seconds = 0;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const cs = Math.round((seconds % 1) * 100);
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

/**
 * Escape special characters for ASS format
 */
function escapeASS(text) {
  return text.replace(/\{/g, '').replace(/\}/g, '').replace(/\n/g, '\\N');
}

module.exports = {
  generateASS,
  extractSegmentTranscription,
  STYLES: Object.keys(STYLES)
};

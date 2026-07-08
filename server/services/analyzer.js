const Groq = require('groq-sdk');

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

/**
 * Analyze transcription and find the best moments for viral clips
 * Uses Groq LLaMA 3 to score each segment
 */
async function findBestMoments(transcription, videoDuration, clipDuration, maxClips) {
  // Auto-adjust clip duration if video is shorter
  if (clipDuration >= videoDuration) {
    clipDuration = Math.max(15, Math.floor(videoDuration * 0.9));
    console.log(`[Analyzer] Video shorter than clip duration. Adjusting clip duration to ${clipDuration}s`);
  }

  console.log(`[Analyzer] Finding best ${maxClips} moments of ${clipDuration}s in ${videoDuration.toFixed(0)}s video`);

  // Split transcription into analysis windows
  const segments = transcription.segments;
  if (!segments || segments.length === 0) {
    throw new Error('Nenhum segmento de transcrição encontrado');
  }

  // Group segments into time windows based on clip duration
  const windows = buildTimeWindows(segments, clipDuration, videoDuration);

  if (windows.length === 0) {
    throw new Error('Não foi possível criar janelas de tempo para análise');
  }

  console.log(`[Analyzer] Analyzing ${windows.length} time windows...`);

  // Send windows to LLaMA for scoring
  const scoredMoments = await scoreMomentsWithAI(windows, clipDuration, maxClips);

  // Sort by score and select moments
  let topMoments = scoredMoments.sort((a, b) => b.score - a.score);

  if (maxClips && maxClips > 0) {
    // Select top N clips
    topMoments = topMoments.slice(0, maxClips);
  } else {
    // Auto Mode: select all clips with score >= 75
    console.log('[Analyzer] Auto Mode active. Selecting all moments with score >= 75.');
    const highScoring = topMoments.filter(m => m.score >= 75);
    
    // If no moments scored high, return top 3 moments as fallback
    if (highScoring.length === 0) {
      console.log('[Analyzer] No clips scored >= 75. Falling back to top 3 moments.');
      topMoments = topMoments.slice(0, 3);
    } else {
      topMoments = highScoring;
    }
  }

  // Ensure no overlapping clips
  const nonOverlapping = removeOverlaps(topMoments, clipDuration);

  console.log(`[Analyzer] Selected ${nonOverlapping.length} non-overlapping moments`);
  return nonOverlapping;
}

/**
 * Build time windows from transcript segments
 */
function buildTimeWindows(segments, clipDuration, videoDuration) {
  const windows = [];
  const step = Math.max(clipDuration * 0.33, 15); // Higher resolution: ~33% overlap step

  for (let start = 0; start + clipDuration <= videoDuration; start += step) {
    const end = start + clipDuration;

    // Collect segments within this window
    const windowSegments = segments.filter(
      seg => seg.start >= start && seg.end <= end
    );

    if (windowSegments.length === 0) continue;

    const text = windowSegments.map(s => s.text).join(' ').trim();
    if (text.length < 20) continue; // Skip windows with too little text

    windows.push({
      start,
      end,
      duration: clipDuration,
      text: text.substring(0, 500), // Limit for API
      segments: windowSegments
    });
  }

  return windows;
}

/**
 * Use Groq LLaMA 3 to score moments by viral potential
 */
async function scoreMomentsWithAI(windows, clipDuration, maxClips) {
  // Batch windows into groups for API efficiency
  const BATCH_SIZE = 10;
  const scored = [];

  for (let i = 0; i < windows.length; i += BATCH_SIZE) {
    const batch = windows.slice(i, i + BATCH_SIZE);

    const windowsList = batch.map((w, idx) => `
[Janela ${i + idx + 1}] Início: ${w.start.toFixed(1)}s | Fim: ${w.end.toFixed(1)}s
Texto: "${w.text}"`).join('\n');

    const prompt = `Você é um especialista em conteúdo viral para redes sociais (YouTube Shorts e Instagram Reels).

Analise as seguintes janelas de tempo de um vídeo e dê uma pontuação de 0 a 100 para cada uma, baseado no potencial viral.

Critérios de pontuação:
- Impacto emocional (entusiasmo, humor, surpresa, inspiração)
- Clareza e completude da ideia
- Presença de gancho (hook) forte no início
- Informação valiosa ou entretenimento
- Linguagem engajante e dinâmica
- Potencial para ser compartilhado

Janelas a analisar:
${windowsList}

IMPORTANTE: Você DEVE retornar EXATAMENTE um resultado para cada uma das janelas acima listadas na sua resposta, sem pular nenhuma. Mapeie os índices corretos dos itens analisados (de ${i + 1} até ${i + batch.length}). Se a janela não tiver potencial viral, dê uma nota baixa (ex: 20 ou 30), mas todas devem ser avaliadas.

Responda APENAS em formato JSON com este formato exato (sem explicações):
{
  "results": [
    {
      "index": ${i + 1},
      "score": 85,
      "topic": "Tema principal em 3-5 palavras",
      "reason": "Por que este momento é viral em 1 frase"
    }
  ]
}`;

    try {
      const response = await groq.chat.completions.create({
        model: 'llama-3.3-70b-versatile',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.3,
        max_tokens: 2000,
        response_format: { type: 'json_object' }
      });

      const result = JSON.parse(response.choices[0].message.content);

      for (const r of result.results) {
        // Robust check: handle both absolute index (e.g. 11 to 20) and relative index (1 to 10)
        let windowIdx = r.index - 1;
        if (windowIdx < i || windowIdx >= i + batch.length) {
          windowIdx = i + r.index - 1; // Fallback to relative
        }

        if (windows[windowIdx]) {
          scored.push({
            ...windows[windowIdx],
            score: r.score,
            topic: r.topic,
            reason: r.reason
          });
        }
      }
    } catch (err) {
      console.error(`[Analyzer] Batch ${i} scoring error:`, err.message);
      // Fallback: add windows with medium score
      batch.forEach(w => scored.push({ ...w, score: 50, topic: 'Momento do vídeo', reason: 'Análise automática' }));
    }
  }

  return scored;
}

/**
 * Remove overlapping moments to ensure diverse clips
 */
function removeOverlaps(moments, clipDuration) {
  const selected = [];

  for (const moment of moments) {
    const overlaps = selected.some(sel =>
      Math.abs(sel.start - moment.start) < clipDuration * 0.5
    );

    if (!overlaps) {
      selected.push(moment);
    }
  }

  return selected;
}

module.exports = { findBestMoments };

const Groq = require('groq-sdk');

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

/**
 * Generate creative metadata (title, description, hashtags) for a clip
 * Uses Groq LLaMA 3 with creative writing prompts
 */
async function generateMetadata(text, topic, language = 'pt') {
  const langMap = {
    pt: 'português brasileiro',
    en: 'English',
    es: 'español'
  };
  const langLabel = langMap[language] || 'português brasileiro';

  const prompt = `Você é um especialista em marketing digital e criação de conteúdo viral para YouTube Shorts e Instagram Reels.

Com base neste trecho de vídeo, crie metadados criativos e otimizados para máximo engajamento e alcance.

Tema: ${topic}
Transcrição do trecho:
"${text.substring(0, 800)}"

Crie os metadados em ${langLabel}. Responda APENAS em JSON com este formato exato:
{
  "title": "Título impactante com até 70 caracteres, com emoji no início, otimizado para YouTube",
  "description": "Descrição envolvente de 2-3 parágrafos, com chamada para ação, explica o contexto do clip",
  "hashtags": ["hashtag1", "hashtag2", "hashtag3", ...] (array com 15-20 hashtags sem #, mix de trending e nicho),
  "hook": "Frase de gancho irresistível para usar nos primeiros 3 segundos (máx 10 palavras)",
  "category": "Categoria do YouTube mais adequada"
}

Regras:
- Título: Deve criar curiosidade ou urgência, SEM clickbait óbvio
- Descrição: Natural, não robótica, mencione o tema central
- Hashtags: Misture hashtags populares e de nicho
- Hook: Deve fazer o espectador parar o scroll`;

  try {
    const response = await groq.chat.completions.create({
      model: 'llama-3.3-70b-versatile',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.8,
      max_tokens: 1500,
      response_format: { type: 'json_object' }
    });

    const metadata = JSON.parse(response.choices[0].message.content);

    // Ensure hashtags is an array and clean them
    if (metadata.hashtags && Array.isArray(metadata.hashtags)) {
      metadata.hashtags = metadata.hashtags
        .map(h => h.replace(/^#+/, '').trim().replace(/\s+/g, ''))
        .filter(h => h.length > 0)
        .slice(0, 20);
    }

    console.log(`[Metadata] Generated: "${metadata.title}"`);
    return metadata;

  } catch (err) {
    console.error('[Metadata Error]', err.message);

    // Fallback metadata
    return {
      title: `🎯 ${topic} — Você precisa ver isso!`,
      description: `Um momento incrível sobre ${topic}. Confira o vídeo completo no canal!\n\n${text.substring(0, 200)}...`,
      hashtags: ['viral', 'conteudo', 'reels', 'shorts', 'trending', topic.replace(/\s+/g, '')],
      hook: `Você não vai acreditar no que aconteceu!`,
      category: 'Education'
    };
  }
}

/**
 * Generate a batch of metadata for multiple clips at once
 * More efficient for many clips
 */
async function generateBatchMetadata(clips, language = 'pt') {
  const results = [];
  for (const clip of clips) {
    const meta = await generateMetadata(clip.text, clip.topic, language);
    results.push(meta);
  }
  return results;
}

module.exports = { generateMetadata, generateBatchMetadata };

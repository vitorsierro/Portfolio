export function readingType(sourceUrl) {
  try {
    const host = new URL(sourceUrl).hostname.toLowerCase().replace(/^www\./, '');
    return ['x.com', 'twitter.com', 'twitter-thread.com'].includes(host) ? 'thread' : 'news';
  } catch { return 'news'; }
}

export function newsReading(article) {
  const paragraphs = Array.isArray(article.paragraphs)
    ? article.paragraphs.filter((paragraph) => typeof paragraph === 'string' && paragraph.trim())
    : [];
  const text = paragraphs.join('\n\n');
  const posts = [];
  let remaining = text;
  while (remaining) {
    let end = Math.min(20000, remaining.length);
    if (end < remaining.length && /[\uD800-\uDBFF]/.test(remaining[end - 1])) end -= 1;
    posts.push({ text: remaining.slice(0, end), mediaUrls: [] });
    remaining = remaining.slice(end);
  }
  if (!paragraphs.length) throw new Error('A notícia não contém texto público disponível para leitura.');
  if (paragraphs.join('\n\n').length > 500_000) throw new Error('A notícia excede o tamanho permitido para a biblioteca.');
  return {
    title: article.title, sourceUrl: article.sourceUrl, authorName: (article.author || '').slice(0, 200),
    authorHandle: '', posts, restricted: article.restricted,
  };
}

export function readingPayload(reading) {
  const { title, sourceUrl, authorName, authorHandle, posts } = reading;
  const targetLang = reading.translationLanguage || null;
  return { title, sourceUrl, authorName, authorHandle, posts, targetLang };
}

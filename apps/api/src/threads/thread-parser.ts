import { parseDocument } from 'htmlparser2';

export interface NormalizedThreadUrl {
  readerUrl: string;
  sourceUrl: string;
  tweetId: string;
}

const POST_PATH = /^\/([^/]+)\/status\/(\d+)(?:\/.*)?\/?$/;
const READER_PATH = /^\/t\/(\d+)\/?$/;

export function normalizeThreadUrl(input: string): NormalizedThreadUrl {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new Error('Cole um link válido de X ou twitter-thread.com.');
  }

  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('Cole um link válido de X ou twitter-thread.com.');
  }

  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const readerMatch = host === 'twitter-thread.com' && url.pathname.match(READER_PATH);
  const postMatch = ['x.com', 'twitter.com'].includes(host) && url.pathname.match(POST_PATH);

  if (readerMatch) {
    const tweetId = readerMatch[1];
    const readerUrl = `https://twitter-thread.com/t/${tweetId}`;
    return { readerUrl, sourceUrl: readerUrl, tweetId };
  }

  if (postMatch) {
    const [, handle, tweetId] = postMatch;
    if (handle !== 'i' && !/^[A-Za-z0-9_]{1,15}$/.test(handle)) {
      throw new Error('O link precisa conter um usuário válido do X.');
    }
    const sourceUrl = `https://x.com/${handle}/status/${tweetId}`;
    return {
      readerUrl: `https://twitter-thread.com/t/${tweetId}`,
      sourceUrl,
      tweetId,
    };
  }

  throw new Error('O link precisa ser um post do X ou uma thread do twitter-thread.com.');
}

export interface ThreadPost {
  text: string;
  mediaUrls: string[];
  originalText?: string;
  articleUrl?: string;
}

export interface ImportedThread {
  title: string;
  sourceUrl: string;
  authorName: string;
  authorHandle: string;
  posts: ThreadPost[];
}

type HtmlNode = {
  type?: string;
  name?: string;
  data?: string;
  attribs?: Record<string, string>;
  children?: HtmlNode[];
};

function descendants(node: HtmlNode): HtmlNode[] {
  const result: HtmlNode[] = [];
  for (const child of node.children ?? []) {
    result.push(child, ...descendants(child));
  }
  return result;
}

function textContent(node: HtmlNode): string {
  if (node.type === 'text') return node.data ?? '';
  if (node.name === 'br') return '\n';
  return (node.children ?? []).map(textContent).join('');
}

function cleanText(value: string): string {
  return value.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').trim();
}

function hasClass(node: HtmlNode, name: string): boolean {
  return (node.attribs?.class ?? '').split(/\s+/).includes(name);
}

function isTweetText(node: HtmlNode): boolean {
  return (
    node.type === 'tag' &&
    node.name === 'div' &&
    node.attribs?.dir === 'auto' &&
    hasClass(node, 'whitespace-pre-wrap') &&
    hasClass(node, 'text-lg')
  );
}

function safeMediaUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'pbs.twimg.com'
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

export function parseThreadHtml(
  html: string,
  normalized: NormalizedThreadUrl,
): ImportedThread {
  const document = parseDocument(html);
  const root = descendants(document as unknown as HtmlNode).find(
    (node) => node.attribs?.id === 'thread-detail',
  );
  if (!root) throw new Error('A página não contém uma thread reconhecível.');

  const panel = descendants(root).find(
    (node) =>
      node.type === 'tag' &&
      node.name === 'div' &&
      hasClass(node, 'flex') &&
      descendants(node).some((child) => child.name === 'h1'),
  );
  if (!panel) throw new Error('Não foi possível localizar os posts da thread.');

  const posts: ThreadPost[] = [];
  for (const child of panel.children ?? []) {
    if (child.type === 'tag' && child.name === 'h1') {
      const text = cleanText(textContent(child));
      if (text) posts.push({ text, mediaUrls: [] });
      continue;
    }
    if (isTweetText(child)) {
      const text = cleanText(textContent(child));
      if (text) posts.push({ text, mediaUrls: [] });
      continue;
    }
    const currentPost = posts.at(-1);
    if (!currentPost) continue;
    for (const image of descendants(child).filter((node) => node.name === 'img')) {
      const mediaUrl = safeMediaUrl(image.attribs?.src);
      if (mediaUrl && !currentPost.mediaUrls.includes(mediaUrl)) {
        currentPost.mediaUrls.push(mediaUrl);
      }
    }
  }

  if (!posts.length) throw new Error('A thread não possui posts legíveis.');
  if (posts.length > 100) throw new Error('A thread excede o limite de 100 posts.');

  const nodes = descendants(root);
  const authorHeading = nodes.find((node) => node.name === 'h4');
  const authorLink = authorHeading
    ? descendants(authorHeading).find((node) => node.name === 'a')
    : undefined;
  const authorName = cleanText(
    authorLink?.attribs?.title ?? (authorLink ? textContent(authorLink) : ''),
  );
  const handleMatch = cleanText(textContent(root)).match(/@[A-Za-z0-9_]{1,15}/);
  const authorHandle = handleMatch?.[0] ?? '';
  const handle = authorHandle.slice(1);
  const sourceUrl = normalized.sourceUrl.startsWith('https://twitter-thread.com/') && handle
    ? `https://x.com/${handle}/status/${normalized.tweetId}`
    : normalized.sourceUrl;

  return {
    title: posts[0].text.slice(0, 500),
    sourceUrl,
    authorName: authorName.slice(0, 200),
    authorHandle,
    posts,
  };
}

export function extractXArticleUrl(html: string): string | null {
  const document = parseDocument(html);
  for (const node of descendants(document as unknown as HtmlNode)) {
    if (node.name !== 'a' || !node.attribs?.href) continue;
    let url: URL;
    try { url = new URL(node.attribs.href, 'https://x.com'); } catch { continue; }
    if (url.protocol !== 'https:' || !['x.com', 'twitter.com'].includes(url.hostname.toLowerCase())) continue;
    const match = url.pathname.match(/^\/i\/article\/(\d+)\/?$/);
    if (match) return `https://x.com/i/article/${match[1]}`;
  }
  return null;
}

export function parseXArticleHtml(html: string, sourceUrl: string): ImportedThread {
  const document = parseDocument(html);
  const all = descendants(document as unknown as HtmlNode);
  const root = all.find((node) => node.attribs?.['data-testid'] === 'twitterArticleRichTextView')
    ?? all.find((node) => node.attribs?.['data-testid'] === 'articleBody');
  if (!root) throw new Error('O artigo do X não contém um corpo público reconhecível.');
  const nodes = descendants(root);
  const titleNode = nodes.find((node) => node.name === 'h1') ?? all.find((node) => node.name === 'h1');
  const title = titleNode ? cleanText(textContent(titleNode)) : '';
  const blocks = nodes.filter((node) => ['p', 'h2', 'h3', 'blockquote'].includes(node.name ?? '') &&
    !descendants(node).some((child) => ['p', 'h2', 'h3', 'blockquote'].includes(child.name ?? '')))
    .map((node) => cleanText(textContent(node))).filter(Boolean);
  const paragraphs = blocks.filter((text, index) => blocks.indexOf(text) === index);
  if (!title || !paragraphs.length) throw new Error('O artigo do X não contém texto público legível.');
  const combined = paragraphs.join('\n\n');
  if (Buffer.byteLength(combined, 'utf8') > 500_000) throw new Error('O artigo do X excede o limite permitido.');
  const posts: ThreadPost[] = [];
  for (let start = 0; start < combined.length;) {
    let end = Math.min(start + 20_000, combined.length);
    if (end < combined.length && /[\uD800-\uDBFF]/.test(combined[end - 1])) end -= 1;
    posts.push({ text: combined.slice(start, end), mediaUrls: [] });
    start = end;
  }
  return { title: title.slice(0, 300), sourceUrl, authorName: '', authorHandle: '', posts };
}

function readScriptString(script: string, property: string): string | null {
  const token = `${property}:"`;
  const start = script.indexOf(token);
  if (start < 0) return null;
  let raw = '';
  for (let index = start + token.length; index < script.length; index += 1) {
    const char = script[index];
    if (char === '"') {
      try {
        return JSON.parse(`"${raw}"`) as string;
      } catch {
        return null;
      }
    }
    raw += char;
    if (char === '\\' && index + 1 < script.length) {
      index += 1;
      raw += script[index];
    }
  }
  return null;
}

function findUnquotedToken(source: string, token: string, startAt = 0): number {
  let quote: string | null = null;
  let escaped = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (quote) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === quote) quote = null;
      continue;
    }
    if (index >= startAt && source.startsWith(token, index)) return index;
    if (char === '"' || char === "'" || char === '`') quote = char;
  }
  return -1;
}

function readBalancedObject(source: string, openingBrace: number): string | null {
  let depth = 0;
  let quote: string | null = null;
  let escaped = false;
  for (let index = openingBrace; index < source.length; index += 1) {
    const char = source[index];
    if (quote) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'" || char === '`') quote = char;
    else if (char === '{') depth += 1;
    else if (char === '}') {
      depth -= 1;
      if (!depth) return source.slice(openingBrace, index + 1);
    }
  }
  return null;
}

function findMetadataObject(script: string, tweetId: string): string | null {
  const marker = `focalTweetId:"${tweetId}"`;
  let searchFrom = 0;
  while (searchFrom < script.length) {
    const metadataIndex = findUnquotedToken(script, 'metadata:', searchFrom);
    if (metadataIndex < 0) return null;
    const assignment = /^metadata:\s*(?:\$R\[\d+\]=\s*)?\{/.exec(script.slice(metadataIndex));
    if (!assignment) {
      searchFrom = metadataIndex + 'metadata:'.length;
      continue;
    }
    const openingBrace = metadataIndex + assignment[0].lastIndexOf('{');
    const metadata = readBalancedObject(script, openingBrace);
    if (!metadata) return null;
    if (findUnquotedToken(metadata, marker) >= 0) return metadata;
    searchFrom = openingBrace + metadata.length;
  }
  return null;
}

export function parseXStatusHtml(
  html: string,
  normalized: NormalizedThreadUrl,
): ImportedThread {
  const document = parseDocument(html);
  const scripts = descendants(document as unknown as HtmlNode)
    .filter((node) => node.name === 'script')
    .map(textContent);
  const conversation = parseXConversation(scripts, normalized);
  if (conversation) return conversation;
  const targetMarker = `focalTweetId:"${normalized.tweetId}"`;
  const script = scripts.find((content) => findUnquotedToken(content, targetMarker) >= 0);
  const metadata = script ? findMetadataObject(script, normalized.tweetId) : null;
  if (!metadata) throw new Error('A página do X não contém o post público solicitado.');

  const text = readScriptString(metadata, 'bodyText');
  if (!text || !cleanText(text)) throw new Error('O post do X não possui texto legível.');
  const authorName = readScriptString(metadata, 'authorName') ?? '';
  const handle = readScriptString(metadata, 'screenName') ?? '';
  if (!/^[A-Za-z0-9_]{1,15}$/.test(handle)) {
    throw new Error('Não foi possível identificar o autor do post.');
  }

  const sourceUrl = normalized.sourceUrl.startsWith('https://x.com/')
    ? normalized.sourceUrl
    : `https://x.com/${handle}/status/${normalized.tweetId}`;
  const postText = cleanText(text);
  const articleUrl = extractXArticleUrl(html);
  return {
    title: postText.slice(0, 300),
    sourceUrl,
    authorName: cleanText(authorName).slice(0, 200),
    authorHandle: `@${handle}`,
    posts: [{ text: postText, mediaUrls: [], ...(articleUrl ? { articleUrl } : {}) }],
  };
}

type JsonObject = Record<string, unknown>;
function object(value: unknown): JsonObject {
  return value && typeof value === 'object' ? value as JsonObject : {};
}

function parseXConversation(scripts: string[], normalized: NormalizedThreadUrl): ImportedThread | null {
  const tweets = new Map<string, JsonObject>();
  function visit(value: unknown) {
    const node = object(value);
    if (node.__typename === 'Tweet' && typeof node.rest_id === 'string') {
      const previous = tweets.get(node.rest_id);
      if (!previous || node.reply_to_results) tweets.set(node.rest_id, node);
      return; // Quoted posts are not continuations of this thread.
    }
    for (const child of Object.values(node)) if (child && typeof child === 'object') visit(child);
  }
  for (const script of scripts) {
    for (const match of script.matchAll(/value:("(?:\\.|[^"\\])*")/g)) {
      try { visit(JSON.parse(JSON.parse(match[1]))); } catch { /* Other serialized values are not JSON responses. */ }
    }
  }
  const focal = tweets.get(normalized.tweetId);
  if (!focal) return null;
  const user = (tweet: JsonObject) => object(object(object(tweet.core).user_results).result);
  const handle = object(user(focal).core).screen_name;
  if (typeof handle !== 'string' || !/^[A-Za-z0-9_]{1,15}$/.test(handle)) return null;
  let rootId = normalized.tweetId;
  const ancestors = new Set([rootId]);
  while (true) {
    const parentId = String(object(tweets.get(rootId)?.reply_to_results).rest_id);
    const parent = tweets.get(parentId);
    if (!parent || ancestors.has(parentId) || object(user(parent).core).screen_name !== handle) break;
    rootId = parentId;
    ancestors.add(rootId);
  }
  const included = new Set([rootId]);
  // Include only connected replies by the original author, regardless of timeline ranking.
  for (let pass = 0; pass < tweets.size; pass += 1) {
    let added = false;
    for (const [id, tweet] of tweets) {
      if (!included.has(id) && object(user(tweet).core).screen_name === handle &&
          included.has(String(object(tweet.reply_to_results).rest_id))) {
        included.add(id); added = true;
      }
    }
    if (!added) break;
  }
  const posts = [...included].sort((a, b) => BigInt(a) < BigInt(b) ? -1 : a === b ? 0 : 1)
    .map((id): ThreadPost => {
      const tweet = tweets.get(id)!;
      const note = object(object(object(tweet.note_tweet).note_tweet_results).result);
      const rawText = note.text ?? object(tweet.details).full_text ?? object(tweet.legacy).full_text;
      const mediaUrls: string[] = [];
      const media = tweet.media_entities2;
      if (Array.isArray(media)) for (const item of media) {
        const url = safeMediaUrl(String(object(item).media_url_https ?? ''));
        if (url && !mediaUrls.includes(url)) mediaUrls.push(url);
      }
      return { text: typeof rawText === 'string' ? cleanText(rawText) : '', mediaUrls };
    }).filter((post) => post.text || post.mediaUrls.length);
  if (!posts.length || posts.length > 100) throw new Error('Quantidade de posts inválida.');
  return {
    title: posts[0].text.slice(0, 300), sourceUrl: `https://x.com/${handle}/status/${normalized.tweetId}`,
    authorName: String(object(user(focal).core).name ?? '').slice(0, 200),
    authorHandle: `@${handle}`, posts,
  };
}

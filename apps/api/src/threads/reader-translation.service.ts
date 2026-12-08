import { BadGatewayException, BadRequestException, Injectable } from '@nestjs/common';

export const READER_TRANSLATION_LANGUAGES = {
  PT: 'Português',
  ES: 'Español',
  EN: 'English',
} as const;

export type ReaderTargetLanguage = keyof typeof READER_TRANSLATION_LANGUAGES;
export type ReaderTranslationPost = { text: string; originalText?: string; mediaUrls?: string[] };

const LANGUAGE_NAMES: Record<ReaderTargetLanguage, string> = READER_TRANSLATION_LANGUAGES;
const MAX_REQUEST_BYTES = 120 * 1024;
const MAX_READER_TEXT_BYTES = 500_000;
const MAX_POSTS = 100;
const MAX_POST_BYTES = 28_000;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

type DeepLResponse = { translations?: Array<{ text?: unknown }> };

@Injectable()
export class ReaderTranslationService {
  async translate(posts: ReaderTranslationPost[], targetLang: ReaderTargetLanguage): Promise<ReaderTranslationPost[]> {
    if (!Object.prototype.hasOwnProperty.call(LANGUAGE_NAMES, targetLang)) {
      throw new BadRequestException('Escolha Português, Español ou English.');
    }
    if (!Array.isArray(posts) || posts.length < 1 || posts.length > MAX_POSTS ||
        posts.some((post) => !post || typeof post.text !== 'string' || !post.text.trim() ||
          (post.mediaUrls !== undefined && (!Array.isArray(post.mediaUrls) ||
            post.mediaUrls.some((url) => typeof url !== 'string'))))) {
      throw new BadRequestException('O conteúdo da leitura é inválido ou excede o limite de posts.');
    }
    const textBytes = posts.reduce((sum, post) => sum + Buffer.byteLength(post.text, 'utf8'), 0);
    if (textBytes > MAX_READER_TEXT_BYTES || posts.some((post) => Buffer.byteLength(post.text, 'utf8') > MAX_POST_BYTES)) {
      throw new BadRequestException('O texto excede o limite permitido para tradução.');
    }

    if (Buffer.byteLength(JSON.stringify(posts), 'utf8') > MAX_REQUEST_BYTES) {
      throw new BadRequestException('A leitura excede o limite permitido para tradução.');
    }

    const apiKey = process.env.DEEPL_AUTH_KEY?.trim();
    if (!apiKey) throw new BadGatewayException('A tradução não está configurada no servidor.');
    const baseUrl = apiKey.endsWith(':fx') ? 'https://api-free.deepl.com' : 'https://api.deepl.com';
    const result: ReaderTranslationPost[] = [];
    let start = 0;

    try {
      while (start < posts.length) {
        const batch: ReaderTranslationPost[] = [];
        let bodyBytes = 96;
        while (start < posts.length) {
          const post = posts[start];
          const candidateBytes = Buffer.byteLength(JSON.stringify(post.text), 'utf8') + 2;
          if (batch.length && bodyBytes + candidateBytes > MAX_REQUEST_BYTES) break;
          if (bodyBytes + candidateBytes > MAX_REQUEST_BYTES) {
            throw new BadRequestException('Um trecho da leitura excede o limite de uma requisição DeepL.');
          }
          batch.push(post);
          bodyBytes += candidateBytes;
          start += 1;
        }

        const response = await fetch(`${baseUrl}/v2/translate`, {
          method: 'POST',
          redirect: 'error',
          signal: AbortSignal.timeout(30_000),
          headers: {
            Authorization: `DeepL-Auth-Key ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ text: batch.map((post) => post.text), target_lang: targetLang }),
        });
        if (!response.ok) {
          await response.body?.cancel();
          throw new Error(`DeepL returned ${response.status}`);
        }
        const contentLength = Number(response.headers.get('content-length'));
        if (Number.isFinite(contentLength) && contentLength > MAX_RESPONSE_BYTES) {
          await response.body?.cancel();
          throw new Error('DeepL response exceeds the reader limit');
        }
        const raw = await response.text();
        if (Buffer.byteLength(raw, 'utf8') > MAX_RESPONSE_BYTES) throw new Error('DeepL response exceeds the reader limit');
        const payload = JSON.parse(raw) as DeepLResponse;
        if (!Array.isArray(payload.translations) || payload.translations.length !== batch.length ||
            payload.translations.some((item) => typeof item?.text !== 'string' || !item.text.trim())) {
          throw new Error('Invalid DeepL translation response');
        }
        payload.translations.forEach((item, index) => {
          result.push({ ...batch[index], mediaUrls: batch[index].mediaUrls ?? [], originalText: batch[index].text, text: item.text as string });
        });
      }
      return result;
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new BadGatewayException(`Falha ao traduzir para ${LANGUAGE_NAMES[targetLang]}. Tente novamente.`);
    }
  }
}

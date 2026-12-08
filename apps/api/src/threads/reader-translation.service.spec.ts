import { BadGatewayException, BadRequestException } from '@nestjs/common';
import { ReaderTranslationService } from './reader-translation.service';

describe('ReaderTranslationService', () => {
  let previousKey: string | undefined;
  beforeEach(() => { previousKey = process.env.DEEPL_AUTH_KEY; });
  afterEach(() => {
    jest.restoreAllMocks();
    if (previousKey === undefined) delete process.env.DEEPL_AUTH_KEY;
    else process.env.DEEPL_AUTH_KEY = previousKey;
  });

  it.each(['PT', 'ES', 'EN'] as const)('translates reading blocks to %s and preserves original text and order', async (targetLang) => {
    process.env.DEEPL_AUTH_KEY = 'test-key:fx';
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      translations: [{ text: 'Uno' }, { text: 'Dos' }],
    })));
    const service = new ReaderTranslationService();
    const input = [
      { text: 'One', mediaUrls: ['https://pbs.twimg.com/media/a.jpg'] },
      { text: 'Two', mediaUrls: [] },
    ];
    await expect(service.translate(input, targetLang)).resolves.toEqual([
      { text: 'Uno', originalText: 'One', mediaUrls: input[0].mediaUrls },
      { text: 'Dos', originalText: 'Two', mediaUrls: [] },
    ]);
    expect(fetchMock).toHaveBeenCalledWith('https://api-free.deepl.com/v2/translate', expect.objectContaining({
      method: 'POST', redirect: 'error',
      headers: { Authorization: 'DeepL-Auth-Key test-key:fx', 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: ['One', 'Two'], target_lang: targetLang }),
    }));
  });

  it('uses the Pro endpoint for non-free keys without exposing the key in the URL', async () => {
    process.env.DEEPL_AUTH_KEY = 'secret-test-key';
    const fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue(new Response(JSON.stringify({ translations: [{ text: 'Hola' }] })));
    await new ReaderTranslationService().translate([{ text: 'Hello' }], 'ES');
    expect(fetchMock).toHaveBeenCalledWith('https://api.deepl.com/v2/translate', expect.objectContaining({
      headers: expect.objectContaining({ Authorization: 'DeepL-Auth-Key secret-test-key' }),
    }));
  });

  it('rejects unsupported languages before calling DeepL', async () => {
    process.env.DEEPL_AUTH_KEY = 'test-key:fx';
    const fetchMock = jest.spyOn(global, 'fetch');
    await expect(new ReaderTranslationService().translate([{ text: 'Hello' }], 'DE' as never))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fails clearly when the server API key is missing', async () => {
    delete process.env.DEEPL_AUTH_KEY;
    const fetchMock = jest.spyOn(global, 'fetch');
    await expect(new ReaderTranslationService().translate([{ text: 'Hello' }], 'PT'))
      .rejects.toBeInstanceOf(BadGatewayException);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects oversized inputs before sending them to DeepL', async () => {
    process.env.DEEPL_AUTH_KEY = 'test-key:fx';
    const fetchMock = jest.spyOn(global, 'fetch');
    await expect(new ReaderTranslationService().translate([{ text: 'x'.repeat(28_001) }], 'PT'))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not return partially translated content when DeepL fails', async () => {
    process.env.DEEPL_AUTH_KEY = 'test-key:fx';
    jest.spyOn(global, 'fetch').mockResolvedValue(new Response('quota exceeded', { status: 456 }));
    await expect(new ReaderTranslationService().translate([{ text: 'Hello' }], 'EN'))
      .rejects.toThrow('Falha ao traduzir para English');
  });
});

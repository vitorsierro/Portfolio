import { BadGatewayException } from '@nestjs/common';
import { ThreadsService } from './threads.service';
const ID = '2114604912520921136';
const status = `<article data-testid="tweet"><div data-testid="tweetText">How the Claude Code team does code review</div><a href="https://x.com/i/article/2114435487905808384">Article</a></article>`;
const article = `<h1>How the Claude Code team does code review</h1><div data-testid="twitterArticleRichTextView"><p>We previously mentioned that Claude writes about 90 percent of the code for Claude Code.</p><h2>Rethinking the goal of code review</h2><p>Code review serves two purposes: detect bugs and develop a shared understanding.</p></div>`;
function service() { return new ThreadsService({ savedThread: {} } as never); }
describe('ThreadsService X article import', () => {
  afterEach(() => jest.restoreAllMocks());
  it('follows the same-X article link and imports public article body, not just status teaser', async () => {
    const fetchMock = jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response('<h1>Thread Not Found</h1>'))
      .mockResolvedValueOnce(new Response(status))
      .mockResolvedValueOnce(new Response(article));
    await expect(service().importThread(`https://x.com/addyosmani/status/${ID}`)).resolves.toMatchObject({
      title: 'How the Claude Code team does code review',
      sourceUrl: `https://x.com/addyosmani/status/${ID}`,
      posts: [expect.objectContaining({ text: expect.stringContaining('Code review serves two purposes') })],
    });
    expect(fetchMock).toHaveBeenNthCalledWith(3, 'https://x.com/i/article/2114435487905808384', expect.objectContaining({ redirect: 'manual' }));
  });
  it('does not fetch a non-X link embedded in status HTML', async () => {
    const fetchMock = jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response('<h1>Thread Not Found</h1>'))
      .mockResolvedValueOnce(new Response('<a href="https://evil.example/i/article/42">article</a>'));
    await expect(service().importThread(`https://x.com/addyosmani/status/${ID}`)).rejects.toBeInstanceOf(BadGatewayException);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

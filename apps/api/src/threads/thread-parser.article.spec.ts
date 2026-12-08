import { extractXArticleUrl, normalizeThreadUrl, parseXArticleHtml } from './thread-parser';

const ID = '2114604912520921136';
const statusHtml = `
<article data-testid="tweet">
  <div data-testid="User-Name">Addy Osmani @addyosmani</div>
  <div data-testid="tweetText">How the Claude Code team does code review</div>
  <a href="https://x.com/i/article/2114435487905808384">Open article</a>
</article>`;
const articleHtml = `
<h1>How the Claude Code team does code review</h1>
<div data-testid="twitterArticleRichTextView">
  <p>We previously mentioned that Claude writes about 90 percent of the code for Claude Code.</p>
  <h2>Rethinking the goal of code review</h2>
  <p>Code review serves two purposes: detect bugs and develop a shared understanding.</p>
</div>`;

describe('X article extraction', () => {
  it('extracts only same-platform article URLs from the status HTML', () => {
    expect(extractXArticleUrl(statusHtml)).toBe('https://x.com/i/article/2114435487905808384');
    expect(extractXArticleUrl('<a href="https://evil.example/i/article/2114435487905808384">x</a>')).toBeNull();
    expect(extractXArticleUrl('<a href="https://x.com/i/article/not-a-number">x</a>')).toBeNull();
  });

  it('keeps public article heading and paragraphs in order, grouped for reading', () => {
    const reading = parseXArticleHtml(articleHtml, `https://x.com/addyosmani/status/${ID}`);
    expect(reading.title).toBe('How the Claude Code team does code review');
    expect(reading.sourceUrl).toBe(`https://x.com/addyosmani/status/${ID}`);
    expect(reading.posts).toEqual([expect.objectContaining({
      text: 'We previously mentioned that Claude writes about 90 percent of the code for Claude Code.\n\nRethinking the goal of code review\n\nCode review serves two purposes: detect bugs and develop a shared understanding.',
      mediaUrls: [],
    })]);
  });

  it('fails closed when X article markup has no public reader body', () => {
    expect(() => parseXArticleHtml('<h1>Title only</h1>', `https://x.com/addyosmani/status/${ID}`))
      .toThrow('não contém um corpo público reconhecível');
  });

  it('keeps the provided example status URL normalized to the same tweet ID', () => {
    expect(normalizeThreadUrl(`https://x.com/addyosmani/status/${ID}`).tweetId).toBe(ID);
  });
});

import { parseNewsHtml } from './news-parser';

const articleUrl = 'https://healthymale.org.au/health-article/how-overcome-pornography-addiction-psychologists-guide';
const title = 'How to stop pornography addiction — a psychologist’s guide';
const lead = 'Watching porn is not necessarily bad, but easy access on your phone can lead to unhealthy habits and a dopamine-chasing addiction.';
const safePublicArticleMarkup = `
<script id="__NEXT_DATA__" type="application/json">{"props":{"pageProps":{"article":{"title":"${title}","content":"<p>${lead}</p><h2>The psychology of addiction</h2><p>Overconsumption of pornography can sometimes lead to problems.</p>"}}}}</script>
<main><h1>${title}</h1><div data-testid="articleBody"><p>${lead}</p><h2>The psychology of addiction</h2><p>Overconsumption of pornography can sometimes lead to problems.</p></div></main>`;

describe('Healthy Male Next.js article import', () => {
  it('extracts the public article body when hydration script is JSON rather than a Flight stream', () => {
    const result = parseNewsHtml(safePublicArticleMarkup, articleUrl);
    expect(result.title).toBe(title);
    expect(result.paragraphs).toEqual([
      lead,
      'The psychology of addiction',
      'Overconsumption of pornography can sometimes lead to problems.',
    ]);
  });
});

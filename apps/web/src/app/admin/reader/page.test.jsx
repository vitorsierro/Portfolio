import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ReaderPage from './page';
import { threadRequest } from '../../../lib/threadApi';

const mockPush = jest.fn();
jest.mock('next/navigation', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('../../../lib/threadApi', () => ({ threadRequest: jest.fn() }));

beforeEach(() => jest.clearAllMocks());
function openPanel(name, label, url, submitName) {
  fireEvent.click(screen.getByRole('button', { name }));
  fireEvent.change(screen.getByLabelText(label), { target: { value: url } });
  fireEvent.click(screen.getByRole('button', { name: submitName }));
}

it('imports X separately, translates to Portuguese, and keeps the edited title and original view', async () => {
  const source = { title: 'Opening post', sourceUrl: 'https://x.com/test/status/100', authorName: 'Test', authorHandle: '@test', posts: [{ text: 'Opening post', mediaUrls: [] }, { text: 'Continuation', mediaUrls: [] }] };
  threadRequest.mockResolvedValueOnce(source).mockResolvedValueOnce([{ text: 'Inicio', originalText: 'Opening post', mediaUrls: [] }, { text: 'Sigue', originalText: 'Continuation', mediaUrls: [] }]).mockResolvedValueOnce({ id: 'saved-x' });
  render(<ReaderPage />);
  openPanel(/Threads do X/i, 'Link de uma thread pública do X', source.sourceUrl, 'Reunir thread');
  await screen.findByText('Opening post', { selector: 'p' });
  const title = screen.getByLabelText('Título para sua biblioteca');
  fireEvent.change(title, { target: { value: 'Título editado' } });
  fireEvent.click(screen.getByRole('button', { name: 'Traduzir para português' }));
  await screen.findByText('Inicio');
  expect(screen.getByLabelText('Título para sua biblioteca')).toHaveValue('Título editado');
  expect(threadRequest).toHaveBeenNthCalledWith(2, '/admin/threads/translate', expect.objectContaining({ method: 'POST' }));
  fireEvent.click(screen.getByRole('button', { name: /Exibir original/ }));
  expect(screen.getAllByText('Opening post').length).toBeGreaterThan(0);
  expect(screen.getByLabelText('Título para sua biblioteca')).toHaveValue('Título editado');
  fireEvent.click(screen.getByRole('button', { name: 'Salvar nesta versão' }));
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/admin/reader/saved/saved-x'));
  expect(threadRequest).toHaveBeenCalledTimes(3);
  expect(JSON.parse(threadRequest.mock.calls.at(-1)[1].body)).toMatchObject({ title: 'Título editado', posts: [{ text: 'Opening post', originalText: 'Opening post' }, { text: 'Continuation', originalText: 'Continuation' }], targetLang: null });
});

it('offers three distinct reading modes on one page', () => {
  render(<ReaderPage />);
  expect(screen.getByRole('button', { name: /Threads do X/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Notícia sem paywall/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Notícia com acesso restrito/i })).toBeInTheDocument();
});

it('imports and saves an open portal article', async () => {
  const article = { title: 'Article', sourceUrl: 'https://www.bbc.com/news/example', author: 'Author', paragraphs: ['Source text'] };
  threadRequest.mockResolvedValueOnce(article).mockResolvedValueOnce({ id: 'saved-news' });
  render(<ReaderPage />);
  openPanel(/Notícia sem paywall/i, 'Link da notícia', article.sourceUrl, 'Abrir notícia');
  await screen.findByText('Source text');
  fireEvent.click(screen.getByRole('button', { name: 'Salvar nesta versão' }));
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/admin/reader/saved/saved-news'));
  expect(JSON.parse(threadRequest.mock.calls[1][1].body).posts[0].text).toBe('Source text');
});

it('imports restricted articles without bypassing access controls', async () => {
  const article = { title: 'Restricted', sourceUrl: 'https://www.uol.com.br/teste.htm', author: 'Author', restricted: true, paragraphs: ['Available text'] };
  threadRequest.mockResolvedValueOnce(article);
  render(<ReaderPage />);
  openPanel(/Notícia com acesso restrito/i, 'Link da notícia', article.sourceUrl, 'Abrir notícia');
  await screen.findByText('Available text');
  expect(threadRequest).toHaveBeenCalledWith('/admin/news/import', expect.any(Object));
  expect(screen.getByText(/Matéria marcada como exclusiva/i)).toBeInTheDocument();
});

it('translates news between Portuguese, Spanish, and English using the source text each time', async () => {
  const article = { title: 'Article', sourceUrl: 'https://www.bbc.com/news/example', author: 'Author', paragraphs: ['Source text'] };
  threadRequest.mockResolvedValueOnce(article).mockResolvedValueOnce([{ text: 'Texto español', originalText: 'Source text', mediaUrls: [] }]).mockResolvedValueOnce([{ text: 'English text', originalText: 'Source text', mediaUrls: [] }]).mockResolvedValueOnce([{ text: 'Texto português', originalText: 'Source text', mediaUrls: [] }]);
  render(<ReaderPage />);
  openPanel(/Notícia sem paywall/i, 'Link da notícia', article.sourceUrl, 'Abrir notícia');
  await screen.findByText('Source text');
  fireEvent.click(screen.getByRole('button', { name: 'Traduzir para espanhol' }));
  await screen.findByText('Texto español');
  fireEvent.click(screen.getByRole('button', { name: 'Traduzir para inglês' }));
  await screen.findByText('English text');
  fireEvent.click(screen.getByRole('button', { name: 'Traduzir para português' }));
  await screen.findByText('Texto português');
  expect(threadRequest).toHaveBeenNthCalledWith(2, '/admin/news/translate', expect.objectContaining({ body: JSON.stringify({ posts: [{ text: 'Source text', mediaUrls: [] }], targetLang: 'ES' }) }));
  expect(threadRequest).toHaveBeenNthCalledWith(3, '/admin/news/translate', expect.objectContaining({ body: JSON.stringify({ posts: [{ text: 'Source text', originalText: 'Source text', mediaUrls: [] }], targetLang: 'EN' }) }));
  expect(threadRequest).toHaveBeenNthCalledWith(4, '/admin/news/translate', expect.objectContaining({ body: JSON.stringify({ posts: [{ text: 'Source text', originalText: 'Source text', mediaUrls: [] }], targetLang: 'PT' }) }));
  fireEvent.click(screen.getByRole('button', { name: 'Exibir original' }));
  expect(screen.getAllByText('Source text').length).toBeGreaterThan(0);
  expect(screen.getByLabelText('Título para sua biblioteca')).toHaveValue('Article');
});

it('reports import errors in the selected mode', async () => {
  threadRequest.mockRejectedValueOnce(new Error('Fonte indisponível.'));
  render(<ReaderPage />);
  openPanel(/Threads do X/i, 'Link de uma thread pública do X', 'https://x.com/test/status/100', 'Reunir thread');
  expect(await screen.findByRole('alert')).toHaveTextContent('Fonte indisponível.');
});

test('discards an import response after switching reading modes', async () => {
  let resolveImport;
  threadRequest.mockImplementationOnce(() => new Promise((resolve) => { resolveImport = resolve; }));
  render(<ReaderPage />);
  openPanel(/Threads do X/i, 'Link de uma thread pública do X', 'https://x.com/test/status/100', 'Reunir thread');
  fireEvent.click(screen.getByRole('button', { name: /Notícia sem paywall/i }));
  await waitFor(() => expect(resolveImport).toBeDefined());
  resolveImport({ title: 'Stale X result', sourceUrl: 'https://x.com/test/status/100', posts: [{ text: 'Stale post', mediaUrls: [] }] });
  await waitFor(() => expect(screen.queryByText('Stale X result')).not.toBeInTheDocument());
  expect(screen.getByRole('button', { name: 'Abrir notícia' })).toBeInTheDocument();
});

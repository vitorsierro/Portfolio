'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import styles from '../../../styles/ThreadReader.module.css';
import { threadRequest } from '../../../lib/threadApi';
import { newsReading, readingPayload, readingType } from '../../../lib/readings';

const MODES = [
  { id: 'thread', label: 'Threads do X', description: 'Reúne posts públicos do mesmo autor em ordem de leitura.' },
  { id: 'open-news', label: 'Notícia sem paywall', description: 'Extrai conteúdo disponível em portais suportados, sem contornar barreiras de acesso.' },
  { id: 'restricted-news', label: 'Notícia com acesso restrito', description: 'Salva somente o texto que o próprio portal disponibilizar publicamente.' },
];
const TRANSLATIONS = [
  { lang: 'PT', label: 'português' },
  { lang: 'ES', label: 'espanhol' },
  { lang: 'EN', label: 'inglês' },
];

export default function UnifiedReaderPage() {
  const router = useRouter();
  const [mode, setMode] = useState(null);
  const modeRef = useRef(null);
  const [sourceUrl, setSourceUrl] = useState('');
  const [reading, setReading] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const requestSequence = useRef(0);
  const isNews = reading && readingType(reading.sourceUrl) === 'news';

  async function importReading(event) {
    event.preventDefault();
    const selectedMode = modeRef.current;
    if (!selectedMode) return;
    const sequence = ++requestSequence.current;
    setBusy(true);
    setError('');
    setNotice('');
    setReading(null);
    const selectedUrl = sourceUrl;
    try {
      const result = await threadRequest(selectedMode === 'thread' ? '/admin/threads/import' : '/admin/news/import', {
        method: 'POST', body: JSON.stringify({ sourceUrl: selectedUrl }),
      });
      const imported = selectedMode === 'thread' ? result : newsReading({
        ...result,
        paragraphs: result.paragraphs ?? (Array.isArray(result.posts) ? result.posts.map((post) => post.text) : []),
      });
      const title = (imported.title || 'Minha leitura').trim();
      if (sequence === requestSequence.current) {
        setReading({ ...imported, title: title.length > 300 ? `${title.slice(0, 297)}…` : title,
          originalTitle: imported.originalTitle || imported.title || 'Minha leitura', translationLanguage: null });
        if (selectedMode === 'restricted-news' && !result.restricted) {
          setNotice('A fonte não marcou esta página como exclusiva. O leitor salvou somente o conteúdo publicado na página.');
        }
      }
    } catch (cause) {
      if (sequence === requestSequence.current) setError(cause instanceof Error ? cause.message : 'Não foi possível abrir essa leitura.');
    } finally { if (sequence === requestSequence.current) setBusy(false); }
  }

  async function translateReading(targetLang) {
    if (!reading || busy) return;
    const sequence = ++requestSequence.current;
    const endpoint = isNews ? '/admin/news/translate' : '/admin/threads/translate';
    const sourcePosts = reading.posts.map((post) => ({ ...post, text: post.originalText ?? post.text }));
    setBusy(true);
    setError('');
    try {
      const translated = await threadRequest(endpoint, {
        method: 'POST', body: JSON.stringify({ posts: sourcePosts, targetLang }),
      });
      if (!Array.isArray(translated) || translated.length !== sourcePosts.length) {
        throw new Error('A tradução retornou um resultado incompleto.');
      }
      if (sequence === requestSequence.current) {
        setReading((current) => current ? { ...current, posts: translated, translationLanguage: targetLang } : current);
      }
    } catch (cause) {
      if (sequence === requestSequence.current) setError(cause instanceof Error ? cause.message : 'Não foi possível traduzir esta leitura.');
    } finally { if (sequence === requestSequence.current) setBusy(false); }
  }

  function showOriginal() {
    requestSequence.current += 1;
    setBusy(false);
    setError('');
    setReading((current) => current ? {
      ...current,
      posts: current.posts.map((post) => ({ ...post, text: post.originalText ?? post.text })),
      translationLanguage: null,
    } : current);
  }

  async function saveReading() {
    if (!reading || busy || !reading.title.trim()) return;
    const sequence = ++requestSequence.current;
    setBusy(true);
    setError('');
    try {
      const saved = await threadRequest('/admin/threads', { method: 'POST', body: JSON.stringify(readingPayload(reading)) });
      if (sequence === requestSequence.current) router.push(`/admin/reader/saved/${saved.id}`);
    } catch (cause) {
      if (sequence === requestSequence.current) {
        setError(cause instanceof Error ? cause.message : 'Não foi possível salvar essa leitura.');
        setBusy(false);
      }
    }
  }

  function updateTitle(value) { setReading((current) => current ? { ...current, title: value } : current); }

  return (
    <main className={styles.shell}>
      <header className={styles.masthead}>
        <div>
          <p className={styles.kicker}>Arquivo pessoal · Leitor</p>
          <h1 className={styles.title}>Escolha o que quer ler.</h1>
          <p className={styles.subtitle}>Três formas de reunir conteúdo na mesma página; traduza a versão aberta e salve no formato que está lendo.</p>
        </div>
        <div className={styles.mastheadActions}><Link className={styles.quietLink} href="/admin/reader/saved">Biblioteca salva →</Link></div>
      </header>

      <nav className={styles.readerModes} aria-label="Formas de leitura">
        {MODES.map((item) => <button className={`${styles.modeButton} ${mode === item.id ? styles.modeButtonActive : ''}`} key={item.id}
          type="button" aria-pressed={mode === item.id} onClick={() => {
            requestSequence.current += 1;
            modeRef.current = item.id;
            setBusy(false);
            setMode(item.id);
            setReading(null);
            setError('');
            setNotice('');
          }}>
          <span className={styles.modeTitle}>{item.label}</span><span className={styles.modeDescription}>{item.description}</span>
        </button>)}
      </nav>

      {mode && <section className={styles.panel} aria-label={`Abrir: ${MODES.find((item) => item.id === mode)?.label}`}>
        <form className={styles.importForm} onSubmit={importReading}>
          <label className={styles.fieldLabel} htmlFor="reader-source-url">{mode === 'thread' ? 'Link de uma thread pública do X' : 'Link da notícia'}</label>
          <div className={styles.inputRow}>
            <input id="reader-source-url" className={styles.textInput} type="url" required value={sourceUrl}
              onChange={(event) => setSourceUrl(event.target.value)} placeholder={mode === 'thread' ? 'https://x.com/usuario/status/…' : 'https://portal.com/noticia'}
              maxLength={2048} autoComplete="url" />
            <button className={styles.primaryButton} type="submit" disabled={busy}>{busy ? 'Preparando…' : mode === 'thread' ? 'Reunir thread' : 'Abrir notícia'}</button>
          </div>
        </form>
        {mode === 'restricted-news' && <p className={styles.formHint}>Não removemos nem contornamos paywalls, login ou controles de acesso. Só importamos o texto que o site disponibiliza sem autenticação.</p>}
        {error && !reading && <p className={`${styles.message} ${styles.errorMessage}`} role="alert">{error}</p>}
      </section>}
      {!mode && <p className={styles.loadingState}>Escolha uma das três formas acima para começar.</p>}

      {reading && <article className={styles.thread}>
        <header className={styles.threadHeader}>
          <p className={styles.kicker}>{isNews ? 'Notícia' : `Thread · ${reading.posts.length} posts`} · Prévia</p>
          <label className={styles.fieldLabel} htmlFor="reading-title">Título para sua biblioteca
            <input id="reading-title" className={styles.threadTitleInput} maxLength={300} value={reading.title} onChange={(event) => updateTitle(event.target.value)} />
          </label>
          <div className={styles.threadMeta}><span className={styles.authorLine}>{reading.authorName || new URL(reading.sourceUrl).hostname} {reading.authorHandle}</span>
            <a className={styles.sourceLink} href={reading.sourceUrl} target="_blank" rel="noreferrer">Abrir fonte original ↗</a></div>
          {isNews && reading.restricted && <p className={styles.formHint}>Matéria marcada como exclusiva pela fonte. O leitor não contorna o paywall; trechos ausentes não são recuperados.</p>}
          {reading.translationLanguage && <p className={styles.formHint}>Versão atual: {TRANSLATIONS.find((item) => item.lang === reading.translationLanguage)?.label}. O original continua disponível.</p>}
        </header>
        <div className={isNews ? styles.readerBody : styles.postList}>
          {reading.posts.map((post, index) => <section className={isNews ? undefined : styles.post} key={`${index}-${post.text.slice(0, 32)}`}>
            {!isNews && <span className={styles.postIndex} aria-label={`Post ${index + 1}`}>{String(index + 1).padStart(2, '0')}</span>}
            <div><p className={styles.postText}>{post.text}</p>
              {post.originalText && <details><summary>Ver original</summary><p className={styles.postText} dir="auto">{post.originalText}</p></details>}
              {post.mediaUrls?.length > 0 && <div className={styles.postMedia}>{post.mediaUrls.map((url) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img className={styles.postImage} key={url} src={url} alt={`Mídia do post ${index + 1}`} loading="lazy" />
              ))}</div>}
            </div>
          </section>)}
        </div>
        <footer className={styles.saveFooter}>
          {notice && <p className={styles.formHint} role="status">{notice}</p>}
          {error && <p className={`${styles.message} ${styles.errorMessage}`} role="alert">{error}</p>}
          <p className={styles.endMark}>Fim da leitura{!isNews && ` · ${reading.posts.length} posts`}</p>
          <fieldset className={styles.translationControls}><legend className={styles.fieldLabel}>Traduzir esta leitura</legend>
            <div className={styles.translationButtons}>
              {reading.translationLanguage && <button className={styles.secondaryButton} type="button" disabled={busy} onClick={showOriginal}>Exibir original</button>}
              {TRANSLATIONS.map((item) => <button className={styles.secondaryButton} key={item.lang} type="button"
                disabled={busy} aria-pressed={reading.translationLanguage === item.lang} onClick={() => translateReading(item.lang)}>
                {reading.translationLanguage === item.lang ? `Exibir em ${item.label}` : `Traduzir para ${item.label}`}
              </button>)}
            </div>
          </fieldset>
          <p className={styles.formHint}>Será salva exatamente a versão exibida, incluindo tradução e texto original para consulta.</p>
          <button className={styles.primaryButton} type="button" onClick={saveReading} disabled={busy || !reading.title.trim()}>{busy ? 'Processando…' : 'Salvar nesta versão'}</button>
        </footer>
      </article>}
    </main>
  );
}
